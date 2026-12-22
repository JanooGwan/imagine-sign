import { expect, test } from 'vitest'
import { romanize } from '@inky/shared/romanize'

// Fictional names only.
test('writes a common surname with its usual spelling, then the given name', () => {
  expect(romanize('김하늘')).toBe('Kim Haneul')
  expect(romanize('이서윤')).toBe('Lee Seoyun')
  expect(romanize('최윤아')).toBe('Choi Yuna')
  expect(romanize('류다온')).toBe('Ryu Daon')
})

test('recognizes a two-syllable surname from three syllables', () => {
  expect(romanize('남궁하윤')).toBe('Namgung Hayun')
  expect(romanize('남궁별')).toBe('Namgung Byeol')
  expect(romanize('선우')).toBe('Seonu')
})

test('does not guess a surname in a short given name', () => {
  expect(romanize('하늘')).toBe('Haneul')
  expect(romanize('별')).toBe('Byeol')
  expect(romanize('한별')).toBe('Hanbyeol')
})

test('keeps separators and Latin parts', () => {
  expect(romanize('김 하늘')).toBe('Kim Haneul')
  expect(romanize('라온 Vale')).toBe('Raon Vale')
  expect(romanize("하늘-O'Neil")).toBe("Haneul-O'Neil")
})

test('romanizes every lead, vowel and final without assimilation', () => {
  expect(romanize('꽃잎')).toBe('Kkotip')
  expect(romanize('왜뜻')).toBe('Waetteut')
  expect(romanize('읽힘')).toBe('Ikhim')
  expect(romanize('쥐희')).toBe('Jwihui')
})
