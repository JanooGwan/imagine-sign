import type { Vector } from '@inky/shared/types'
import { SVGPathData } from 'svg-pathdata'
import { connectedG, drawings, letters } from './letters'

export type Motif = keyof typeof drawings
export const motifs = Object.keys(drawings) as Motif[]

// Syllable-by-syllable suggestions, not a legal spelling or pronunciation guide.
const onset = 'G Kk N D Tt R M B Pp S Ss _ J Jj Ch K T P H'.split(' ')
const vowel = 'a ae ya yae eo e yeo ye o wa wae oe yo u wo we wi yu eu ui i'.split(' ')
const final = ' k k k n n n t l k m p l l p t m p p t t ng t t k t p t'.split(' ')
const common: Record<string, string> = {
  우: 'Woo', 윤: 'Yoon', 현: 'Hyun', 영: 'Young', 유: 'Yoo', 수: 'Soo', 희: 'Hee', 이: 'Lee',
}

export function latinDraft(name: string): string {
  return name.replace(/[가-힣]/g, syllable => {
    if (common[syllable]) return common[syllable]
    const code = syllable.charCodeAt(0) - 0xac00
    const first = onset[Math.floor(code / 588)]
    const v = vowel[Math.floor(code / 28) % 21]
    return (first === '_' ? v[0].toUpperCase() + v.slice(1) : first + v) + final[code % 28]
  })
}

