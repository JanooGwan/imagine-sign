import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function visit(page: Page, width: number, height: number, path = '/en/') {
  await page.setViewportSize({ width, height })
  await page.goto(path)
  await expect(page.getByRole('textbox')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

async function checkLayout(page: Page) {
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
  const controls = page.getByRole('button').or(page.getByRole('textbox')).or(page.getByRole('alert'))
  expect(await controls.evaluateAll(elements => {
    const problems: string[] = []
    for (const [i, el] of elements.entries()) {
      const box = el.getBoundingClientRect()
      const name = el.getAttribute('aria-label') || el.textContent || el.tagName
      if (box.left < 0 || box.right > innerWidth) problems.push(name + ' off page')
      if (el.getAttribute('role') !== 'alert' && (box.width < 44 || box.height < 44)) {
        problems.push(name + ' too small')
      }
      for (const other of elements.slice(i + 1)) {
        const b = other.getBoundingClientRect()
        if (box.left < b.right && box.right > b.left && box.top < b.bottom && box.bottom > b.top) {
          problems.push(name + ' overlaps ' + other.textContent)
        }
      }
    }
    return problems
  })).toEqual([])
}

test('layout keeps controls and validation separate across the fold and at 200% reflow', async ({ page }) => {
  await visit(page, 360, 800)
  await page.getByRole('textbox').press('Enter')
  await expect(page.getByRole('alert')).toBeVisible()
  // 720 × 450 is the CSS viewport of a 1440 × 900 display at 200% browser zoom.
  for (const [width, height] of [[320, 640], [360, 800], [390, 844], [720, 450], [959, 800], [960, 800], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    await expect(button(page, 'SAVE')).toHaveCount(width >= 960 ? 1 : 0)
    await checkLayout(page)
  }
})

test('mobile marks an explicit return to Script', async ({ page }) => {
  await visit(page, 360, 800)
  await button(page, 'DESIGN').click()
  await button(page, 'SCRIPT').click()
  await expect(button(page, 'SCRIPT')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'SCRIPT').locator('.underline')).toBeVisible()
})

for (const [width, height] of [[390, 844], [1440, 900]]) {
  test('first render ' + width, async ({ page, browserName }) => {
    await visit(page, width, height, width === 390 ? '/ko/' : '/en/')
    await checkLayout(page)
    if (process.platform === 'linux' && browserName === 'chromium') {
      await expect(page).toHaveScreenshot('entry-' + width + '.png')
    }
  })
}

async function download(page: Page, filename: string) {
  const pending = page.waitForEvent('download')
  await button(page, filename.endsWith('.png') ? 'PNG' : 'SVG').press('Enter')
  const file = await pending
  expect(file.suggestedFilename()).toBe(filename)
  return readFile(await file.path())
}

const outlines = (page: Page) => page.getByRole('img').locator('path').evaluateAll(
  paths => paths.map(path => path.getAttribute('d')),
)

test('Hangul composition, language and spread changes preserve the second design and privacy', async ({ page }) => {
  await visit(page, 390, 844, '/ko/')
  const name = '김하늘'
  const leaks: string[] = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.protocol === 'blob:') return
    if (request.method() !== 'GET' || url.origin !== new URL(page.url()).origin ||
        decodeURIComponent(url.href).includes(name) || url.pathname.startsWith('/api/')) leaks.push(url.pathname)
  })
  const input = page.getByRole('textbox')
  await input.fill('김하')
  await input.dispatchEvent('compositionstart')
  await page.keyboard.insertText('늘')
  await input.press('Enter')
  await expect(input).toHaveValue(name)
  await input.dispatchEvent('compositionend', { data: '늘' })
  await input.press('Enter')
  await expect(page.getByRole('status')).toContainText('필기체 1 / 3')
  await button(page, '디자인').click()
  await button(page, '다음').click()
  await expect(page.getByRole('status')).toContainText('2 / 3')
  const second = await outlines(page)
  expect(second.length).toBeGreaterThan(0)
  await button(page, 'EN').click()
  for (const width of [320, 360, 959, 960, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(input).toHaveCount(width < 960 ? 0 : 1)
    await expect(page.getByRole('status')).toHaveText('DESIGN 2 / 3')
    await checkLayout(page)
  }
  await expect(input).toHaveValue(name)
  await button(page, 'SAVE').click()
  await expect(page.getByRole('dialog')).toContainText('Refreshing clears')
  const svg = await download(page, 'inky-design-02.svg')
  expect(Array.from(svg.toString().matchAll(/ d="([^"]+)"/g), match => match[1])).toEqual(second)
  expect(leaks).toEqual([])
  expect(await page.evaluate(async () => [
    localStorage.length, sessionStorage.length, document.cookie, (await indexedDB.databases()).length,
    (await caches.keys()).length, location.pathname, JSON.stringify(history.state).includes('김하늘'),
  ])).toEqual([0, 0, '', 0, 0, '/en/', false])
  await page.reload()
  await expect(input).toHaveValue('')
  await expect(button(page, 'SAVE')).toBeDisabled()
})

test('first script and third design reopen offline as paths and transparent ink', async ({ page, browser }) => {
  await visit(page, 1440, 900)
  await page.getByRole('textbox').fill('Luna Kim')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toHaveText('SCRIPT 1 / 3')
  await expect(page.getByRole('region')).toBeFocused()
  const first = await outlines(page)
  await button(page, 'DESIGN').click()
  await button(page, 'PREVIOUS').click()
  await expect(page.getByRole('status')).toHaveText('DESIGN 3 / 3')
  await button(page, 'SCRIPT').click()
  expect(await outlines(page)).toEqual(first)
  await button(page, 'SAVE').press('Enter')
  const svg = await download(page, 'inky-script-01.svg')
  await page.keyboard.press('Escape')
  await expect(button(page, 'SAVE')).toBeFocused()
  await button(page, 'DESIGN').click()
  await expect(page.getByRole('status')).toHaveText('DESIGN 3 / 3')
  await button(page, 'SAVE').click()
  const png = await download(page, 'inky-design-03.png')

  const viewer = await browser.newPage({ offline: true })
  await viewer.goto('data:image/svg+xml;base64,' + svg.toString('base64'))
  expect(await viewer.evaluate(() => Array.from(document.querySelectorAll('svg *'), el =>
    el.localName === 'path' ? el.getAttribute('d') : el.localName))).toEqual(first)
  await viewer.goto('data:image/png;base64,' + png.toString('base64'))
  const info = await viewer.locator('img').evaluate(async (img: HTMLImageElement) => {
    await img.decode()
    const width = img.naturalWidth
    const height = img.naturalHeight
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const pixels = ctx.getImageData(0, 0, width, height).data
    return {
      width, height, cornerAlpha: pixels[3],
      ink: pixels.some((n, i) => i % 4 === 3 && n === 255),
    }
  })
  expect(info.cornerAlpha).toBe(0)
  expect(info.ink).toBe(true)
  expect(Math.max(info.width, info.height)).toBe(2048)
  await viewer.close()
})

test('Back dismisses save, restores the input in the current language, then leaves', async ({ page }) => {
  await page.route('**/before', route => route.fulfill({ contentType: 'text/html', body: '<p>Before</p>' }))
  await page.goto('/before')
  await visit(page, 360, 800, '/ko/')
  const input = page.getByRole('textbox')
  await input.fill('김 Min')
  await button(page, '만들기').click()
  await button(page, 'EN').click()
  await button(page, 'SAVE').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(button(page, 'SAVE')).toBeFocused()
  await page.goBack()
  await expect(page).toHaveURL(/\/en\/$/)
  await expect(input).toHaveValue('김 Min')
  await expect(input).toBeFocused()
  await input.press('Enter')
  await button(page, 'CHANGE NAME').click()
  await expect(input).toBeFocused()
  await page.keyboard.type('A')
  await expect(input).toHaveValue('A')
  await page.goBack()
  await expect(page).toHaveURL(/\/before$/)
})

test('editing on desktop invalidates old work and consumes the result history entry', async ({ page }) => {
  await page.route('**/before', route => route.fulfill({ contentType: 'text/html', body: '<p>Before</p>' }))
  await page.goto('/before')
  await visit(page, 960, 800)
  const input = page.getByRole('textbox')
  await input.fill('A')
  await input.press('Enter')
  await expect(button(page, 'SAVE')).toBeEnabled()
  await input.fill('B')
  await expect(button(page, 'SAVE')).toBeDisabled()
  await page.waitForFunction(() => history.state.step === 'input')
  await page.goBack()
  await expect(page).toHaveURL(/\/before$/)
})

test('invalid names stay editable, valid names fit inside both kinds of artwork', async ({ page }) => {
  await visit(page, 960, 800)
  const input = page.getByRole('textbox')
  for (const name of ['A--B', '가'.repeat(25)]) {
    await input.fill(name)
    await input.press('Enter')
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(input).toHaveValue(name)
    await expect(button(page, 'SAVE')).toBeDisabled()
  }
  for (const name of ['김', 'A', '김 Min', 'O’Neil', '힣A'.repeat(12)]) {
    await input.fill(name)
    await input.press('Enter')
    await expect(button(page, 'SAVE')).toBeEnabled()
    for (const mode of ['SCRIPT', 'DESIGN']) {
      await button(page, mode).click()
      const image = page.getByRole('img', { name: 'YOUR SIGNATURE' })
      await expect(image).toBeVisible()
      expect(await image.evaluate((svg: SVGSVGElement) => {
        const b = svg.getBBox()
        const v = svg.viewBox.baseVal
        return b.width > 0 && b.height > 0 && b.x > v.x && b.y > v.y &&
          b.x + b.width < v.x + v.width && b.y + b.height < v.y + v.height
      })).toBe(true)
    }
  }
})

test('AI unavailable and download denied still allow opening a local image', async ({ page, context }) => {
  await visit(page, 320, 640)
  await page.getByRole('textbox').fill('A')
  await button(page, 'AI').click()
  await expect(page.getByRole('status')).toContainText('unavailable')
  await checkLayout(page)
  await button(page, 'BACK TO SCRIPT').click()
  await button(page, 'CREATE').click()
  await button(page, 'SAVE').click()
  await page.evaluate(() => {
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) throw new DOMException('Blocked', 'NotAllowedError')
      click.call(this)
    }
  })
  await button(page, 'PNG').click()
  await expect(page.getByRole('alert')).toContainText('save', { timeout: 15_000 })
  const opening = context.waitForEvent('page')
  await button(page, 'OPEN IMAGE').click()
  const image = await opening
  await expect(image.locator('img')).toBeVisible()
  await image.close()
})

