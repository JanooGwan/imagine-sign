// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import * as ink from '../web/src/ink/script'
import * as output from '../web/src/ink/export'
import { Studio } from '../web/src/studio/Studio'

let faces: ink.FaceSet
beforeAll(async () => {
  vi.stubGlobal('fetch', async (path: string) =>
    new Response(new Uint8Array(await readFile('web/public' + decodeURIComponent(path)))))
  try {
    faces = await ink.loadFaces()
  } finally {
    vi.unstubAllGlobals()
  }
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  history.replaceState(null, '', '/')
})

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const input = () => screen.getByRole<HTMLInputElement>('textbox')
const type = (value: string) => fireEvent.change(input(), { target: { value } })
const enter = () => fireEvent.keyDown(input(), { key: 'Enter' })

it('submits exactly once with the final Hangul syllable after composition', async () => {
  const generate = vi.spyOn(ink, 'script')
  render(<Studio initialLocale="ko" />)
  expect(input().value).toBe('')
  expect(document.title).toContain('SignPen')
  expect(screen.getByText('SignPen')).toBeTruthy()
  expect(button('저장하기').disabled).toBe(true)
  fireEvent.compositionStart(input())
  type('김하느')
  enter()
  expect(screen.queryByRole('alert')).toBeNull()
  type('김하늘')
  fireEvent.compositionEnd(input())
  enter()
  await waitFor(() => expect(button('저장하기').disabled).toBe(false))
  expect(generate).toHaveBeenCalledTimes(1)
  expect(generate.mock.calls[0][0]).toBe('김하늘')
  expect(screen.getByRole('status').textContent).toContain('1 / 3')
})

it('rejects invalid input in place and retains the name when leaving unavailable AI', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 503 }))
  render(<Studio initialLocale="en" />)
  type('A--B')
  fireEvent.click(button('CREATE'))
  expect(screen.getByRole('alert').textContent).toContain('1–24')
  expect(document.activeElement).toBe(input())
  expect(input().value).toBe('A--B')
  type('A-B')
  fireEvent.click(button('AI'))
  await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/unavailable/i))
  fireEvent.click(button('BACK TO SCRIPT'))
  expect(input().value).toBe('A-B')
  expect(button('SCRIPT').getAttribute('aria-pressed')).toBe('true')
})

it('locks save during loading and discards results for edited names', async () => {
  let release!: (faces: ink.FaceSet) => void
  vi.spyOn(ink, 'loadFaces').mockReturnValueOnce(new Promise(resolve => { release = resolve }))
  render(<Studio initialLocale="en" />)
  type('Luna')
  enter()
  expect(button('SAVE').disabled).toBe(true)
  type('Kim')
  await act(async () => release(faces))
  await waitFor(() => expect(history.state.step).toBe('input'))
  expect(button('SAVE').disabled).toBe(true)
  expect(screen.queryByRole('status')?.textContent).not.toContain('1 / 3')
})

it('locks save after font failure and offers a working retry', async () => {
  vi.spyOn(ink, 'loadFaces').mockRejectedValueOnce(new Error('offline'))
  render(<Studio initialLocale="en" />)
  type('김')
  enter()
  await screen.findByRole('alert')
  expect(button('SAVE').disabled).toBe(true)
  fireEvent.click(button('RETRY'))
  await waitFor(() => expect(button('SAVE').disabled).toBe(false))
})

