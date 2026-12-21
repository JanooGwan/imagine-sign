// Revised Romanization, one syllable at a time as for personal names.
// The result only prefills a field the user can edit.
const leads = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h']
const vowels = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i']
const finals = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't']

// Spellings most people with these surnames use, rather than the strict form.
const surnames: Record<string, string> = {
  김: 'Kim', 이: 'Lee', 박: 'Park', 최: 'Choi', 정: 'Jung', 강: 'Kang', 조: 'Cho', 윤: 'Yoon', 장: 'Jang',
  임: 'Lim', 한: 'Han', 오: 'Oh', 서: 'Seo', 신: 'Shin', 권: 'Kwon', 황: 'Hwang', 안: 'Ahn', 송: 'Song',
  류: 'Ryu', 유: 'Yoo', 홍: 'Hong', 전: 'Jeon', 고: 'Ko', 문: 'Moon', 양: 'Yang', 손: 'Son', 배: 'Bae',
  백: 'Baek', 허: 'Heo', 노: 'Noh', 남: 'Nam', 심: 'Shim', 하: 'Ha', 곽: 'Kwak', 성: 'Sung', 차: 'Cha',
  주: 'Joo', 우: 'Woo', 구: 'Koo', 민: 'Min', 진: 'Jin', 나: 'Na', 엄: 'Um', 원: 'Won', 천: 'Chun',
  방: 'Bang', 공: 'Kong', 현: 'Hyun', 함: 'Ham', 변: 'Byun', 염: 'Yeom', 여: 'Yeo', 추: 'Choo', 도: 'Do',
  석: 'Seok', 선: 'Sun', 설: 'Seol', 마: 'Ma', 길: 'Gil', 연: 'Yeon', 표: 'Pyo', 명: 'Myung', 기: 'Ki',
  반: 'Ban', 왕: 'Wang', 금: 'Keum', 옥: 'Ok', 육: 'Yuk', 인: 'In', 맹: 'Maeng', 모: 'Mo', 탁: 'Tak',
  국: 'Kook', 은: 'Eun', 편: 'Pyeon', 용: 'Yong', 예: 'Ye', 경: 'Kyung', 봉: 'Bong', 부: 'Boo',
  황보: 'Hwangbo', 남궁: 'Namgung', 제갈: 'Jegal', 선우: 'Sunwoo', 독고: 'Dokgo', 사공: 'Sagong',
}

const hangul = /^[가-힣]+$/

function syllables(word: string) {
  return [...word].map(c => {
    const i = c.codePointAt(0)! - 0xac00
    return leads[Math.floor(i / 588)] + vowels[Math.floor(i / 28) % 21] + finals[i % 28]
  }).join('')
}

const title = (s: string) => s && s[0].toUpperCase() + s.slice(1)

// Split a surname only from a lone Hangul word of three or more syllables.
// Shorter words are often given names alone, so they stay whole.
function word(part: string, whole: boolean) {
  if (!hangul.test(part)) return part
  const n = [...part].length
  if (whole && n >= 3) {
    for (const size of [2, 1]) {
      const head = [...part].slice(0, size).join('')
      if (surnames[head] && n - size >= 1) return surnames[head] + ' ' + title(syllables([...part].slice(size).join('')))
    }
  }
  return title(syllables(part))
}

export function romanize(name: string) {
  const parts = name.split(/([ '-])/)
  // A lone surname followed by a given name, as in "김 하늘".
  if (parts.length === 3 && parts[1] === ' ' && surnames[parts[0]] && hangul.test(parts[2])) {
    return surnames[parts[0]] + ' ' + title(syllables(parts[2]))
  }
  return parts.map(p => /^[ '-]$/.test(p) ? p : word(p, parts.length === 1)).join('')
}
