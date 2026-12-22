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

test('layout keeps controls and validation separate across the fold and at simulated 200% reflow', async ({ page }) => {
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

test('a multiline clipboard paste preserves the name and its existing signature', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Native paste needs Chromium clipboard permissions')
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await visit(page, 1440, 900)
  const input = page.getByRole('textbox')
  await input.fill('Luna Kim')
  await input.press('Enter')
  await expect(page.getByRole('status')).toHaveText('SCRIPT 1 / 3')
  const original = await outlines(page)

  await page.evaluate(() => navigator.clipboard.writeText('Min\r\nKim'))
  await input.press('ControlOrMeta+a')
  await input.press('ControlOrMeta+v')
  await expect(input).toHaveValue('Luna Kim')
  await expect(page.getByRole('alert')).toContainText('line breaks')
  await expect(input).toHaveAccessibleDescription(/line breaks/)
  await button(page, 'KO').click()
  await expect(page.getByRole('alert')).toContainText('줄바꿈')

  await button(page, '저장하기').click()
  const svg = await download(page, 'signpen-script-01.svg')
  expect(Array.from(svg.toString().matchAll(/ d="([^"]+)"/g), match => match[1])).toEqual(original)
  await page.keyboard.press('Escape')

  await page.evaluate(() => navigator.clipboard.writeText('Min Kim'))
  await input.press('ControlOrMeta+a')
  await input.press('ControlOrMeta+v')
  await expect(input).toHaveValue('Min Kim')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(button(page, '저장하기')).toBeDisabled()
})

test('Hangul composition, language and spread changes preserve the second design and privacy', async ({ page }) => {
  await visit(page, 390, 844, '/ko/')
  const origin = new URL(page.url()).origin
  const assets = new Set([
    '/src/ink/script.ts', '/src/ink/design.ts', '/fonts/manifest.json',
    '/fonts/gaegu/Gaegu-Regular.ttf', '/fonts/nanumpenscript/NanumPenScript-Regular.ttf',
    '/fonts/allura/Allura-Regular.ttf', '/fonts/nanumbrushscript/NanumBrushScript-Regular.ttf',
    '/fonts/dancingscript/DancingScript[wght].ttf', '/fonts/singleday/SingleDay-Regular.ttf',
    '/fonts/caveat/Caveat[wght].ttf',
  ])
  const leaks: string[] = []
  page.on('framenavigated', frame => {
    if (frame === page.mainFrame() && ![origin + '/ko/', origin + '/en/'].includes(frame.url())) {
      leaks.push('unexpected address')
    }
  })
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.protocol === 'blob:') return
    const asset = assets.has(decodeURIComponent(url.pathname)) && !url.search
    const vite = /^\/node_modules\/\.vite\/deps\/(fontkit|svg-pathdata|chunk-[\w-]+)\.js$/.test(url.pathname)
      && /^\?v=[a-f0-9]+$/.test(url.search)
    if (request.method() !== 'GET' || url.origin !== origin || !(asset || vite)) leaks.push(request.resourceType())
  })
  const input = page.getByRole('textbox')
  await input.fill('김하')
  await input.dispatchEvent('compositionstart')
  await page.keyboard.insertText('늘')
  await input.press('Enter')
  await expect(input).toHaveValue('김하늘')
  await input.dispatchEvent('compositionend', { data: '늘' })
  await input.press('Enter')
  await expect(page.getByRole('status')).toContainText('필기체 1 / 3')
  await button(page, '디자인').click()
  // WebKit desktop does not expose the Touch constructor. Send the touch lists
  // consumed by the carousel while keeping the normal DOM bubbling path.
  await page.getByRole('img').evaluate(image => {
    const start = { clientX: 290, clientY: 400 }
    const end = { clientX: 100, clientY: 410 }
    image.dispatchEvent(Object.assign(new Event('touchstart', { bubbles: true }), { touches: [start] }))
    image.dispatchEvent(Object.assign(new Event('touchend', { bubbles: true }), { changedTouches: [end] }))
  })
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
  await expect(input).toHaveValue('김하늘')
  await button(page, 'SAVE').click()
  await expect(page.getByRole('dialog')).toContainText('Refreshing clears')
  const svg = await download(page, 'signpen-design-02.svg')
  expect(Array.from(svg.toString().matchAll(/ d="([^"]+)"/g), match => match[1])).toEqual(second)
  expect(leaks).toEqual([])
  expect(await page.evaluate(async () => [
    localStorage.length, sessionStorage.length, document.cookie, (await indexedDB.databases()).length,
    (await caches.keys()).length, location.pathname + location.search + location.hash, JSON.stringify(history.state).includes('김하늘'),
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
  await checkContrast(page)
  const first = await outlines(page)
  await button(page, 'DESIGN').click()
  const preview = () => page.getByRole('img').evaluate(svg => new XMLSerializer().serializeToString(svg))
  const otherDesign = await preview()
  await button(page, 'PREVIOUS').click()
  await expect(page.getByRole('status')).toHaveText('DESIGN 3 / 3')
  await button(page, 'SCRIPT').click()
  expect(await outlines(page)).toEqual(first)
  await button(page, 'SAVE').press('Enter')
  const svg = await download(page, 'signpen-script-01.svg')
  await page.keyboard.press('Escape')
  await expect(button(page, 'SAVE')).toBeFocused()
  await button(page, 'DESIGN').click()
  await expect(page.getByRole('status')).toHaveText('DESIGN 3 / 3')
  const selectedDesign = await preview()
  await checkContrast(page)
  await button(page, 'SAVE').click()
  await checkContrast(page)
  const png = await download(page, 'signpen-design-03.png')

  const viewer = await browser.newPage({ offline: true })
  await viewer.goto('data:image/svg+xml;base64,' + svg.toString('base64'))
  expect(await viewer.evaluate(() => Array.from(document.querySelectorAll('svg *'), el =>
    el.localName === 'path' ? el.getAttribute('d') : el.localName))).toEqual(first)
  await viewer.goto('data:image/png;base64,' + png.toString('base64'))
  const info = await viewer.locator('img').evaluate(async (img: HTMLImageElement, previews: string[]) => {
    await img.decode()
    const width = img.naturalWidth
    const height = img.naturalHeight
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const pixels = ctx.getImageData(0, 0, width, height).data
    // Use the browser's SVG decoder, independently of the exporter's Path2D.
    // Normalize absolute alpha error by ink area, not the mostly empty canvas.
    const errors = []
    for (const svg of previews) {
      const reference = new Image()
      const sized = svg.replace('<svg ', '<svg width="' + width + '" height="' + height + '" ')
      reference.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sized)
      await reference.decode()
      ctx.clearRect(0, 0, width, height)
      ctx.drawImage(reference, 0, 0)
      const expected = ctx.getImageData(0, 0, width, height).data
      let difference = 0
      let coverage = 0
      for (let i = 3; i < pixels.length; i += 4) {
        difference += Math.abs(pixels[i] - expected[i])
        coverage += expected[i]
      }
      errors.push(difference / coverage)
    }
    return {
      errors, width, height, cornerAlpha: pixels[3],
      ink: pixels.some((n, i) => i % 4 === 3 && n === 255),
    }
  }, [selectedDesign, otherDesign])
  // Allow antialiasing variation and require the first design to fail the same comparison.
  expect(info.errors[0]).toBeLessThan(0.01)
  expect(info.errors[1]).toBeGreaterThan(0.5)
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

async function checkContrast(page: Page) {
  const minimum = await page.evaluate(() => {
    const luminance = (color: string) => {
      const [r, g, b] = color.match(/\d+/g)!.map(value => {
        const n = Number(value) / 255
        return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const dialog = document.querySelector('dialog[open]')
    const root = dialog ?? document.querySelector('main')!
    const background = getComputedStyle(root).backgroundColor
    const paper = luminance(background === 'rgba(0, 0, 0, 0)' ?
      getComputedStyle(document.querySelector('.paper')!).fill : background)
    const labels = root.querySelectorAll('h1, h2, input, button, p, .brand')
    const colors = Array.from(labels).filter(label => label.getClientRects().length)
      .map(label => getComputedStyle(label).color)
    const field = root.querySelector('input')
    if (field?.getClientRects().length) colors.push(getComputedStyle(field, '::placeholder').color)
    return Math.min(...colors.map(color => (paper + 0.05) / (luminance(color) + 0.05)))
  })
  expect(minimum).toBeGreaterThanOrEqual(4.5)
}

test('keyboard cycles results with visible focus, sufficient contrast and no motion', async ({ page }) => {
  await visit(page, 390, 844)
  const input = page.getByRole('textbox')
  await input.press('Enter')
  await checkContrast(page)
  await page.keyboard.type('A')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toHaveText('SCRIPT 1 / 3')
  await checkContrast(page)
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
  await checkContrast(page)
})

for (const width of [390, 1440]) {
  test('AI requires explicit consent, preserves the result and saves only a PNG at ' + width, async ({ page }) => {
    const sent: string[] = []
    const requests: string[] = []
    const image = await readFile('tests/fixtures/chromium-linux-entry-390.png')
    await page.route('**/api/**', async route => {
      const request = route.request()
      requests.push(request.url())
      if (request.method() === 'GET') {
        await route.fulfill({ json: { day: '2026-12-14', remaining: 2, resetAt: '2026-12-14T15:00:00Z', provider: 'openai' } })
      } else {
        sent.push(request.postData()!)
        await route.fulfill({ contentType: 'image/png', body: image, headers: { 'X-SignPen-Remaining': '1' } })
      }
    })
    await visit(page, width, 844, '/ko/')
    await page.getByRole('textbox').fill('라온')
    await button(page, 'AI').click()
    await button(page, '스타일 선택').click({ timeout: 4000 })
    await expect(page.getByRole('dialog')).toContainText('OpenAI')
    await expect(page.getByRole('dialog')).toContainText('초성이나 이니셜')
    const hint = page.getByRole('dialog').locator('.style-hint')
    await expect(hint).toHaveText('낮고 가볍게 이어 써요.')
    await button(page, '화려하게').click()
    await expect(hint).toHaveText('아래로 흐르는 획을 길게 빼요.')
    await button(page, '귀엽게').click()
    await expect(hint).toHaveText('둥근 획이 통통 튀듯 이어져요.')
    expect(sent).toEqual([])
    expect(requests.every(url => url.endsWith('/api/quota'))).toBe(true)
    await button(page, 'AI로 만들기').click()
    await expect(page.locator('.ai-image')).toBeVisible()
    await expect(page.getByRole('status')).toContainText('귀엽게 · 둥근 획이 통통 튀듯 이어져요.')
    expect(sent).toHaveLength(1)
    expect(JSON.parse(sent[0])).toMatchObject({ name: '라온', style: 'cute', provider: 'openai' })
    await button(page, '필기체').click()
    await expect(page.getByRole('status')).toContainText('1 / 3')
    await button(page, 'AI').click()
    await expect(page.locator('.ai-image')).toBeVisible()
    await button(page, '저장하기').click()
    await expect(button(page, 'SVG')).toHaveCount(0)
    expect(await download(page, 'signpen-ai.png')).toEqual(image)
    expect(sent).toHaveLength(1)
    await button(page, '닫기').click()
    if (width < 960) await button(page, '이름 바꾸기').click()
    await page.getByRole('textbox').fill('Luna')
    await expect(page.locator('.ai-image')).toHaveCount(0)
    expect(JSON.stringify(await page.evaluate(() => [localStorage, sessionStorage, history.state]))).not.toContain('라온')
  })
}

test('exhausted AI quota blocks another attempt and leaves local generation available', async ({ page }) => {
  let posts = 0
  await page.route('**/api/**', async route => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: { day: '2026-12-14', remaining: posts ? 0 : 1,
        resetAt: new Date(Date.now() + 60000).toISOString(), provider: 'openai' } })
    } else {
      posts++
      await route.fulfill({ status: 429, json: { code: 'LIMIT' } })
    }
  })
  await visit(page, 1440, 900, '/ko/')
  await page.getByRole('textbox').fill('라온')
  await button(page, 'AI').click()
  await button(page, '스타일 선택').click()
  await button(page, 'AI로 만들기').click()
  await expect(page.getByText('오늘 남은 횟수 0')).toBeVisible()
  await button(page, '스타일 선택').click()
  await expect(button(page, 'AI로 만들기')).toBeDisabled()
  await button(page, '닫기').click()
  await button(page, '디자인').click()
  await expect(page.getByRole('status')).toContainText('1 / 3')
  expect(posts).toBe(1)
})

test('AI consent names the active provider and asks again after it changes', async ({ page }) => {
  let provider = 'gemini'
  const sent: string[] = []
  await page.route('**/api/**', async route => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: { day: '2026-12-14', remaining: 2, provider,
        resetAt: new Date(Date.now() + 60000).toISOString() } })
    } else {
      sent.push(route.request().postDataJSON().provider)
      provider = 'claude'
      await route.fulfill({ status: 409, json: { code: 'PROVIDER_CHANGED' } })
    }
  })
  await visit(page, 1440, 900, '/ko/')
  await page.getByRole('textbox').fill('라온')
  await button(page, 'AI').click()
  await button(page, '스타일 선택').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Google Gemini로 보내요')
  await expect(dialog).not.toContainText('OpenAI')
  await dialog.locator('summary').click()
  await expect(dialog).toContainText('55일')
  await button(page, 'AI로 만들기').click()
  await expect(page.getByText('AI 서비스가 바뀌었어요.')).toBeVisible()
  await button(page, '스타일 선택').click()
  await expect(dialog).toContainText('입력한 이름과 스타일을 Anthropic Claude로 보내요')
  expect(sent).toEqual(['gemini'])
})

