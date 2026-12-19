package main

import (
	"fmt"
	"strings"
)

var medials = []rune("ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ")
var finals = []rune("ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ")

// Claude places every point itself, so it needs the exact letters, not the
// gesture hints written for image models.
func spelling(name string) string {
	var parts []string
	for _, r := range name {
		if !hangul(r) {
			continue
		}
		i := r - '가'
		jamo := []string{string(initial(r)), string(medials[i/28%21])}
		if i%28 != 0 {
			jamo = append(jamo, string(finals[i%28-1]))
		}
		parts = append(parts, fmt.Sprintf("%c = %s", r, strings.Join(jamo, " + ")))
	}
	return strings.Join(parts, ", ")
}

func claudePrompt(name, style string) string {
	p := fmt.Sprintf("Design a handwritten autograph for the name %q, the way its owner would sign it quickly with a fine pen. It must still read as this exact name. ", name)
	if s := spelling(name); s != "" {
		p += "Hangul letters in writing order: " + s + ". " +
			"Draw every listed jamo with its correct shape and tick direction, and never drop or swap one. " +
			"Inside each syllable block, a tall vowel sits right of the lead, a flat vowel sits below it, and a final sits underneath both. " +
			"Before drawing, give each syllable its own box and check each jamo against the list. "
	}
	return p + "Make it a flowing cursive signature, clearly unlike print. " +
		"Write each syllable block in one or two continuous strokes, and carry the pen into the next syllable where it can. " +
		"Join jamo with thin curved travel lines (w 3 to 5) so they stay lighter than the letters themselves. " +
		"Round every corner that does not identify a jamo, turn short ticks into small loops or flicks, slant everything forward by about 15 degrees and pull the syllables close. " +
		"A joining line must never close a shape or cross a jamo in a way that turns it into another letter. Paired ticks (as in ㅑㅕㅛㅠ) stay two separate downstrokes, and the pen lifts before a final whenever a link would blur the vowel above it. " +
		"End with one long confident tapered exit taken from the last letter. " +
		styles[style] + " No decorations, underline or extra marks."
}
