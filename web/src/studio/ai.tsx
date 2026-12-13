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

const strokes = {
  neat: 'M6 27C25 2 47 0 33 16S5 38 12 29Q23 20 38 25Q44 26 52 16Q42 35 57 23Q63 17 62 22Q60 28 75 21',
  bold: 'M4 14Q56 -6 25 16L14 28L46 10L33 29L57 9L46 25L67 14Q79 7 72 17Q68 26 11 34Q50 23 74 30',
  cute: 'M6 26C3 21 19 13 22 19C25 27 15 31 18 23Q29 10 32 20T44 21Q47 17 50 24T67 26C44 7 65 5 65 16C71 1 85 8 67 26',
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
        <svg viewBox="0 0 80 40" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"
          strokeWidth={s === 'bold' ? 2.6 : 1.7} aria-hidden="true"><path d={strokes[s]} /></svg>
        {text[s]}
      </button>)}
    </div>
    <p>{text.left} {quota.remaining}</p>
    <p className="notice" id="consent">{text.consent}</p>
    <details><summary>{text.privacy}</summary><p className="notice">{text.retention}</p></details>
    {!quota.remaining && <p role="status">{text.reset} {new Date(quota.resetAt).toLocaleString()}</p>}
    <button type="button" className="confirm-ai" onClick={submit} disabled={!quota.remaining}>{text.aiCreate}</button>
    <button type="button" className="close" onClick={close}>{text.close}</button>
  </dialog>
}
