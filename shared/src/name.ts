const controlOrLineBreak = /[\p{Cc}\u2028\u2029]/u
const namePattern = /^[A-Za-z가-힣]+(?:[ '-][A-Za-z가-힣]+)*$/u

export function normalizeName(raw: string): string | null {
  if (controlOrLineBreak.test(raw)) return null

  const name = raw
    .normalize('NFC')
    .replaceAll('’', "'")
    .replace(/^ +| +$/g, '')
    .replace(/ +/g, ' ')

  return name.length <= 24 && namePattern.test(name) ? name : null
}
