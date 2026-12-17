import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { illustrated, latinDraft, motifs, spelling, type Motif } from '../ink/illustrated'
import { drawings } from '../ink/letters'
import { Signature, Underline } from './Artwork'
import type { Copy } from './copy'
import { Downloads } from './Downloads'

const boxes = {
  star: '-28 -81 84 84', flower: '-28 -52 70 70',
  cat: '-14 -48 79 79', bunny: '-23 -70 91 91',
}

export function IllustratedDialog({ open, name, text, close }: {
  open: boolean
  name: string
  text: Copy
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [raw, setRaw] = useState(() => latinDraft(name))
  const [motif, setMotif] = useState<Motif>('star')
  const [join, setJoin] = useState(true)
  const value = spelling(raw)
  const vector = useMemo(() => open && value ? illustrated(value, motif, join) : null, [open, value, motif, join])

  useLayoutEffect(() => {
    if (!open) return
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [open])

  if (!open) return null
  return <dialog ref={dialog} className="illustrated" aria-labelledby="illustrated-title"
    onCancel={event => { event.preventDefault(); close() }}>
    <h2 id="illustrated-title">{text.illustrate}</h2>
    <button className="dismiss" aria-label={text.close} onClick={close}>×</button>
    <div className="proof">
      {vector ? <Signature vector={vector} label={text.signature} /> :
        <p role="alert" id="spelling-error">{text.spellingError}</p>}
    </div>
    <label className="spelling">{text.spelling}
      <span>
        <input autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
          value={raw} onChange={event => setRaw(event.target.value)} aria-invalid={!value}
          aria-describedby={value ? 'spelling-hint' : 'spelling-error'} />
        <Underline />
      </span>
    </label>
    <p id="spelling-hint">{text.spellingHint}</p>
    <div className="motifs" role="group" aria-label={text.motif}>
      {motifs.map(key => <button key={key} aria-pressed={motif === key} onClick={() => setMotif(key)}>
        <svg aria-hidden="true" viewBox={key === 'none' ? '0 0 32 32' : boxes[key]} fill="none"
          stroke="currentColor" strokeWidth={key === 'none' ? 1.5 : 4} strokeLinecap="round" strokeLinejoin="round">
          <path d={key === 'none' ? 'M6 17 Q17 15 26 16' : drawings[key]} />
        </svg>
        {text.motifs[key]}
      </button>)}
    </div>
    {value?.includes('G') && <div role="group" aria-label={text.crossbar} className="crossbar">
      {text.crossbar}
      {[false, true].map(flag => <button key={String(flag)} aria-pressed={join === flag} onClick={() => setJoin(flag)}>
        {flag ? text.join : text.separate}
      </button>)}
    </div>}
    {vector && <Downloads key={JSON.stringify([value, motif, join])} text={text}
      vector={vector} filename="signpen-illustrated" />}
    <p className="reminder">{text.reminder}</p>
  </dialog>
}
