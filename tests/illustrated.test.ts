import { expect, it } from 'vitest'
import { SVGPathData } from 'svg-pathdata'
import { illustrated, latinDraft, motifs, spelling } from '../web/src/ink/illustrated'
import { svg } from '../web/src/ink/export'

it('suggests editable syllable spellings without dropping a surname or separators', () => {
  expect(latinDraft('강빛우')).toBe('GangBitWoo')
  expect(latinDraft('윤-현')).toBe('Yoon-Hyun')
  expect(latinDraft('별 O’Ro')).toBe('Byeol O’Ro')
  expect(latinDraft('빛A라')).toBe('BitARa')
  for (let c = 0xac00; c <= 0xd7a3; c++) {
    expect(spelling(latinDraft(String.fromCharCode(c).repeat(24)))).toBeTruthy()
  }
  expect(spelling("  Xo   Ra’S  ")).toBe("Xo Ra'S")
  for (const invalid of ['', '    ', 'a--b', '-', '2', 'x\ny', '별', 'a'.repeat(169), '<path>']) {
    expect(spelling(invalid)).toBeNull()
  }
})

it('keeps the finished outlines inside the export and includes every letter', () => {
  const paths = new Set<string>()
  for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz') {
    const v = illustrated(letter, 'none', false)
    paths.add(v.d.join(''))
    expect(svg(v)).not.toMatch(/text|font|NaN|Infinity/)
    expect(illustrated('Zo' + letter, 'star', true).d).not.toEqual(illustrated('Zo', 'star', true).d)
  }
  expect(paths.size).toBe(52)
  for (const sample of ['I', 'F', 'xx', "Fo-Ra O'Lu", 'VeeGya', 'www'.repeat(8), latinDraft('쀍'.repeat(24))]) {
    const {d, box: [x, y, width, height]} = illustrated(sample, 'bunny', false)
    const bounds = new SVGPathData(d.join(' ')).getBounds()
    expect(bounds.minX).toBeGreaterThan(x)
    expect(bounds.maxX).toBeLessThan(x + width)
    expect(bounds.minY).toBeGreaterThan(y)
    expect(bounds.maxY).toBeLessThan(y + height)
  }
})

it('preserves letters when switching motifs and provides both G entries', () => {
  const base = illustrated('Glo', 'none', false)
  const choices = motifs.map(m => illustrated('Glo', m, false))
  for (const result of choices) expect(result.d[0]).toBe(base.d[0])
  expect(new Set(choices.map(svg)).size).toBe(motifs.length)
  expect(illustrated('Glo', 'none', true)).not.toEqual(base)
  expect(illustrated('Glo', 'none', false)).toEqual(base)
  expect(illustrated('Xo', 'none', false)).toEqual(illustrated('Xo', 'none', true))
})

it('joins the high exit of an o and lifts the pen after an open N', () => {
  expect(illustrated('Woo', 'none', false).d).toHaveLength(1)
  expect(illustrated('Neu', 'none', false).d).toHaveLength(2)
  expect(illustrated('Gwee', 'none', true).d).toHaveLength(2)
  expect(illustrated('Gwee', 'none', false).d).toHaveLength(3)
})
