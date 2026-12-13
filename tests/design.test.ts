import type { Vector } from '@inky/shared/types'
import { SVGPathData } from 'svg-pathdata'
import { expect, it } from 'vitest'
import { design } from '../web/src/ink/design'
import { script } from '../web/src/ink/script'
import { faces } from './proof'

function boundsInside({ d, box: [x, y, width, height] }: Vector, tolerance = 0.02) {
  // getBounds solves for interior Bézier extrema, including the returning pen strokes.
  const { minX, minY, maxX, maxY } = new SVGPathData(d.join('')).getBounds()
  return Math.abs(minX - x - (maxX - minX) * 0.08) < tolerance
    && Math.abs(minY - y - (maxY - minY) * 0.08) < tolerance
    && minX >= x && minY >= y && maxX <= x + width && maxY <= y + height
    && Math.abs(width - (maxX - minX) * 1.16) < tolerance
    && Math.abs(height - (maxY - minY) * 1.16) < tolerance
}

it.each(['김', 'i', '김하늘', "O'Neil", 'ffi', '힣W'.repeat(12), 'A'.repeat(24)])(
  'single and long names retain every outline and margin for %s', (name) => {
    const base = script(name, faces)
    const original = structuredClone(base)
    const out = design(base)
    expect(base).toEqual(original)
    expect(out).toEqual(design(base))
    expect(out.every((v, i) => v.d.join() !== base[i].d.join())).toBe(true)
    expect(out.every((v, i) => v.d.length > base[i].d.length)).toBe(true)
    expect(new Set(out.map(v => v.d.join())).size).toBe(3)
    // Fontkit computes the script bounds before rounding the SVG coordinates.
    expect(base.every(v => boundsInside(v, 0.2))).toBe(true)
    expect(out.every(v => boundsInside(v))).toBe(true)
  },
)

it('keeps the adjoining crossbars of Dancing Script tt together on the rising baseline', () => {
  const base = script('tt', faces)
  const result = design(base)[1]
  // These on-curve points on opposite sides of the join start one font unit apart per axis.
  function transformedPoint(glyph: number, x: number, y: number) {
    const original = SVGPathData.parse(base[1].d[glyph])
    const index = original.findIndex(p => 'x' in p && 'y' in p && p.x === x && p.y === y)
    const point = SVGPathData.parse(result.d[glyph])[index]
    if (!point || !('x' in point && 'y' in point)) throw new Error('Missing crossbar endpoint')
    return point
  }
  const left = transformedPoint(0, 304, -319)
  const right = transformedPoint(1, 303, -320)
  expect(Math.hypot(left.x - right.x, left.y - right.y)).toBeLessThan(2)
})

it('varies pen rhythm between repeated syllables while keeping a reproducible result', () => {
  const group = script('라라라', faces)
  expect(group).toEqual(script('라라라', faces))
  const heights = (v: Vector) => v.d.slice(0, 3).map(path => {
    const { minY, maxY } = new SVGPathData(path).getBounds()
    return maxY - minY
  })
  for (const v of group) expect(new Set(heights(v).map(Math.round)).size).toBeGreaterThan(1)
  const [hero, , cute] = design(group)
  expect(heights(hero)[0]).toBeGreaterThan(heights(hero)[1] * 1.25)
  expect(cute.d.at(-1)?.match(/C/g)?.length).toBeGreaterThanOrEqual(6)
})
