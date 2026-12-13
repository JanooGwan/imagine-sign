// @vitest-environment jsdom
import type { Vector } from '@inky/shared/types'
import { afterEach, expect, it, vi } from 'vitest'
import { openImage, png, save, svg } from '../web/src/ink/export'

const sample: Vector = {
  d: ['M0 0L20 0L20 20Z', 'M20 20L40 20L40 40Z'],
  box: [-10, -5, 100, 50],
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('serializes the original viewBox and each ink path as standalone SVG', () => {
  const result = svg({ ...sample, name: '김하늘' } as Vector)
  const root = new DOMParser().parseFromString(result, 'image/svg+xml').documentElement

  expect(root.namespaceURI).toBe('http://www.w3.org/2000/svg')
  expect(root.getAttribute('viewBox')).toBe('-10 -5 100 50')
  expect(Array.from(root.children, (element) => element.localName)).toEqual(['path', 'path'])
  expect(Array.from(root.children, (path) => path.getAttribute('d'))).toEqual(sample.d)
  expect(result).not.toMatch(/<text|<image|<script|href=|김하늘/)
})

it('rejects path data that could introduce extra SVG markup', () => {
  expect(() => svg({ ...sample, d: ['M0 0" /><script>alert(1)</script><path d="'] }))
    .toThrow('EXPORT_FAILED')
})

it('rejects missing outlines and an invalid viewBox', async () => {
  expect(() => svg({ ...sample, d: [] })).toThrow('EXPORT_FAILED')
  expect(() => svg({ ...sample, d: ['  '] })).toThrow('EXPORT_FAILED')
  await expect(png({ ...sample, box: [0, 0, 0, 100] })).rejects.toThrow('EXPORT_FAILED')
})

function canvasStub(blob: Blob | null) {
  const context = { setTransform: vi.fn(), fill: vi.fn(), fillStyle: '' }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(context as unknown as CanvasRenderingContext2D)
  vi.stubGlobal('Path2D', class TestPath {
    constructor(readonly d: string) {}
  })
  let raster: { width: number; height: number; mime?: string } | undefined
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
    function (this: HTMLCanvasElement, callback, mime) {
      raster = { width: this.width, height: this.height, mime }
      callback(blob)
    },
  )
  return { context, get raster() { return raster } }
}

it.each([
  { box: sample.box, width: 2048, height: 1024 },
  { box: [-10, -5, 50, 100] as Vector['box'], width: 1024, height: 2048 },
])('fits $box into a transparent $width by $height PNG', async ({ box, width, height }) => {
  const image = new Blob(['encoded PNG'], { type: 'image/png' })
  const canvas = canvasStub(image)

  await expect(png({ ...sample, box })).resolves.toBe(image)

  expect(canvas.raster).toEqual({ width, height, mime: 'image/png' })
  expect(canvas.context.setTransform).toHaveBeenCalledWith(20.48, 0, 0, 20.48, 204.8, 102.4)
  expect(canvas.context.fill.mock.calls.map(([path]) => path.d)).toEqual(sample.d)
  const path = new DOMParser().parseFromString(svg(sample), 'image/svg+xml').querySelector('path')
  expect(canvas.context.fillStyle).toBe(path?.getAttribute('fill'))
})

it('rejects when the encoder returns a null Blob', async () => {
  canvasStub(null)
  await expect(png(sample)).rejects.toThrow('EXPORT_FAILED')
})

function downloadStub() {
  const createObjectURL = vi.fn(() => 'blob:https://inky.test/image')
  const revokeObjectURL = vi.fn()
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = createObjectURL
    static revokeObjectURL = revokeObjectURL
  })
  const activated: HTMLAnchorElement[] = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.isConnected).toBe(true)
    activated.push(this)
  })
  vi.useFakeTimers()
  return { createObjectURL, revokeObjectURL, activated }
}

it('downloads the original Blob under the requested filename and releases its URL afterward', () => {
  const download = downloadStub()
  const file = new Blob(['original PNG'], { type: 'image/png' })

  save(file, 'signpen-ai.png')

  expect(download.createObjectURL).toHaveBeenCalledWith(file)
  expect(download.activated).toHaveLength(1)
  expect(download.activated[0].href).toBe('blob:https://inky.test/image')
  expect(download.activated[0].download).toBe('signpen-ai.png')
  expect(download.activated[0].isConnected).toBe(false)
  expect(download.revokeObjectURL).not.toHaveBeenCalled()
  vi.runAllTimers()
  expect(download.revokeObjectURL).toHaveBeenCalledWith('blob:https://inky.test/image')
})

it('opens the image in an opener-isolated tab for a manual save', () => {
  const download = downloadStub()

  openImage(new Blob(['original PNG'], { type: 'image/png' }))

  expect(download.activated).toHaveLength(1)
  expect(download.activated[0].target).toBe('_blank')
  expect(download.activated[0].relList.contains('noopener')).toBe(true)
  expect(download.activated[0].hasAttribute('download')).toBe(false)
  vi.runAllTimers()
  expect(download.revokeObjectURL).toHaveBeenCalledWith('blob:https://inky.test/image')
})

it('offers image opening automatically when the browser has no download support', () => {
  vi.spyOn(HTMLAnchorElement.prototype, 'download', 'get')
    .mockReturnValue(undefined as unknown as string)
  const download = downloadStub()

  save(new Blob(['original PNG'], { type: 'image/png' }), 'signpen-ai.png')

  expect(download.activated).toHaveLength(1)
  expect(download.activated[0].target).toBe('_blank')
  expect(download.activated[0].relList.contains('noopener')).toBe(true)
  expect(download.activated[0].hasAttribute('download')).toBe(false)
})
