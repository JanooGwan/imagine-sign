import { expect, test } from 'vitest'
import { normalizeName } from '@inky/shared/name'

test('normalizes consecutive ASCII spaces and a curly apostrophe', () => {
  expect(normalizeName(' 김   O’Neil ')).toBe("김 O'Neil")
})

test('normalizes a long run of internal ASCII spaces promptly', () => {
  const raw = `   Kim${' '.repeat(100_000)}Luna   `
  const start = performance.now()

  expect(normalizeName(raw)).toBe('Kim Luna')
  // Leave ample headroom for CI while catching a quadratic scan.
  expect(performance.now() - start).toBeLessThan(1_000)
})

test('composes a decomposed Hangul syllable', () => {
  expect(normalizeName('김')).toBe('김')
})

test('accepts the first and last Hangul syllables and a single Latin letter', () => {
  expect(normalizeName('가-힣')).toBe('가-힣')
  expect(normalizeName('z')).toBe('z')
})

test('accepts 24 characters after normalization', () => {
  expect(normalizeName('A'.repeat(24))).toHaveLength(24)
  expect(normalizeName(`   ${'김'.repeat(22)}  A   `)).toBe(`${'김'.repeat(22)} A`)
})

test.each([
  '', ' ', 'ㄱ', 'ᄀ', 'A--B', "A-'B", 'A -B', '-A', "A'", 'A1',
  'A\nB', '\rA', 'A\t', 'A\u0000B', 'A\u2028B', 'A\u00a0B', '🙂', 'Ａ',
  'Á', '김'.repeat(25), `${'김'.repeat(23)} A`,
])('rejects invalid input %j', input => {
  expect(normalizeName(input)).toBeNull()
})
