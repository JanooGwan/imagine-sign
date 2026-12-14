package main

import (
	"hash/fnv"
	"strings"
	"unicode"
)

var styles = map[string]string{
	"neat": "Elegant and economical. Slant the opening forward, flow through a delicate rising ligature, then let the last stroke curl back a short distance under the final letter. Fine, relaxed, airy penmanship.",
	"bold": "A punchy, angular concert autograph. Give the opening a brisk pointed downstroke. Pack the following strokes close and fast. Extend a cross-stroke of the last letter into one rising diagonal slash that threads back through the lower third of the lettering. Leave the tops readable.",
	"cute": "Bouncy, rounded fan-meet autograph. Play with the heights of the letters. Turn the terminal upstroke into a tiny smiling cat doodle with two ears and dot eyes, drawn directly from the last letter. Keep it smaller than a letter. No other decoration.",
}

func hangul(r rune) bool { return r >= '가' && r <= '힣' }

// Precomposed Hangul has 19 leading consonants × 21 vowels × 28 finals.
func onset(r rune) rune {
	return []rune("ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ")[(r-'가')/(21*28)]
}

// Select two pieces of lettering. Favor a change of alphabet or a new
// word, so a mixed name or family name remains visible in the autograph.
func fragments(name string) (string, string, string) {
	words := strings.FieldsFunc(name, func(r rune) bool { return !unicode.IsLetter(r) })
	letters := []rune(strings.Join(words, ""))
	if len(letters) == 1 {
		return string(letters), "", ""
	}
	end := len(letters) - 1
	if len(words) > 1 {
		end = len([]rune(words[0]))
	}
	for i, r := range letters {
		if hangul(r) != hangul(letters[0]) {
			end = i
			break
		}
	}
	start := string(letters[0])
	if !hangul(letters[0]) && end > 1 && len([]rune(words[0])) > 1 {
		start += string(letters[1])
	}
	last := letters[end]
	// For two syllables, retain just the second onset.
	if len(letters) == 2 && hangul(letters[0]) && hangul(last) {
		last = onset(last)
	}
	// Collapse the remaining letters into a pen movement. Leave out both
	// visible fragments when choosing which letter supplies that movement.
	rest := append(letters[len([]rune(start)):end], letters[end+1:]...)
	join := ""
	if len(rest) > 0 {
		join = joinStroke(rest[len(rest)/2])
	}
	return start, string(last), join
}

// Compress the intervening letters into an identifiable pen movement.
func joinStroke(r rune) string {
	if hangul(r) {
		r = onset(r)
	}
	switch unicode.ToLower(r) {
	case 'ㅇ', 'ㅎ', 'a', 'b', 'c', 'd', 'g', 'o', 'p', 'q':
		return "a small, quick oval"
	case 'ㅅ', 'ㅆ', 'ㅈ', 'ㅉ', 'ㅊ', 'm', 'n', 'r', 'u', 'w':
		return "two short uneven peaks"
	case 'ㄹ', 'ㅌ', 'ㄷ', 'ㄸ', 'e', 'f', 'h', 'j', 'k', 'l', 't', 'y':
		return "a narrow folded stroke"
	default:
		return "a quick angular turn"
	}
}

func autographPrompt(name, style string) string {
	first, last, join := fragments(name)
	flow := "Keep the opening «" + first + "» recognizable. "
	if last == "" {
		flow += "Stylize this single character by extending one of its own strokes. Do not duplicate it. "
	} else {
		flow += "Carry the pen rightward into the closing «" + last + "». Keep its distinctive strokes visible. "
		if join != "" {
			flow += "Compress the middle into " + join + " that connects the two. "
		}
		flow += "Let adjacent letters overlap and share a stroke. Vary their scale and spacing like a practiced signature. "
	}
	h := fnv.New32a()
	h.Write([]byte(strings.ToUpper(name)))
	rhythm := [...]string{"Lift the ending slightly.", "Let the first downstroke dip below the baseline.", "Make the ending compact and quick.", "Give the first stroke a short rising lead-in."}
	return "Draw one original handwritten autograph for a performer, signed quickly by hand in two or three pen movements. " +
		flow + rhythm[h.Sum32()%4] + " " + styles[style] + " " +
		"The connected handwriting itself fills most of the width. Keep flourishes secondary. No enclosing oval, giant loop, abstract logo, printed type, captions, quotes, extra names or imitated signatures. " +
		"Natural fine black ink on a pure white background, realistic ballpoint pressure, tapered ends. Center the entire signature in a landscape frame with 10% clear margins. No texture or shadow."
}
