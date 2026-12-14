package main

import "unicode"

// Each style changes the motion of a letter, never adds a symbol.
var styles = map[string]string{
	"neat": "Quiet and spare. Glide along a low baseline with a slight forward lean. Leave air between turns. Finish with a short rising taper.",
	"bold": "Dramatic contrast. Lean one diagonal forward within the height of the letter body. Use one low return. Keep the rest compact and crisp.",
	"cute": "Soft and bouncy. Alternate a plump low turn with a smaller raised one. Keep corners softly squared where needed. Let the last stroke skip up briefly. Get all the playfulness from rhythm alone.",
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

var entries = [...]string{
	"one unbranched top-right corner, open underneath", "twin top elbows", "open lower elbow", "square turn", "double square turn",
	"stepped fold", "a compact slanted square with closed corners and a clear white center", "barred cup", "paired cups", "peak", "twin peaks",
	"small oval", "capped peak", "paired capped peaks", "ticked peak", "barred elbow", "barred fold",
	"two posts between bars", "capped small oval",
}

// In vowel order from ㅏ to ㅣ. Place horizontal vowels below the lead.
var vowels = [...]string{
	"with right tick on a stem", "with right link between stems", "with two right ticks", "with two right links",
	"with left tick on a stem", "with left tick and twin stems", "with two left ticks", "with two left ticks and twin stems",
	"above an upturn from a low bar", "above a low upturn into a right-ticked stem", "with low upturn into a right link between stems",
	"with low upturn beside a stem", "above two upturns from a low bar",
	"above a flat crossbar with a single drop underneath", "with drop from a bar into a left-ticked stem",
	"with drop from a bar into a left link between stems", "with drop from a bar beside a stem",
	"above two drops from a bar", "above a flat glide", "with flat glide into a stem", "with one short plain upright level with the lead, just to its right, softly rounded at the top",
}

func foot(final rune) string {
	switch final {
	case 0:
		return ""
	case 4, 5, 6: // ㄴ ㄵ ㄶ
		return ", below this a separate lower elbow turning right"
	case 8, 9, 10, 11, 12, 13, 14, 15: // ㄹ and its clusters
		return ", folded foot"
	case 16, 17, 18, 26: // ㅁ ㅂ ㅄ ㅍ
		return ", squared foot"
	case 21, 27: // ㅇ ㅎ
		return ", round foot"
	case 19, 20, 22, 23: // ㅅ ㅆ ㅈ ㅊ
		return ", pointed foot"
	default:
		return ", hooked foot"
	}
}

func openCorner(r rune) bool {
	// The same open right angle is easy to lose above these compound vowels.
	if !hangul(r) || initial(r) != 'ㄱ' {
		return false
	}
	switch (r - '가') / 28 % 21 {
	case 9, 10, 11, 14, 15, 16:
		return true
	}
	return false
}

func motion(r rune) string {
	if hangul(r) {
		index := r - '가'
		lead, vowel := index/(21*28), index/28%21
		shape := entries[lead] + " " + vowels[vowel]
		if vowel == 9 && leads[lead] == 'ㄱ' {
			// Keep the ㅗ part of ㅘ distinct from the open corner above it.
			shape += " (below the corner, a low horizontal with one short tick pointing up. Place a short vertical with a right-facing tick beside it)"
		}
		return shape + foot(index%28)
	}
	switch unicode.ToLower(r) {
	case 'b', 'd', 'h', 'k', 'l':
		return "tall stem turning back"
	case 'g', 'j', 'p', 'q', 'y':
		return "deep dipping return"
	case 'f', 't':
		return "lightly crossed stem"
	case 'a', 'o':
		return "small closed bowl"
	case 'c', 'e':
		return "open curl"
	case 'm', 'w':
		return "double arch"
	case 'n', 'r', 'u':
		return "short arch"
	case 'i':
		return "quick upright"
	case 's':
		return "reverse curve"
	default:
		return "angled turn"
	}
}

// Keep positions in writing order. Prefer a change of script, then a word
// boundary, then the last letter for the second explicit initial.
func landmarks(name string) ([]rune, int) {
	var letters []rune
	accent, nextWord := -1, -1
	for _, r := range name {
		if !unicode.IsLetter(r) {
			if nextWord == -1 {
				nextWord = len(letters)
			}
			continue
		}
		if len(letters) > 0 && accent == -1 && hangul(r) != hangul(letters[0]) {
			accent = len(letters)
		}
		letters = append(letters, r)
	}
	if accent == -1 {
		accent = nextWord
	}
	if accent == -1 {
		accent = len(letters) - 1
	}
	return letters, accent
}

// When there is no word or script boundary, keep the center by default.
// Prefer a distinctive interior syllable over reducing it to a rise or dip.
func middle(letters []rune) int {
	best := (len(letters) - 1) / 2
	weight := func(r rune) int {
		if !hangul(r) {
			return 0
		}
		score := 0
		switch (r - '가') / 28 % 21 {
		case 9, 10, 11, 14, 15, 16, 19: // vowels spanning two axes
			score++
		}
		if (r-'가')%28 != 0 {
			score++
		}
		return score
	}
	for i := 1; i < len(letters)-1; i++ {
		if weight(letters[i]) > weight(letters[best]) {
			best = i
		}
	}
	return best
}

// Prefer the base of a final consonant, then a horizontal vowel.
func sweepPoint(r rune) (int, string) {
	if hangul(r) {
		switch (r - '가') % 28 {
		case 4: // ㄴ
			return 3, "the lower elbow"
		case 8: // ㄹ
			return 2, "the bottom edge of the folded foot"
		case 0:
			switch (r - '가') / 28 % 21 {
			case 8, 12, 13, 17, 18: // ㅗ ㅛ ㅜ ㅠ ㅡ
				return 1, "the horizontal bar"
			}
		}
	}
	return 0, ""
}

// Only extend a stroke already in the plan. Break ties in favor of the join.
func sweep(letters []rune, join int) string {
	target := "an existing low stroke"
	best := 0
	consider := func(i int, position string) {
		if rank, part := sweepPoint(letters[i]); rank > best {
			best = rank
			target = part + " at the " + position
		}
	}
	if len(letters) > 2 {
		consider(join, "join")
	}
	if len(letters) > 1 {
		consider(len(letters)-1, "exit")
	}
	consider(0, "entry")
	return "For a long, shallow sweep to the right, extend " + target + ". No separate underline. "
}

// Pass at most three local gestures. Compress remaining letters into a single
// rhythmic accent so long names don't become a row of tiny characters.
func strokePlan(name, style string) string {
	letters, accent := landmarks(name)
	last := len(letters) - 1
	join := accent
	if join == last {
		join = middle(letters)
	}
	// Keep at most two literal initials. Move the second to an ambiguous
	// interior corner only in a single unbroken Korean word.
	koreanTrio := last > 1 && hangul(letters[0]) && hangul(letters[join]) && hangul(letters[last])
	if koreanTrio && accent == last && openCorner(letters[join]) && len(letters) == len([]rune(name)) {
		accent = join
	}
	cue := func(i int) string {
		r := letters[i]
		if i != 0 && i != accent {
			return motion(r)
		}
		hint := "from " + string(initial(r))
		if hangul(r) {
			hint += " (" + motion(r) + ")"
		}
		return hint
	}
	plan := "Entry " + cue(0) + ". "
	if last > 1 {
		if koreanTrio {
			plan = "Korean autograph. Shape the middle first. Join " + cue(join) +
				". Keep its silhouette clear in the middle third, with a sliver of air on either side. " +
				"On the left: " + plan + "On the right: "
		} else {
			plan += "Join " + cue(join) + ". "
		}
	}
	if last > 0 {
		plan += "Exit " + cue(last) + ". "
	}
	if last > 2 {
		plan += connector(letters, join)
	}
	plan += styles[style] + " "
	if style == "bold" {
		plan += sweep(letters, join)
	}
	return plan
}

// Reduce supporting letters to the rise and fall of the connecting line.
func connector(letters []rune, join int) string {
	var high, low bool
	for i := 1; i < len(letters)-1; i++ {
		if i == join {
			continue
		}
		r := letters[i]
		if hangul(r) {
			vowel := (r - '가') / 28 % 21
			high = high || vowel <= 12
			low = low || (r-'가')%28 != 0 || (vowel >= 13 && vowel <= 17)
			continue
		}
		switch unicode.ToLower(r) {
		case 'b', 'd', 'f', 'h', 'k', 'l', 't':
			high = true
		case 'g', 'j', 'p', 'q', 'y':
			low = true
		}
	}
	switch {
	case high && low:
		return "Let the connector rise and dip. "
	case high:
		return "Give the connector a gentle rise. "
	case low:
		return "Dip the connector below the body. "
	default:
		return "Keep the connector low and shallow. "
	}
}

func autographPrompt(name, style string) string {
	link := "Lean, abbreviate and share strokes across the name, varying height and spacing. Allow natural pen lifts between turns. "
	if len([]rune(name)) == 1 {
		link = "Use just this one letter. Preserve its interior space and invent no neighboring initials. "
	}
	return "Draw ONE original handwritten stage autograph, like a quick personal signing with a fine black ink pen. " +
		"Someone who knows the name should recognize traces of it. " + link +
		"Use these as local pen movements, never as print. " +
		strokePlan(name, style) +
		"Keep the letter body dominant. Each oval stays within its own letter, never enclosing another stroke group. No enclosing swoosh, tangled scribble, hearts, stars, faces, icons or extra writing. " +
		"Natural pen pressure, thin upstrokes, subtly heavier downstrokes and tapered tips. Center on a pure white background, landscape, at least 10% clear margin on every side. No texture or shadow."
}
