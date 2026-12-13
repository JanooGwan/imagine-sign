import type { Index, Trio, Vector } from '@inky/shared/types'
import { SVGPathData } from 'svg-pathdata'
import { SCRIPT_EM } from './script'

type Bounds = ReturnType<SVGPathData['getBounds']>
type Point = { x: number; y: number }

// Choose an on-curve point near the lower edge, avoiding floating joins on round letters.
function anchor(path: SVGPathData, right: boolean, terminal = false): Point {
  const { minX, maxX, minY, maxY } = path.getBounds()
  const x = right ? maxX : minX
  const y = terminal ? maxY : maxY - (maxY - minY) * 0.24
  let best = { x, y }
  let distance = Infinity
  for (const point of path.commands) {
    if (!('x' in point && 'y' in point)) continue
    const score = Math.hypot(point.x - x, (point.y - y) * (terminal ? 1.8 : 0.8))
    if (score < distance) {
      distance = score
      best = { x: point.x, y: point.y }
    }
  }
  return best
}

function join(left: SVGPathData, right: SVGPathData) {
  const a = anchor(left, true)
  const b = anchor(right, false)
  const gap = b.x - a.x
  if (gap < 28 || gap > 220 || Math.abs(a.y - b.y) > 135) return ''
  const mid = a.x + gap * 0.56
  return `M${a.x - 5} ${a.y} Q${mid} ${a.y + 40} ${b.x + 5} ${b.y} Q${mid} ${a.y + 10} ${a.x - 5} ${a.y}Z`
}

function flourish(style: Index, { minX, maxX, maxY }: Bounds, last: SVGPathData) {
  const width = maxX - minX
  const bottom = maxY + 74
  if (style === 0) {
    // Sweep from a low entry to a fine returning hairline.
    return `M${minX - 80} ${bottom + 195}
      C${minX + width * .15} ${bottom - 12} ${maxX + 540} ${bottom - 195} ${maxX + 180} ${bottom + 23}
      Q${maxX + 108} ${bottom + 62} ${maxX - 56} ${bottom + 80}
      Q${maxX + 102} ${bottom + 48} ${maxX + 156} ${bottom + 14}
      C${maxX + 435} ${bottom - 163} ${minX + width * .18} ${bottom + 42} ${minX - 80} ${bottom + 195}Z`
  }
  const { x, y } = anchor(last, true, style === 2)
  if (style === 1) {
    const sweep = Math.min(4800, width * 1.04 + 45)
    return `M${x - 6} ${y}
      C${x + 95} ${y + 25} ${maxX + 695} ${y - 480} ${maxX + 468} ${y - 402}
      C${maxX + 55} ${y - 310} ${maxX + 430} ${bottom - 6} ${maxX - sweep} ${bottom + 258}
      C${maxX + 335} ${bottom - 83} ${maxX + 12} ${y - 295} ${maxX + 452} ${y - 431}
      C${maxX + 795} ${y - 565} ${x + 120} ${y + 95} ${x - 6} ${y}Z`
  }
  // Draw a pressure-tapered heart from the terminal stroke. Base the
  // scale on the last letter, not the total name length.
  const bounds = last.getBounds()
  const unit = Math.max(0.65, Math.min(1.12, (bounds.maxY - bounds.minY) / 620))
  const size = 360 * unit
  const pointX = maxX + size * .54
  const pointY = Math.min(bottom, y + size * .45)
  const heart = new SVGPathData(`M0 0
    C-16 -41 -89 -79 -54 -106 C-34 -120 -15 -100 -10 -75
    C0 -124 60 -151 54 -103 C50 -73 20 -27 0 0
    C18 -38 45 -78 46 -103 C44 -136 3 -111 -10 -56
    C-20 -88 -38 -108 -51 -99 C-75 -79 -12 -39 0 0Z`)
    .scale(size / 100).translate(pointX, pointY).encode()
  const left = Math.max(minX - 24, pointX - 3600)
  return `M${x - 4} ${y}
    Q${maxX + 30} ${y - 52} ${pointX} ${pointY}
    Q${maxX + 15} ${y - 15} ${x - 4} ${y + 12}Z
    ${heart} M${pointX} ${pointY}
    C${pointX + 35} ${bottom + 162} ${left + 270} ${bottom - 56} ${left} ${bottom + 180}
    C${left + 160} ${bottom - 101} ${pointX + 30} ${bottom + 94} ${pointX} ${pointY}Z`
}

function rise(glyphs: SVGPathData[]) {
  // Only tighten open gaps. Overlapping cursive outlines share a translation.
  let right = -Infinity
  let shift = 0
  for (const glyph of glyphs) {
    const { minX, maxX } = glyph.getBounds()
    if (right !== -Infinity) shift += Math.max(0, minX - right) * .12
    right = Math.max(right, maxX)
    glyph.translate(-shift, 0)
  }

  // A common affine transform raises the full baseline with a capped slope without
  // separating adjacent pen strokes, even in a two-letter name.
  const { minX, maxX } = new SVGPathData(glyphs.flatMap(glyph => glyph.commands)).getBounds()
  const rise = Math.min(SCRIPT_EM * .62, (maxX - minX) * .21)
  const slope = glyphs.length === 1 ? 0 : -rise / (maxX - minX)
  for (const glyph of glyphs) glyph.matrix(1, slope, -.24, 1, 0, -minX * slope)
}

function compose({ d }: Vector, style: Index): Vector {
  const glyphs = d.map(path => new SVGPathData(path))
  const initial = glyphs[0].getBounds()
  const skew = Math.tan((style === 0 ? 10 : 6) * Math.PI / 180)
  if (style === 1) rise(glyphs)
  for (const [i, glyph] of glyphs.entries()) {
    if (style === 0) {
      // Grow the initial outwards from its exit, then lift the tail of the name.
      const scale = i === 0 ? 1.48 : 1
      const lift = Math.min(175, (glyph.getBounds().minX - initial.minX) * .075)
      glyph.matrix(scale, 0, -skew, scale, -initial.maxX * (scale - 1), -lift)
    } else if (style === 2) {
      glyph.matrix(.90, 0, -skew, 1, 0, -36 * Math.sin(i * 1.8))
    }
    glyph.round(100)
  }

  const paths = [...glyphs]
  const bounds = () => new SVGPathData(paths.flatMap(path => path.commands)).getBounds()
  const ink = bounds()
  if (style === 1) {
    for (let i = 1; i < glyphs.length; i++) {
      const bridge = join(glyphs[i - 1], glyphs[i])
      if (bridge) paths.push(new SVGPathData(bridge).round(100))
    }
  }
  paths.push(new SVGPathData(flourish(style, ink, glyphs[glyphs.length - 1])).round(100))
  const { minX, minY, maxX, maxY } = bounds()
  const width = maxX - minX
  const height = maxY - minY
  return { d: paths.map(path => path.encode()), box: [minX - width * .08, minY - height * .08, width * 1.16, height * 1.16] }
}

export function design([first, second, third]: Trio): Trio {
  return [compose(first, 0), compose(second, 1), compose(third, 2)]
}
