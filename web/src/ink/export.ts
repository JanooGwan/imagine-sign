import type { Vector } from '@inky/shared/types'

export const INK_COLOR = '#171915'

const maxPngSide = 2048
const pathData = /^[\t\n\r ]*[Mm][MmZzLlHhVvCcSsQqTtAaEe0-9.,+\-\t\n\r ]+$/

function validateVector({ d, box }: Vector): void {
  if (!box.every(Number.isFinite) || box[2] <= 0 || box[3] <= 0
    || d.length === 0 || d.some((path) => !pathData.test(path))) {
    throw new Error('EXPORT_FAILED')
  }
}

export function svg(vector: Vector): string {
  validateVector(vector)
  const paths = vector.d.map((d) => `<path d="${d}" fill="${INK_COLOR}"/>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vector.box.join(' ')}">${paths}</svg>`
}

export async function png(vector: Vector): Promise<Blob> {
  validateVector(vector)
  const [x, y, width, height] = vector.box
  const scale = maxPngSide / Math.max(width, height)
  const scaledWidth = width * scale
  const scaledHeight = height * scale

  try {
    const canvas = document.createElement('canvas')
    canvas.width = Math.min(maxPngSide, Math.max(1, Math.ceil(scaledWidth)))
    canvas.height = Math.min(maxPngSide, Math.max(1, Math.ceil(scaledHeight)))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas context unavailable')

    // Center the viewBox when a non-integer dimension is rounded to a whole pixel.
    const offsetX = (canvas.width - scaledWidth) / 2 - x * scale
    const offsetY = (canvas.height - scaledHeight) / 2 - y * scale
    context.setTransform(scale, 0, 0, scale, offsetX, offsetY)
    context.fillStyle = INK_COLOR
    for (const d of vector.d) context.fill(new Path2D(d))

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((file) => {
        if (file) resolve(file)
        else reject(new Error('PNG encoding failed'))
      }, 'image/png')
    })
  } catch (cause) {
    throw new Error('EXPORT_FAILED', { cause })
  }
}

function activateImage(file: Blob, filename?: string): void {
  const link = document.createElement('a')
  if (filename !== undefined && typeof link.download === 'string') {
    link.download = filename
  } else {
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
  }

  const url = URL.createObjectURL(file)
  try {
    link.href = url
    document.body.append(link)
    link.click()
  } finally {
    link.remove()
    // The browser can consume the URL asynchronously after the click returns.
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
}

export function save(file: Blob, filename: string): void {
  activateImage(file, filename)
}

// Browsers can silently block a download. Call this from an alternate user gesture.
export function openImage(file: Blob): void {
  activateImage(file)
}
