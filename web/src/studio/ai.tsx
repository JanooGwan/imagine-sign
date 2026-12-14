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
  const [work, setWork] = useState<{ file: Blob; style: Style }>()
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

  async function create(name: string, style: Style) {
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
      if (request.current === controller) setWork({ file, style })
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
  neat: 'M8 29C-2 17 27 -1 40 6C53 13 28 38 19 33C12 28 38 11 48 17C54 21 40 28 39 25C37 22 54 14 53 18C51 24 48 27 59 18Q58 23 64 19C72 14 69 10 66 15Q64 19 76 12M55 11l2 -2',
  bold: 'M5 27C14 20 42 1 36 7L16 35L53 10L34 31Q43 22 51 24L58 19L55 25L68 4L63 30L51 10L76 17C56 22 25 27 9 34M8 18Q27 8 46 5',
  cute: 'M5 28C19 10 34 28 17 32C4 35 12 15 19 14C15 1 23 7 26 11C32 0 37 6 34 14C47 25 27 35 19 27C15 22 39 22 47 26C59 33 65 17 59 18C53 19 48 37 74 21M22 18l.1 1M30 17l.1 1M25 20q2 2 3 -1M66 12q-6 -6 -7 -2q0 3 8 6q6 -8 2 -8q-2 0 -3 4',
}

export function AIExample({ style, label }: { style: Style; label?: string }) {
  return <svg viewBox="0 0 80 40" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"
    strokeWidth={(style === 'bold' ? 2 : 1.4) * (label ? .55 : 1)}
    role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label}>
    <path d={strokes[style]} />
  </svg>
}

export function AIOptions({ text, quota, style, choose, submit, close }: {
  text: Copy; quota: Quota; style: Style; choose: (s: Style) => void
  submit: () => void; close: () => void
}) {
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
    <p className="notice" id="consent">{text.consent}</p>
    <details><summary>{text.privacy}</summary><p className="notice">{text.retention}</p></details>
    {!quota.remaining && <p role="status">{text.reset} {new Date(quota.resetAt).toLocaleString()}</p>}
    <button type="button" className="confirm-ai" onClick={submit} disabled={!quota.remaining}>{text.aiCreate}</button>
    <button type="button" className="close" onClick={close}>{text.close}</button>
  </dialog>
}
