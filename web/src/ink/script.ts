import type { Index, Trio, Vector } from '@inky/shared/types'
import { create, type Font } from 'fontkit'

type FacePair = { korean: Font; latin: Font }
export type FaceSet = [FacePair, FacePair, FacePair]

type FontAsset = { file: string }
type FontPair = { korean: FontAsset; latin: FontAsset }

export const SCRIPT_EM = 1000
const fontsRoot = '/fonts/'
const hangul = /^[가-힣]+$/u
let pendingFaces: Promise<FaceSet> | undefined

async function fetchFontAsset(file: string): Promise<Response> {
  const response = await fetch(fontsRoot + file, { mode: 'same-origin' })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response
}

async function readFace({ file }: FontAsset): Promise<Font> {
  const response = await fetchFontAsset(file)
  const bytes = new Uint8Array(await response.arrayBuffer())
  // fontkit's browser entry accepts Uint8Array, but its types only declare Buffer.
  const font = create(bytes as Parameters<typeof create>[0])
  if (font.type !== 'TTF') throw new Error('Unexpected font format')
  return font
}

async function readPair({ korean, latin }: FontPair): Promise<FacePair> {
  const [koreanFace, latinFace] = await Promise.all([readFace(korean), readFace(latin)])
  return { korean: koreanFace, latin: latinFace }
}

async function readFaceSet(): Promise<FaceSet> {
  const manifest = await fetchFontAsset('manifest.json')
  const [first, second, third] = await manifest.json() as [FontPair, FontPair, FontPair]
  return Promise.all([readPair(first), readPair(second), readPair(third)])
}

export function loadFaces(): Promise<FaceSet> {
  pendingFaces ??= readFaceSet().catch((cause: unknown) => {
    pendingFaces = undefined
    throw new Error('FONT_LOAD_FAILED', { cause })
  })
  return pendingFaces
}

function shape(runs: string[], faces: FacePair, style: Index): Vector {
  const d: string[] = []
  let x = 0
  let y = 0
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  // ASCII separators use the Latin face so the adjoining Latin letters shape together.
  for (const run of runs) {
    const isHangul = hangul.test(run)
    const face = isHangul ? faces.korean : faces.latin
    const scale = SCRIPT_EM / face.unitsPerEm
    for (const character of run) {
      if (!face.hasGlyphForCodePoint(character.codePointAt(0)!)) throw new Error('GLYPH_MISSING')
    }
    const { glyphs, positions } = face.layout(run, undefined, isHangul ? 'hang' : 'latn')
    for (const [index, glyph] of glyphs.entries()) {
      const { xAdvance, yAdvance, xOffset, yOffset } = positions[index]
      const outline = glyph.path
      const isSpace = glyph.codePoints.length === 1 && glyph.codePoints[0] === 0x20
      if (glyph.id === 0 || (outline.commands.length === 0 && !isSpace)) {
        throw new Error('GLYPH_MISSING')
      }
      if (outline.commands.length > 0) {
        // Hangul blocks have independent strokes. Keep a single pen angle across
        // each connected Latin run so the font's ligatures and joins stay intact.
        const beat = Math.sin(index * 2.31 + glyph.id * 0.37 + style)
        const slant = isHangul ? [0.14, 0.08, -0.035][style] + beat * .035 : [.045, 0, .09][style]
        const height = isHangul ? 1 + beat * .056 : 1
        const lift = isHangul ? beat * 24 : 0
        const path = outline.transform(scale, 0, slant * scale, -scale * height,
          x + xOffset * scale, y - yOffset * scale - lift)
        const bounds = path.bbox
        d.push(path.toSVG())
        minX = Math.min(minX, bounds.minX)
        minY = Math.min(minY, bounds.minY)
        maxX = Math.max(maxX, bounds.maxX)
        maxY = Math.max(maxY, bounds.maxY)
      }
      x += xAdvance * scale * (isHangul && index < glyphs.length - 1 ? [.93, .95, .98][style] : 1)
      y -= yAdvance * scale
    }
  }

  const width = maxX - minX
  const height = maxY - minY
  if (d.length === 0 || !(width > 0 && height > 0)) throw new Error('GLYPH_MISSING')
  const marginX = width * 0.08
  const marginY = height * 0.08
  return { d, box: [minX - marginX, minY - marginY, width + 2 * marginX, height + 2 * marginY] }
}

export function script(name: string, [first, second, third]: FaceSet): Trio {
  const runs = name.match(/[가-힣]+|[^가-힣]+/gu) ?? []
  return [shape(runs, first, 0), shape(runs, second, 1), shape(runs, third, 2)]
}
