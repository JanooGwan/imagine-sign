import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { normalizeName } from '@inky/shared/name'
import type { Locale, Style, Vector } from '@inky/shared/types'
import { openImage, png, save, svg } from '../ink/export'
import { AIExample, AIImage, AIOptions, useAI } from './ai'
import { copy, type Copy } from './copy'
import { initialState, reduce, type Step } from './state'
import { Arrow, Binding, Mascot, Sample, Seal, Signature, Sparkle, Symbol, Underline } from './Artwork'

function SaveDialog({ text, vector, filename, close }: {
  text: Copy
  vector: Vector | Blob
  filename: string
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [file, setFile] = useState<Blob>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  async function download(format: 'png' | 'svg') {
    setFailed(false)
    setBusy(true)
    setFile(undefined)
    try {
      const image = vector instanceof Blob ? vector : format === 'png' ? await png(vector) : new Blob([svg(vector)], { type: 'image/svg+xml' })
      if (!dialog.current?.open) return
      setFile(image)
      save(image, filename + '.' + format)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return <dialog ref={dialog} aria-labelledby="save-title" aria-describedby="reminder"
    onCancel={event => { event.preventDefault(); close() }}>
    <h2 id="save-title">{text.save}</h2>
    <p id="reminder">{text.reminder}</p>
    <div className="formats">
      <button disabled={busy} onClick={() => download('png')}>PNG</button>
      {!(vector instanceof Blob) && <button disabled={busy} onClick={() => download('svg')}>SVG</button>}
    </div>
    {busy && <p role="status">{text.saving}</p>}
    {failed && <p role="alert">{text.failed}</p>}
    {file && <button className="link" onClick={() => {
      try { openImage(file) } catch { setFailed(true) }
    }}>{text.open}<Underline /></button>}
    <button className="close" onClick={close}>{text.close}</button>
  </dialog>
}

export function Studio({ initialLocale }: { initialLocale: Locale }) {
  const [state, dispatch] = useReducer(reduce, initialLocale, initialState)
  const { raw, locale, mode, status, step, works } = state
  const text = copy[locale]
  const [modeChosen, setModeChosen] = useState(false)
  const [rejectedPaste, setRejectedPaste] = useState(false)
  const ai = mode === 'ai'
  const image = useAI(ai)
  const [style, setStyle] = useState<Style>('neat')
  const [options, setOptions] = useState(false)
  const index = ai ? 0 : state.indices[mode]
  const vector = ai ? undefined : works?.[mode][index]
  const artwork = ai ? image.work?.file : vector
  const fieldError = rejectedPaste ? text.multilinePaste : status === 'invalid' ? text.invalid : undefined
  const input = useRef<HTMLInputElement>(null)
  const result = useRef<HTMLElement>(null)
  const saveButton = useRef<HTMLButtonElement>(null)
  const composing = useRef(false)
  const touch = useRef<{ clientX: number; clientY: number } | null>(null)
  const previous = useRef(step)

  useLayoutEffect(() => {
    document.documentElement.lang = locale
    document.title = text.title
  }, [locale, text])

  // A stale popstate may restore the current step under a different locale.
  useLayoutEffect(() => {
    const path = '/' + locale + '/'
    if (previous.current === 'result' && step === 'input' && history.state?.step === 'result') {
      // Editing on the spread invalidates the result immediately. Reuse the input
      // entry beneath it, just as the mobile Change Name action does.
      history.back()
    } else if (location.pathname !== path || history.state?.step !== step || history.state?.locale !== locale) {
      history.replaceState({ step, locale }, '', path)
    }
    if (step === previous.current) return
    if (step === 'input' && document.activeElement !== input.current) {
      input.current?.focus()
      input.current?.select()
    } else if (step === 'result') {
      if (previous.current === 'save') saveButton.current?.focus()
      else result.current?.focus()
    }
    previous.current = step
  })

  useEffect(() => {
    function restore(event: PopStateEvent) {
      setOptions(false)
      const step = event.state?.step
      dispatch({ type: 'step', step: step === 'result' || step === 'save' ? step : 'input' })
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])

  function go(next: Step) {
    if (next === step) return
    history.pushState({ step: next, locale }, '')
    dispatch({ type: 'step', step: next })
  }

  async function generate(confirmed = false, guide = false) {
    if (composing.current) return
    setRejectedPaste(false)
    const name = normalizeName(raw)
    if (!name) {
      dispatch({ type: 'invalid' })
      input.current?.focus()
      return
    }
    if (ai) {
      if (!image.quota || image.pending) return
      if (!confirmed) {
        setOptions(true)
        return
      }
      setOptions(false)
      void image.create(name, style, guide)
    }
    go('result')
    if (works || status === 'loading') {
      result.current?.focus()
      return
    }
    const { revision } = state
    dispatch({ type: 'start', name })
    try {
      const [{ script, loadFaces }, { design }] = await Promise.all([
        import('../ink/script'), import('../ink/design'),
      ])
      const group = script(name, await loadFaces())
      dispatch({ type: 'finish', revision, works: { script: group, design: design(group) } })
    } catch {
      dispatch({ type: 'finish', revision })
    }
  }

  function chooseMode(mode: typeof state.mode) {
    setModeChosen(true)
    if (mode === 'ai' && ai && !image.pending) void image.refresh()
    dispatch({ type: 'mode', mode })
  }

  function move(delta: 1 | -1) {
    dispatch({ type: 'move', delta })
  }

  const unavailable = <div className="unavailable">
    <p role="status">{image.quota === undefined ? text.checking : text.unavailable}</p>
    <button type="button" className="link" onClick={() => chooseMode('script')}>
      {text.back}<Underline />
    </button>
  </div>

  return <main className={'notebook ' + (step === 'input' ? 'entry' : 'view')} lang={locale}>
    <Binding />
    <header>
      <div className="brand">SignPen</div>
      <div className="language">
        {(['ko', 'en'] as const).map(value =>
          <button key={value} type="button" aria-pressed={locale === value}
            onClick={() => dispatch({ type: 'locale', locale: value })}>
            {value.toUpperCase()}{locale === value && <Underline />}
          </button>)}
      </div>
      <Mascot wink={step !== 'input' && !!artwork} />
    </header>

    <form className="editor" autoComplete="off" onSubmit={event => { event.preventDefault(); void generate() }}>
      <div className="entry-only">
        <h1><label htmlFor="name">{text.question[0]} <span>{text.question[1]}</span></label></h1>
        <div className="field">
          <input ref={input} id="name" autoComplete="off" spellCheck={false} autoCapitalize="off"
            autoCorrect="off" value={raw} placeholder={text.sample}
            aria-invalid={!!fieldError} aria-describedby={fieldError ? 'error' : undefined}
            onCompositionStart={() => { composing.current = true }}
            onCompositionEnd={() => { composing.current = false }}
            onPaste={event => {
              const multiline = /[\r\n]/.test(event.clipboardData.getData('text/plain'))
              if (multiline) event.preventDefault()
              setRejectedPaste(multiline)
            }}
            onChange={event => {
              setRejectedPaste(false)
              image.clear()
              dispatch({ type: 'edit', raw: event.target.value })
            }}
            onKeyDown={event => {
              if (event.key !== 'Enter' || composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return
              event.preventDefault()
              if (!event.repeat) void generate()
            }} />
          <Underline />
        </div>
        {fieldError && <p id="error" role="alert">{fieldError}</p>}
      </div>
      <div className="modes" data-chosen={modeChosen} role="group" aria-label={text.mode}>
        {(['script', 'design', 'ai'] as const).map(value =>
          <button type="button" key={value} aria-pressed={value === mode}
            onClick={() => chooseMode(value)}>
            <Symbol mode={value} />{text[value]}
            {value === mode && <Underline double />}
          </button>)}
      </div>
      {ai ? (image.quota || image.work ? <div className="ai-control">
        <button className="link" type="submit" disabled={image.pending || !image.quota}>{text.pick}<Underline /></button>
        <p>{image.quota ? text.left + ' ' + image.quota.remaining : text.unavailable}</p>
      </div> : unavailable) : <button className="action create entry-only" type="submit">
        <Seal />{text.create}
      </button>}
    </form>

    <section ref={result} tabIndex={-1} aria-label={text.signature} className="result"
      onKeyDown={event => {
        if (!vector || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
        event.preventDefault()
        move(event.key === 'ArrowLeft' ? -1 : 1)
      }}>
      <h2><Sparkle />{artwork ? text.signature : text.example}<Sparkle /></h2>
      <div className="carousel"
        onTouchStart={event => { touch.current = event.touches.length === 1 ? event.touches[0] : null }}
        onTouchEnd={event => {
          if (!touch.current) return
          const dx = event.changedTouches[0].clientX - touch.current.clientX
          const dy = event.changedTouches[0].clientY - touch.current.clientY
          touch.current = null
          if (Math.abs(dx) > Math.max(40, Math.abs(dy))) move(dx < 0 ? 1 : -1)
        }}>
        {ai ? <div className="ai-preview">
          {image.work ? <AIImage file={image.work.file} alt={text.signature} /> :
            !image.pending && !image.error && <AIExample style={style} label={text.example} />}
          {(image.pending || image.error || image.work) && <p role="status">{image.pending ? text.drawing : image.error ? text[image.error]
            : image.work?.fallback ? text.guideFallback
            : image.work ? text[image.work.style] + ' · ' + text.gesture[image.work.style] : ''}</p>}
        </div> : <>
        <button className="prev" aria-label={text.previous} disabled={!vector} onClick={() => move(-1)}><Arrow /></button>
        {vector
          ? <Signature key={mode + index} vector={vector} label={text.signature} />
          : status === 'loading' ? <p>{text.loading}</p>
          : status === 'error' ? <div>
            <p role="alert">{text.error}</p>
            <button className="link" onClick={() => void generate()}>{text.retry}<Underline /></button>
          </div>
          : <Sample korean={locale === 'ko'} label={text.example} />}
        <button className="next" aria-label={text.next} disabled={!vector} onClick={() => move(1)}><Arrow /></button>
        </>}
      </div>
      {!ai && <div className="dots" aria-hidden="true">
        {[0, 1, 2].map(i => <i key={i} className={i === index ? 'selected' : ''} />)}
      </div>}
      {!ai && <span className="sr-only" role="status">
        {vector ? text[mode] + ' ' + (index + 1) + ' / 3' : status === 'loading' ? text.loading : ''}
      </span>}
      <button ref={saveButton} className="action save" disabled={!artwork || (ai && image.pending)} onClick={() => go('save')}>
        <Seal />{text.save}
      </button>
      <button className="link change" onClick={() => history.back()}>{text.change}<Underline /></button>
    </section>
    {ai && options && image.quota && <AIOptions text={text} quota={image.quota} style={style}
      canGuide={/^[가-힣]{1,4}$/.test(normalizeName(raw) ?? '')}
      choose={setStyle} submit={guide => void generate(true, guide)} close={() => setOptions(false)} />}
    {step === 'save' && artwork &&
      <SaveDialog text={text} vector={artwork} filename={ai ? 'signpen-ai' : `signpen-${mode}-0${index + 1}`} close={() => history.back()} />}
  </main>
}
