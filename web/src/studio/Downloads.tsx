import { useRef, useState } from 'react'
import type { Vector } from '@inky/shared/types'
import { openImage, png, save, svg } from '../ink/export'
import { Underline } from './Artwork'
import type { Copy } from './copy'

export function Downloads({ text, vector, filename }: {
  text: Copy
  vector: Vector | Blob
  filename: string
}) {
  const formats = useRef<HTMLDivElement>(null)
  const [file, setFile] = useState<Blob>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function download(format: 'png' | 'svg') {
    setFailed(false)
    setBusy(true)
    setFile(undefined)
    try {
      const image = vector instanceof Blob ? vector : format === 'png' ? await png(vector) : new Blob([svg(vector)], { type: 'image/svg+xml' })
      if (!formats.current?.isConnected) return
      setFile(image)
      save(image, filename + '.' + format)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return <>
    <div ref={formats} className="formats">
      <button disabled={busy} onClick={() => download('png')}>PNG</button>
      {!(vector instanceof Blob) && <button disabled={busy} onClick={() => download('svg')}>SVG</button>}
    </div>
    {busy && <p role="status">{text.saving}</p>}
    {failed && <p role="alert">{text.failed}</p>}
    {file && <button className="link" onClick={() => {
      try { openImage(file) } catch { setFailed(true) }
    }}>{text.open}<Underline /></button>}
  </>
}
