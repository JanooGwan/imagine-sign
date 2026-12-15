import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { AiInput, Quota, Style } from '@inky/shared/types'
import type { Copy } from './copy'

let temporaryID: string | undefined
function clientHeaders() {
  const key = 'signpen-client'
  let id = temporaryID ??= crypto.randomUUID()
  try {
    const saved = localStorage.getItem(key)
    if (saved && /^[a-f0-9-]{36}$/.test(saved)) id = saved
    else localStorage.setItem(key, id)
  } catch { /* A private browser can still use a tab-scoped ID. */ }
  return { 'X-SignPen-Client': id }
}

export function useAI(active: boolean) {
  const [quota, setQuota] = useState<Quota | null>()
  const [work, setWork] = useState<{ file: Blob; style: Style; fallback: boolean }>()
  const [error, setError] = useState<'busy' | 'aiFailed' | 'changedDay'>()
  const [pending, setPending] = useState(false)
  const request = useRef<AbortController | null>(null)
  const serial = useRef(0)

  async function refresh() {
    const seq = ++serial.current
    try {
      const r = await fetch('/api/quota', { headers: clientHeaders(), cache: 'no-store',
        mode: 'same-origin', signal: AbortSignal.timeout(8000) })
      if (!r.ok) throw new Error()
      const data: Quota = await r.json()
      if (!data.day || !Number.isInteger(data.remaining) || !Date.parse(data.resetAt)) throw new Error()
      if (seq === serial.current) setQuota(data)
    } catch {
      if (seq === serial.current) setQuota(null)
    }
  }
  useEffect(() => {
    if (active && !request.current) void refresh()
  }, [active])
  useEffect(() => {
    if (!quota || !active) return
    const delay = Date.parse(quota.resetAt) - Date.now()
    if (delay <= 0) return
    const timer = setTimeout(refresh, delay + 500)
    return () => clearTimeout(timer)
  }, [quota, active])
  useEffect(() => () => request.current?.abort(), [])

  function clear() {
    request.current?.abort()
    request.current = null
    setWork(undefined)
    setPending(false)
    setError(undefined)
  }

  async function create(name: string, style: Style, guide: boolean) {
    if (!quota?.remaining || request.current) return
    const controller = new AbortController()
    request.current = controller
    serial.current++
    setError(undefined)
    setPending(true)
    const timeout = setTimeout(() => controller.abort(), 130000)
    let failure: 'busy' | 'aiFailed' | 'changedDay' = 'aiFailed'
    try {
      const input: AiInput = { name, style, day: quota.day, requestId: crypto.randomUUID() }
      if (guide) input.guide = true
      const r = await fetch('/api/signatures', {
        method: 'POST', mode: 'same-origin', redirect: 'error', cache: 'no-store',
        headers: { ...clientHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(input), signal: controller.signal,
      })
      if (!r.ok) {
        const { code } = await r.json()
        if (code === 'BUSY') failure = 'busy'
        if (code === 'DAY_CHANGED') failure = 'changedDay'
        throw new Error()
      }
      const file = await r.blob()
      if (file.type !== 'image/png' || !file.size) throw new Error()
      if (request.current === controller) setWork({ file, style, fallback: r.headers.get('X-SignPen-Result') === 'guide' })
    } catch {
      if (request.current === controller) setError(failure)
    } finally {
      clearTimeout(timeout)
      if (request.current === controller) {
        request.current = null
        setPending(false)
      }
      if (!request.current) void refresh()
    }
  }

  return { quota, work, pending, error, clear, create, refresh }
}

export function AIImage({ file, alt }: { file: Blob; alt: string }) {
  const image = useRef<HTMLImageElement>(null)
  useLayoutEffect(() => {
    const url = URL.createObjectURL(file)
    image.current!.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <img className="ai-image" ref={image} alt={alt} />
}

// Original illustrations of each stroke path, independent of the typed name.
const strokes: Record<Style, string> = {
  neat: 'M15 18 C13 14 2 23 5 26 C8 29 19 18 15 18 C14 18 12 19 11 20 M16 14 C24 6 24 9 20 16 C12 31 9 34 17 28 Q21 25 28 22 M25 19 Q30 16 35 16 L31 21 L23 23 L28 17 M27 22 L26 25 M20 27 Q29 23 40 21 M43 12 C41 16 33 27 39 22 L48 18 M33 26 C29 35 43 23 54 22 C46 22 59 10 60 14 C61 18 50 21 53 17 M46 25 Q61 18 76 19 M61 21 C58 27 54 33 65 27',
  bold: 'M6 23 C15 11 20 18 9 24 C1 29 5 18 19 14 Q28 11 25 15 Q16 24 10 34 M15 28 Q20 25 29 22 M23 18 L36 14 L31 20 L21 22 L27 16 M27 21 L25 25 M17 28 L44 19 M44 12 Q39 18 35 25 L49 17 M32 27 C26 36 44 23 57 20 C49 22 62 9 63 13 Q63 16 57 18 M42 25 Q62 17 77 17 M62 19 C57 26 53 29 57 28 Q68 25 76 28',
  cute: 'M14 16 C9 14 2 25 7 27 C14 30 21 15 14 16 Q12 16 10 19 M22 10 C21 17 11 33 19 27 Q23 23 26 23 M27 16 Q38 10 35 17 Q34 22 25 21 Q22 21 27 16 M30 21 L29 24 M22 26 Q31 23 39 23 M44 13 C40 19 36 29 41 24 Q45 19 49 20 M33 28 C33 35 46 24 55 21 C65 19 64 9 58 13 C50 18 52 23 58 20 M48 26 Q57 21 68 22 M60 23 C55 34 65 29 68 26 Q70 32 76 23',
}

export function AIExample({ style, label }: { style: Style; label?: string }) {
  return <svg viewBox="0 0 80 40" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"
    strokeWidth={(style === 'bold' ? 2 : 1.4) * (label ? .55 : 1)}
    role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label}>
    <path d={strokes[style]} />
  </svg>
}

export function AIOptions({ text, quota, style, choose, submit, close, canGuide }: {
  text: Copy; quota: Quota; style: Style; choose: (s: Style) => void
  canGuide: boolean; submit: (guide: boolean) => void; close: () => void
}) {
  const [guide, setGuide] = useState(false)
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return <dialog className="ai-options" ref={ref} aria-labelledby="ai-title" aria-describedby="consent"
    onCancel={e => { e.preventDefault(); close() }}>
    <h2 id="ai-title">{text.pick}</h2>
    <div className="swatches">
      {(['neat','bold','cute'] as const).map(s => <button type="button" key={s} aria-pressed={style === s} onClick={() => choose(s)}>
        <AIExample style={s} />
        {text[s]}
      </button>)}
    </div>
    <p className="style-hint" aria-live="polite">{text.gesture[style]}</p>
    <p>{text.left} {quota.remaining}</p>
    {canGuide && <label className="guide-option">
      <input type="checkbox" checked={guide} onChange={e => setGuide(e.target.checked)} aria-describedby="consent" />
      {text.guide}
    </label>}
    <p className="notice" id="consent" aria-live="polite">{canGuide && guide ? text.guideConsent : text.consent}</p>
    <details><summary>{text.privacy}</summary><p className="notice">{text.retention}</p></details>
    {!quota.remaining && <p role="status">{text.reset} {new Date(quota.resetAt).toLocaleString()}</p>}
    <button type="button" className="confirm-ai" onClick={() => submit(canGuide && guide)} disabled={!quota.remaining}>{text.aiCreate}</button>
    <button type="button" className="close" onClick={close}>{text.close}</button>
  </dialog>
}
