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

// Cursive habits that keep each jamo readable. Coordinates need shapes, not adjectives.
const penHabits = "Pen habits for Hangul: " +
	"ㄱ is one stroke, a short top then a long curve falling to the lower left. ㄴ is one soft turn. ㄷ is a short top bar, then one ㄴ turn. " +
	"ㄹ is one continuous zigzag like a soft 3 ending in a flat base. ㅁ is a short left side, then one rounded stroke around the top, right and bottom, small and soft, never a ruled box. " +
	"ㅅ and ㅈ end in two spread legs. ㅇ is one quick slanted oval, closed at the top. ㅎ is a short dash, a bar, then its oval directly underneath. " +
	"ㅣ and the stems of ㅏ and ㅓ are long slanted downstrokes, with the tick a short separate flick from the middle of the stem. " +
	"ㅗ is a short downstroke landing on its bar. ㅜ is a bar with one drop, ㅠ a bar with two separate drops. ㅡ is one bar. "

// Only Claude gets an underline or a symbol. The image models keep the plain styles.
var claudeStyles = map[string]string{
	"neat": "Style: soft and graceful, like an actor's signature. Slant about 8 degrees, round the turns, keep the pressure light and even, and let the letters sit calmly with similar heights. " +
		"Finish by easing the last stroke into a short soft curve. No underline, symbols or extra marks.",
	"bold": "Style: fast and sharp, like a celebrity signing in two seconds. Make the first letter the largest, with one very long stem or falling stroke, and the rest about two thirds of its size. " +
		"Slant 15 to 20 degrees on a climbing baseline, with strong contrast between thick and thin. " +
		"Finish with one long tapered sweep, then exactly one quick rising underline that stays clear below the letters. No symbols or other marks.",
	"cute": "Style: round and bouncy, like an idol's signature. Keep stems short and upright, make every oval plump, soften all corners, use an even thick pen and let letters hop slightly up and down. " +
		"After the last letter add exactly one small symbol, a one-line star or a heart, clearly apart from the letters. No underline or other marks.",
}

func claudePrompt(name, style string) string {
	p := fmt.Sprintf("Design a handwritten autograph for the name %q, the way its owner signs it quickly with a fine pen. Someone who knows the name must still read it. ", name)
	if s := spelling(name); s != "" {
		p += "Hangul letters in writing order: " + s + ". " +
			"Draw every listed jamo once, with its correct shape and tick direction. " +
			"Inside each syllable, a tall vowel sits right of the lead, a flat vowel sits below it, and a final sits underneath both. " +
			penHabits
	}
	return p + claudeStyles[style] + " Tuck the letters close together so their outlines nearly touch, and never space them evenly like print. " +
		"Let two strokes run together only inside one letter group, where the first ends near the start of the next and already heads that way. " +
		"Otherwise lift the pen and restart close by. Never draw a line whose only job is to connect. " +
		"Reference signatures by one skilled signer in this style follow. Match their hand, proportions, spacing and energy, " +
		"but build new strokes for the requested name and never include a letter it lacks. " +
		strings.Join(penSamples[style], " ") + " "
}