// A 24-syllable input can expand to seven Latin letters per syllable.
export const spellingLimit = 24 * 7
export function spelling(raw: string): string | null {
  const value = raw.replaceAll('’', "'").replace(/ +/g, ' ').replace(/^ | $/g, '')
  return value.length <= spellingLimit && /^[a-zA-Z]+(?:[ '-][a-zA-Z]+)*$/.test(value) ? value : null
}

type Point = { x: number; y: number }
type Stroke = Point[]
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

// Sample the original fixed paths once. Neither user input nor a font is parsed as SVG.
function sample(path: string): Stroke[] {
  const strokes: Stroke[] = []
  let stroke: Stroke = []
  for (const end of new SVGPathData(path).qtToC().commands) {
    if (end.type === SVGPathData.MOVE_TO) {
      stroke = [{ x: end.x, y: end.y }]
      strokes.push(stroke)
      continue
    }
    const start = stroke[stroke.length - 1]
    if (end.type === SVGPathData.LINE_TO) {
      const steps = Math.ceil(distance(start, end) / 2.5)
      for (let i = 1; i <= steps; i++) {
        const t = i / steps
        stroke.push({ x: start.x + t * (end.x - start.x), y: start.y + t * (end.y - start.y) })
      }
    } else if (end.type === SVGPathData.CURVE_TO) {
      const a = { x: end.x1, y: end.y1 }
      const b = { x: end.x2, y: end.y2 }
      const steps = Math.ceil((distance(start, a) + distance(a, b) + distance(b, end)) / 2.5)
      for (let i = 1; i <= steps; i++) {
        const t = i / steps
        const u = 1 - t
        const at = (k: keyof Point) => u ** 3 * start[k] + 3 * u * t * (u * a[k] + t * b[k]) + t ** 3 * end[k]
        stroke.push({ x: at('x'), y: at('y') })
      }
    }
  }
  return strokes
}

const glyphs = Object.fromEntries(Object.entries({ ...letters, connectedG, ...drawings })
  .map(([key, path]) => [key, sample(path)]))

// A broad downstroke and light upstroke with a short taper at each pen lift.
// Compute the box from the actual outline, including dots and ornament tips.
function outlines(strokes: Stroke[]): Vector {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  const d = strokes.map(stroke => {
    const front: string[] = [], back: string[] = []
    const last = stroke.length - 1
    for (let i = 0; i <= last; i++) {
      const point = stroke[i]
      const a = stroke[Math.max(0, i - 1)], b = stroke[Math.min(last, i + 1)]
      const length = distance(a, b) || 1
      const dx = (b.x - a.x) / length, dy = (b.y - a.y) / length
      const pressure = 1.84 + .55 * dy - .28 * dx + .11 * Math.sin(i * .27)
      const taper = last < 6 ? 1 : .28 + .72 * Math.sqrt(Math.min(1, i / 6, (last - i) / 10))
      const edge = (radius: number) => {
        const x = point.x - radius * dy, y = point.y + radius * dx
        left = Math.min(left, x)
        top = Math.min(top, y)
        right = Math.max(right, x)
        bottom = Math.max(bottom, y)
        return Math.round(x * 100) / 100 + ' ' + Math.round(y * 100) / 100
      }
      front.push(edge(pressure * taper))
      back.push(edge(-pressure * taper))
    }
    return 'M' + front.join('L') + 'L' + back.reverse().join('L') + 'Z'
  })
  const pad = Math.max(9, (right - left) * .045)
  return { d, box: [left - pad, top - 10, right - left + 2 * pad, bottom - top + 20] }
}

export function illustrated(name: string, motif: Motif, joinG: boolean): Vector {
  if (spelling(name) !== name) throw new Error('Invalid lettering')
  const strokes: Stroke[] = []
  const slope = Math.min(.065, 28 / (name.length * 46))
  let x = 0
  let pen: Stroke | undefined
  function place(parts: Stroke[], scale: number, height: number, lift = 0) {
    return parts.map(line => line.map(point => {
      const px = x + point.x * scale
      return { x: px, y: point.y * height + lift - slope * px }
    }))
  }

  for (const [i, char] of [...name].entries()) {
    if (" -'".includes(char)) {
      if (char !== ' ') strokes.push(...place(glyphs[char], 1, 1))
      x += char === ' ' ? 49 : char === '-' ? 37 : 21
      pen = undefined
      continue
    }
    const cap = /[A-Z]/.test(char)
    const size = cap ? (i === 0 ? 1 : .71) : 1 - Math.min(.13, i * .016)
    const beat = 1 + .065 * Math.sin(i * 2.1 + char.charCodeAt(0))
    const joined = char === 'G' && joinG
    const parts = place(glyphs[joined ? 'connectedG' : char], size, size * beat)
    // G exits on its crossbar. Other letters have dots and crossbars after the body.
    const body = char === 'G' ? parts[1] : parts[0]
    const tip = body[body.length - 1]
    // The small o leaves the pen high. Ease the next entry into its exit
    // without shifting the baseline or closing the counter of a repeated o.
    if (pen && name[i - 1] === 'o' && body[0].x === x) {
      const lift = pen[pen.length - 1].y - body[0].y
      const transition = Math.min(11, body.length - 1)
      for (let j = 0; j < transition; j++) body[j].y += lift * (1 - j / transition) ** 2
    }
    if (pen && distance(pen[pen.length - 1], body[0]) < .01) {
      pen.push(...body.slice(1))
    } else {
      pen = body
      strokes.push(body)
    }
    for (const part of parts) if (part !== body) strokes.push(part)
    x = tip.x
    if (char === 'N' && i < name.length - 1) {
      x -= 24 * size
      pen = undefined
    }
    if (char === 'G' && !joined && i < name.length - 1) {
      x += 15 * size
      pen = undefined
    }
  }

  if (motif !== 'none' && pen) {
    const tip = pen[pen.length - 1]
    const drawing = place(glyphs[motif], 1, 1, tip.y + slope * x - 20)
    const end = drawing[0][0]
    // Leave room for the widest petal and avoid collisions with tall last letters.
    const gap = motif === 'flower' ? 49 : 36
    for (const line of drawing) for (const p of line) p.x += gap
    for (let i = 1; i < 18; i++) {
      const t = i / 18
      pen.push({ x: tip.x + gap * t, y: tip.y + (end.y - tip.y) * t * t })
    }
    pen.push(...drawing[0])
    strokes.push(...drawing.slice(1))
  }
  return outlines(strokes)
}
