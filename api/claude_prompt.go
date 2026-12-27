package main

import (
	"fmt"
	"strings"
	"unicode"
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

// Cursive habits that keep each jamo readable. Coordinates need shapes, not adjectives.
const penHabits = "Pen habits for Hangul: " +
	"ㄱ is one stroke, a short top then a long curve falling to the lower left. ㄴ is one soft turn. ㄷ is a short top bar, then one ㄴ turn. " +
	"ㄹ is one continuous zigzag like a soft 3 ending in a flat base, with exactly two turns on the way down. ㅁ is one stroke: down the left side, back up, then around the top, right and bottom, small and soft, never a ruled box. " +
	"ㅅ and ㅈ end in two spread legs, and the pen may bounce from the left leg into the right one. ㅇ is one quick slanted oval that starts and closes at its upper right. ㅎ is a short dash, a bar, then its oval directly underneath. " +
	"ㅣ and the stems of ㅏ and ㅓ are long slanted downstrokes. The tick of ㅏ is a short separate flick to the right. The tick of ㅓ comes first and swings up into its stem. " +
	"ㅗ is a short downstroke landing on its bar. ㅜ is a bar with one drop, ㅠ a bar with two separate drops. ㅡ is one bar. " +
	"Joins inside a syllable: ㅇ or ㅎ closes and swings straight up into the top of a stem on its right. " +
	"The tall stem of ㅣ, ㅏ or ㅓ may curve left at its foot and turn into the final below it without lifting. " +
	"The drops of ㅜ and ㅠ never join a final, because ㄴ would then read as ㄹ. End each drop, lift, and draw the whole final below it as a new stroke. "

// Cursive joins are the letterform in Latin script, unlike in Hangul.
const latinHabits = "Write Latin letters as joined cursive: one large open capital, then small quick letters that flow in as few strokes as possible. Dot i and cross t afterwards. "

// Every style has one long line. Bold grows it out of a letter, the others draw it separately.
var claudeStyles = map[string]string{
	"neat": "Style: soft and graceful, like an actor's signature. Slant about 8 degrees, round the turns and keep the pressure light and even. " +
		"Add one long, thin line under the name, rising gently to the right beyond the letters. Add no hearts, stars or other marks. ",
	"bold": "Style: fast and sharp, like a celebrity signing in two seconds. Give the first letter one very long stem or falling stroke. " +
		"Slant 15 to 20 degrees on a climbing baseline, with clear contrast between thick and thin. " +
		"For the one long line, extend the last low or horizontal stroke into a long tapered sweep to the right, with no separate underline. You may add one small mark near the end, such as a tiny heart, star, sparkle or smile. ",
	"cute": "Style: round and bouncy, like an idol's signature. Keep stems short and upright, make every oval plump, soften all corners, use an even pen and let letters hop slightly up and down. " +
		"Add one long, thin line under the name, rising gently to the right. After the last letter add one small mark, a one-line star, heart or smile, clearly apart from the letters. ",
}

func claudePrompt(name, style string) string {
	p := fmt.Sprintf("Design a handwritten autograph for the name %q, the way its owner signs it quickly with a fine pen. Someone who knows the name must still read it. ", name)
	if s := spelling(name); s != "" {
		p += "Hangul letters in writing order: " + s + ". " +
			"Draw every listed jamo once, with its correct shape and tick direction. " +
			"Inside each syllable, a tall vowel sits right of the lead, a flat vowel sits below it, and a final sits underneath both. " +
			penHabits +
			"Write each syllable in two to four fast pen movements, using these joins wherever its jamo allow, with loose curves instead of print corners. " +
			"Lift the pen between syllables. Where a join would hide a jamo or turn it into another one, lift and restart close by. "
	}
	if strings.ContainsFunc(name, func(r rune) bool { return unicode.IsLetter(r) && !hangul(r) }) {
		p += latinHabits
	}
	return p + claudeStyles[style] +
		"Make the first letter clearly larger and freer, and the rest about two thirds of its size, small and quick. Mostly thin, fast lines with generous white space around the name. " +
		"Keep any mark smaller than a letter. No other lines, marks, logos or writing. Tuck the letters close together so their outlines nearly touch, and never space them evenly like print. " +
		"Reference signatures by one skilled signer in this style follow. Match their hand, proportions, spacing and energy, " +
		"but build new strokes for the requested name and never include a letter it lacks. " +
		strings.Join(penSamples[style], " ") + " "
}
