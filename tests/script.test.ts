import { readFile } from 'node:fs/promises'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { loadFaces, script, type FaceSet } from '../web/src/ink/script'

const names = [
  '김', '김하늘', '박봄', '한여름', '최가을', 'A', 'Luna Kim', "O'Neil",
  'Anne-Marie', '김 Min', 'A'.repeat(24), '김A'.repeat(12),
]

const latinLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
const separators = " -'"
let faces: FaceSet

beforeAll(async () => {
  // Serve the deployed files to the browser loader without a running web server.
  vi.stubGlobal('fetch', async (url: string) => {
    const file = decodeURIComponent(url.replace(/^\/fonts\//, ''))
    const bytes = await readFile(new URL('../web/public/fonts/' + file, import.meta.url))
    return new Response(new Uint8Array(bytes))
  })
  try {
    faces = await loadFaces()
  } finally {
    vi.unstubAllGlobals()
  }
})

describe('script fonts', () => {
  it.each([0, 1, 2] as const)('Korean font %i maps all precomposed Hangul to distinct drawn glyphs', (index) => {
    const { korean } = faces[index]
    const glyphIds = new Set<number>()
    for (let codePoint = 0xac00; codePoint <= 0xd7a3; codePoint += 1) {
      const glyph = korean.glyphForCodePoint(codePoint)
      if (glyph.id !== 0 && glyph.path.commands.length > 0) glyphIds.add(glyph.id)
    }
    expect(glyphIds.size).toBe(11172)
  })

  it.each([0, 1, 2] as const)('Latin font %i supports all allowed ASCII letters and separators', (index) => {
    const { latin } = faces[index]
    for (const letter of latinLetters + separators) {
      const glyph = latin.glyphForCodePoint(letter.charCodeAt(0))
      expect(glyph.id, letter).not.toBe(0)
      if (letter !== ' ') expect(glyph.path.commands.length, letter).toBeGreaterThan(0)
    }
  })
})

describe('script', () => {
  it.each(names)('draws three distinct, bounded paths for %s', (name) => {
    const group = script(name, faces)
    expect(group).toHaveLength(3)
    expect(new Set(group.map(({ d }) => d.join(' '))).size).toBe(3)
    for (const { d, box } of group) {
      expect(d.length).toBeGreaterThan(0)
      expect(d.every((path) => /^M[-\d.]/.test(path) && !/NaN|Infinity/.test(path))).toBe(true)
      expect(box.every(Number.isFinite)).toBe(true)
      expect(box[2]).toBeGreaterThan(0)
      expect(box[3]).toBeGreaterThan(0)
    }
  })

  it('uses adjacent Hangul and Latin syllables from their own fonts', () => {
    const hangul = script('김', faces)
    const mixed = script('김A', faces)
    for (const [index, vector] of mixed.entries()) {
      expect(vector.d).toHaveLength(2)
      expect(vector.d[0]).toBe(hangul[index].d[0])
      expect(vector.box[2]).toBeGreaterThan(hangul[index].box[2])
    }
  })

  it('advances over spaces without emitting an empty path', () => {
    const joined = script('AA', faces)
    const spaced = script('A A', faces)
    for (const [index, vector] of spaced.entries()) {
      expect(vector.d).toHaveLength(2)
      expect(vector.d[0]).toBe(joined[index].d[0])
      expect(vector.box[2]).toBeGreaterThan(joined[index].box[2])
    }
  })

  it('rejects a missing Hangul glyph instead of substituting .notdef', () => {
    const latinOnly = { korean: faces[0].latin, latin: faces[0].latin }
    const missingAllFaces: FaceSet = [latinOnly, latinOnly, latinOnly]
    expect(() => script('김', missingAllFaces)).toThrow('GLYPH_MISSING')
  })

  it('rejects unsupported characters', () => {
    expect(() => script('A🙂', faces)).toThrow('GLYPH_MISSING')
  })
})
