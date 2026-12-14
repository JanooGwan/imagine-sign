package main

import (
	"hash/fnv"
	"slices"
	"strings"
	"unicode"
)

// Keep the familiar style IDs. Each is a different construction, including the
// default: the silhouette and stroke path should change, not just pen weight.
var styles = map[string]string{
	"neat": "Airy and restrained. Open a single oversized tilted loop around a tiny compressed core. Slip back through its lower edge into a long hairline flick. Leave a generous pocket of white inside. No decorations.",
	"bold": "Explosive and angular. Launch a towering upstroke, fold into two short, tight changes of direction, then cut across the core with one fast diagonal return slash. Let the crossing form a sharp off-centre star-like point. No separate underline.",
	"cute": "Springy rounded strokes. Turn one loop of the main stroke into a tiny playful doodle such as a two-eared face or a sprouting bud. Share its outline with the initial and flow straight out into a bouncing tail. No detached icon or sticker.",
}

// Unicode precomposed Hangul syllables have 19 leads × 21 vowels × 28 finals.
var leads = []rune("ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ")

func hangul(r rune) bool { return r >= '가' && r <= '힣' }

func initial(r rune) rune {
	if hangul(r) {
		return leads[(r-'가')/(21*28)]
	}
	return unicode.ToUpper(r)
}

// Prefer the other script in a mixed name, then the next word's initial.
// In a single word, weave the final shape back through the opening.
func accents(letters []rune) (rune, rune) {
	first := letters[0]
	other := letters[len(letters)-1]
	joined := false
	for i := 1; i < len(letters); i++ {
		r := letters[i]
		if !unicode.IsLetter(r) {
			continue
		}
		if hangul(r) != hangul(first) {
			other = r
			break
		}
		if !joined && !unicode.IsLetter(letters[i-1]) {
			other = r
			joined = true
		}
	}
	return initial(first), initial(other)
}

// Combine consonant and vowel gestures so two names with the same outer
// initials can still produce different joins.
func hangulMotion(r rune) string {
	var entry string
	switch initial(r) {
	case 'ㅇ', 'ㅎ':
		entry = "turn a tiny oval"
	case 'ㅅ', 'ㅆ', 'ㅈ', 'ㅉ', 'ㅊ':
		entry = "flick a pointed peak"
	case 'ㄹ', 'ㅌ', 'ㄷ', 'ㄸ':
		entry = "double back in a tight fold"
	case 'ㅁ', 'ㅂ', 'ㅃ', 'ㅍ':
		entry = "pinch a squared loop"
	default:
		entry = "bend through a sharp elbow"
	}
	switch (r - '가') / 28 % 21 {
	case 8, 12: // ㅗ ㅛ
		return entry + " and vault upward from a low sweep"
	case 13, 17: // ㅜ ㅠ
		return entry + " and drop a long hook from a high cross stroke"
	case 9, 10, 11, 14, 15, 16, 19: // compound vowels
		return entry + " and curl around a steep rising stroke"
	case 18: // ㅡ
		return entry + " and stretch a flat cross stroke beyond the knot"
	default:
		return entry + " and rebound from a tall slanted stem"
	}
}

func motion(r rune) string {
	if hangul(r) {
		return hangulMotion(r)
	}
	switch unicode.ToLower(r) {
	case 'a', 'b', 'c', 'd', 'g', 'o', 'p', 'q':
		return "squeeze a small oval into a counterclockwise turn"
	case 'm', 'n', 'r', 'u', 'w':
		return "bounce through two uneven miniature arches"
	case 'e', 'f', 'h', 'j', 'k', 'l', 't', 'y':
		return "fold a narrow hairpin back through the main stem"
	default:
		return "snap through a sharp little zigzag"
	}
}

// Use the whole spelling to vary the composition even when initials match.
// Only the art directions leave the service, never the hash.
func composition(name string) string {
	h := fnv.New32a()
	h.Write([]byte(strings.ToUpper(name)))
	seed := h.Sum32()
	balances := [...]string{"Gather the knot low on the left", "Suspend the knot high on the right", "Nest the knot under a wide arch", "Keep a tall narrow knot just right of centre"}
	exits := [...]string{"sweep up into open space", "turn back in a low arc", "let the finish skim the top edge of the knot", "drop the finish below the knot and lift it sharply"}
	return balances[seed%4] + " and " + exits[seed>>2%4] + ". "
}

// The validated name is source material for gestures. Supplying the full
// spelling as a text target leads the image model to typeset it instead.
func autographPrompt(name, style string) string {
	letters := []rune(name)
	first, other := accents(letters)
	core := slices.DeleteFunc(letters, func(r rune) bool { return !unicode.IsLetter(r) })
	anchor := "Stretch the skeleton of " + string(first) + " into the dominant stroke. "
	if first != other {
		anchor += "Hide a much smaller " + string(other) + " inside that stroke, sharing a crossing. "
	} else {
		anchor += "Echo its contour once at a much smaller scale inside the same stroke. "
	}
	return "Design ONE original stage autograph, a distinctive abstract personal mark an artist could sign in two seconds. " +
		"Use these letter shapes only as hidden construction guides. Fuse them into one asymmetrical, interlocking gesture. " +
		anchor + "At the join, " + motion(core[(len(core)-1)/2]) + ". " +
		styles[style] + " " + composition(name) +
		"Prioritize a memorable silhouette over readability. No readable name, row of letters, separate initials, caption, date or extra writing. Never imitate a real autograph. " +
		"Fine black ink on a pure white background, natural pressure changes, tapered ends, subtle human irregularity. Landscape composition, centered with at least 10% clear margin on every side. No paper texture, shadows, borders or mockups."
}
