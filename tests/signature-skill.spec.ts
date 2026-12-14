import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const proof = new URL('../.agents/skills/signpen-signature-design/proof.html', import.meta.url)

test('싸인 스킬은 오프라인에서 축소, 필순 확인, 필압이 담긴 SVG 저장을 지원한다', async ({ page }) => {
  const external: string[] = []
  page.on('request', request => {
    if (!request.url().startsWith('file:')) external.push(request.url())
  })
  await page.goto(proof.href)
  const cards = page.locator('article')
  await expect(cards).toHaveCount(3)
  await page.getByRole('checkbox').check()
  const first = cards.first()
  await expect(first.locator('svg')).toHaveCSS('width', '160px')
  await first.getByRole('button').click()
  await expect(first.getByRole('button')).toHaveText('멈추기')
  const save = page.waitForEvent('download')
  await first.getByRole('link').click()
  const svg = await readFile(await (await save).path(), 'utf8')
  expect(svg).toMatch(/<path[^>]+Z"/)
  expect(svg).not.toContain('<script')
  await page.setViewportSize({ width: 360, height: 720 })
  await page.locator('summary').click()
  const input = page.getByRole('textbox')
  const compare = page.getByRole('button', { name: '비교하기' })
  for (const d of ['M0 0 L0 0', 'M0 0 L1 2 M5 3', 'M0 0 L1 2 <script>', 'M0 0 Q1 2']) {
    await input.fill(JSON.stringify([[d]]))
    await compare.click()
    await expect(page.getByRole('alert')).not.toBeEmpty()
    await expect(cards).toHaveCount(3)
  }
  await input.fill('[["M0 0 L5 5 Q10 20 30 10"]]')
  await compare.click()
  await expect(cards).toHaveCount(1)
  await page.getByRole('button', { name: '예제 복원' }).click()
  await expect(cards).toHaveCount(3)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  expect(external).toEqual([])
})