it('keeps each position across modes and languages, with scoped keyboard navigation', async () => {
  render(<Studio initialLocale="ko" />)
  type('  김    Min ')
  fireEvent.click(button('만들기'))
  await waitFor(() => expect(button('저장하기').disabled).toBe(false))
  const count = () => screen.getByRole('status').textContent
  fireEvent.click(button('디자인'))
  fireEvent.click(button('다음'))
  const art = screen.getByRole('img').innerHTML
  fireEvent.click(button('필기체'))
  expect(count()).toContain('1 / 3')
  fireEvent.keyDown(input(), { key: 'ArrowRight' })
  expect(count()).toContain('1 / 3')
  fireEvent.keyDown(button('이전'), { key: 'ArrowLeft' })
  expect(count()).toContain('3 / 3')
  fireEvent.click(button('EN'))
  fireEvent.click(button('DESIGN'))
  expect(count()).toContain('2 / 3')
  expect(screen.getByRole('img').innerHTML).toBe(art)
  expect(location.pathname).toBe('/en/')
  expect(history.state).toEqual({ step: 'result', locale: 'en' })
  expect(document.documentElement.lang).toBe('en')
  fireEvent.click(button('CHANGE NAME'))
  expect(input().value).toBe('  김    Min ')
  expect(input().selectionEnd).toBe(input().value.length)
  await waitFor(() => expect(input().selectionStart).toBe(0))
  type('렌')
  expect(button('SAVE').disabled).toBe(true)
})

it('exports the visible vector under a generic filename with a separate open gesture', async () => {
  // jsdom has no modal dialog implementation or file download support.
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) { this.open = true },
    close(this: HTMLDialogElement) { this.open = false },
  })
  const save = vi.spyOn(output, 'save').mockImplementation(() => {})
  const open = vi.spyOn(output, 'openImage').mockImplementation(() => {})
  render(<Studio initialLocale="en" />)
  type('Luna Kim')
  enter()
  await waitFor(() => expect(button('SAVE').disabled).toBe(false))
  fireEvent.click(button('PREVIOUS'))
  fireEvent.click(button('SAVE'))
  expect(screen.getByRole('dialog').textContent).toMatch(/refresh/i)
  fireEvent.click(button('SVG'))
  expect(save).toHaveBeenCalledWith(expect.any(Blob), 'signpen-script-03.svg')
  expect(open).not.toHaveBeenCalled()
  fireEvent.click(button('OPEN IMAGE'))
  expect(open).toHaveBeenCalledWith(save.mock.calls[0][0])
})

it('keeps the caret in place when typing into a previously submitted name', async () => {
  render(<Studio initialLocale="en" />)
  type('Luna')
  enter()
  await waitFor(() => expect(button('SAVE').disabled).toBe(false))
  input().focus()
  type('Luna K')
  await waitFor(() => expect(history.state.step).toBe('input'))
  expect(input().selectionStart).toBe(6)
  expect(button('SAVE').disabled).toBe(true)
})

it('restores the live locale even when an obsolete history entry falls back to input', () => {
  render(<Studio initialLocale="ko" />)
  fireEvent.click(button('EN'))
  history.replaceState({ locale: 'ko', step: 'result' }, '', '/ko/')
  fireEvent.popState(window, { state: history.state })
  expect(location.pathname).toBe('/en/')
  expect(history.state).toEqual({ locale: 'en', step: 'input' })
})

it.each(['Change Name', 'direct edit'])('returns to the original input history entry via %s', async route => {
  history.replaceState({ previous: true }, '', '/before/')
  history.pushState(null, '', '/ko/')
  const studio = render(<Studio initialLocale="ko" />)
  type('Luna')
  enter()
  await waitFor(() => expect(button('저장하기').disabled).toBe(false))
  fireEvent.click(button('EN'))
  if (route === 'Change Name') {
    fireEvent.click(button('CHANGE NAME'))
    await waitFor(() => expect(input().selectionStart).toBe(0))
    expect(input().selectionEnd).toBe(4)
  } else {
    input().focus()
  }
  type('Luna K')
  await waitFor(() => expect(history.state).toEqual({ step: 'input', locale: 'en' }))
  expect(input().selectionStart).toBe(6)
  expect(location.pathname).toBe('/en/')
  // jsdom models the preceding page in this same window, so detach the editor first.
  studio.unmount()
  const back = new Promise(resolve => window.addEventListener('popstate', resolve, { once: true }))
  history.back()
  await back
  expect(location.pathname).toBe('/before/')
})
