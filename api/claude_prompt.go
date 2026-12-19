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
	return p + "Make it a signature, not neat print: slant it slightly forward, write fast curved strokes, " +
		"carry the pen from one jamo into the next where the direction allows, and simplify corners into loops or turns only when the jamo stays identifiable. " +
		"End with one confident tapered exit taken from the last letter. " +
		styles[style] + " No decorations, underline or extra marks."
}
