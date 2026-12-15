export type Locale = 'ko' | 'en'
export type Mode = 'script' | 'design' | 'ai'
export type Style = 'neat' | 'bold' | 'cute'
export type Index = 0 | 1 | 2
export type Vector = { d: string[]; box: [number, number, number, number] }
export type Trio = [Vector, Vector, Vector]
export type Quota = { day: string; remaining: number; resetAt: string }
export type AiInput = { name: string; style: Style; day: string; requestId: string; guide?: true }
