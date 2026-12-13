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
  const bottom = maxY + 98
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
    const sweep = Math.min(3400, width * 1.04 + 45)
    return `M${x - 6} ${y}
      C${x + 95} ${y + 25} ${maxX + 695} ${y - 480} ${maxX + 468} ${y - 402}
      C${maxX + 55} ${y - 310} ${maxX + 430} ${bottom - 6} ${maxX - sweep} ${bottom + 258}
      C${maxX + 335} ${bottom - 83} ${maxX + 12} ${y - 295} ${maxX + 452} ${y - 431}
      C${maxX + 795} ${y - 565} ${x + 120} ${y + 95} ${x - 6} ${y}Z`
  }
  const reach = Math.min(1240, width * 0.7 + 150)
  const turn = maxX - reach
  return `M${x - 6} ${y}
    C${maxX + 170} ${y - 54} ${maxX + 312} ${y - 42} ${maxX + 152} ${bottom - 95}
    C${maxX + 60} ${bottom - 15} ${turn + reach * .4} ${bottom + 24} ${turn} ${bottom + 140}
    C${turn + reach * .42} ${bottom - 32} ${maxX + 25} ${bottom - 44} ${maxX + 132} ${bottom - 115}
    C${maxX + 260} ${y - 30} ${maxX + 175} ${y - 23} ${x - 6} ${y + 15}Z
    M${turn + reach * .22} ${bottom + 204}
    Q${maxX} ${bottom + 36} ${maxX + 136} ${bottom + 77}
    Q${maxX - 25} ${bottom + 87} ${turn + reach * .22} ${bottom + 204}Z`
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

  // A common affine transform raises the full baseline by .14em without
  // separating adjacent pen strokes, even in a two-letter name.
  const { minX, maxX } = new SVGPathData(glyphs.flatMap(glyph => glyph.commands)).getBounds()
  const slope = glyphs.length === 1 ? 0 : -SCRIPT_EM * .14 / (maxX - minX)
  for (const glyph of glyphs) glyph.matrix(1, slope, -.24, 1, 0, -minX * slope)
}

function compose({ d }: Vector, style: Index): Vector {
  const glyphs = d.map(path => new SVGPathData(path))
  const initial = glyphs[0].getBounds()
  const skew = Math.tan((style === 0 ? 10 : 6) * Math.PI / 180)
  if (style === 1) rise(glyphs)
  for (const [i, glyph] of glyphs.entries()) {
    if (style === 0) {
      const scale = i === 0 ? 1.12 : 1
      glyph.matrix(scale, 0, -skew * scale, scale, i === 0 ? -initial.maxX * .12 : 0, 0)
    } else if (style === 2) {
      glyph.matrix(.92, 0, -skew, 1, 0, 0)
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