test('AI keeps a valid browser ID and replaces one the server would reject', async ({ page }) => {
  const seen: string[] = []
  await page.route('**/api/quota', async route => {
    seen.push(route.request().headers()['x-signpen-client'])
    await route.fulfill({ json: { day: '2026-12-14', remaining: 2, provider: 'openai',
      resetAt: new Date(Date.now() + 60000).toISOString() } })
  })
  const valid = '12345678-1234-4234-8234-123456789abc'
  for (const saved of [valid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa']) {
    await visit(page, 1440, 900, '/ko/')
    await page.evaluate(id => localStorage.setItem('signpen-client', id), saved)
    await page.getByRole('textbox').fill('라온')
    await button(page, 'AI').click()
    await expect(page.getByText('오늘 남은 횟수 2')).toBeVisible()
  }
  expect(seen[0]).toBe(valid)
  // Same rule as api/main.go.
  expect(seen[1]).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
  expect(await page.evaluate(() => localStorage.getItem('signpen-client'))).toBe(seen[1])
})

for (const width of [390, 1440]) {
  test('AI can send an editable English spelling of a Korean name at ' + width, async ({ page }) => {
    const sent: { name: string }[] = []
    const image = await readFile('tests/fixtures/chromium-linux-entry-390.png')
    await page.route('**/api/**', async route => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ json: { day: '2026-12-14', remaining: 2, resetAt: '2026-12-14T15:00:00Z', provider: 'openai' } })
      } else {
        sent.push(route.request().postDataJSON())
        await route.fulfill({ contentType: 'image/png', body: image })
      }
    })
    await visit(page, width, 844, '/ko/')
    await page.getByRole('textbox').fill('김하늘')
    await button(page, 'AI').click()
    await button(page, '스타일 선택').click({ timeout: 4000 })
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('checkbox', { name: '영문으로 쓰기' }).check()
    const spelling = dialog.getByRole('textbox', { name: '영문 철자' })
    await expect(spelling).toHaveValue('Kim Haneul')
    await spelling.fill('Kim 하늘')
    await expect(dialog).toContainText('영문으로 1~24자를 입력해 주세요.')
    await expect(button(page, 'AI로 만들기')).toBeDisabled()
    await spelling.fill('  Gim   Haneul ')
    await expect(button(page, 'AI로 만들기')).toBeEnabled()
    const box = await spelling.boundingBox()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(width)
    await button(page, 'AI로 만들기').click()
    await expect(page.locator('.ai-image')).toBeVisible()
    expect(sent.map(s => s.name)).toEqual(['Gim Haneul'])
  })
}

test('AI offers no English spelling for a name already in English letters', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ json: { day: '2026-12-14', remaining: 2,
    resetAt: '2026-12-14T15:00:00Z', provider: 'openai' } }))
  await visit(page, 1440, 900, '/ko/')
  await page.getByRole('textbox').fill('Luna Vale')
  await button(page, 'AI').click()
  await button(page, '스타일 선택').click()
  await expect(page.getByRole('dialog').getByRole('checkbox')).toHaveCount(0)
})