test('keyboard cycles results with visible focus, sufficient contrast and no motion', async ({ page }) => {
  await visit(page, 390, 844)
  const input = page.getByRole('textbox')
  await input.press('Enter')
  const minimum = await page.evaluate(() => {
    const luminance = (color: string) => {
      const [r, g, b] = color.match(/\d+/g)!.map(value => {
        const n = Number(value) / 255
        return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const paper = luminance(getComputedStyle(document.querySelector('main')!).backgroundColor)
    const labels = document.querySelectorAll('h1, input, button, [role=alert]')
    const colors = Array.from(labels, label => getComputedStyle(label).color)
    colors.push(getComputedStyle(document.querySelector('input')!, '::placeholder').color)
    return Math.min(...colors.map(color => (paper + 0.05) / (luminance(color) + 0.05)))
  })
  expect(minimum).toBeGreaterThanOrEqual(4.5)
  await page.keyboard.type('A')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toHaveText('SCRIPT 1 / 3')
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('status')).toHaveText('SCRIPT 3 / 3')
  await expect(page.locator('.dots i').nth(2)).toHaveClass('selected')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('status')).toHaveText('SCRIPT 1 / 3')
  await expect(page.getByRole('img')).toHaveCSS('animation-name', 'none')
  for (const name of ['PREVIOUS', 'NEXT', 'SAVE']) {
    await page.keyboard.press('Tab')
    await expect(button(page, name)).toBeFocused()
    await expect(button(page, name)).not.toHaveCSS('outline-style', 'none')
  }
  await page.keyboard.press('Enter')
  await expect(button(page, 'PNG')).toBeFocused()
})
