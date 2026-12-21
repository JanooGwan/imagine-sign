package main

import (
	"strings"
	"unicode"
)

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
	"stepped fold", "a compact slanted square with closed corners, clear center and no extra top stroke", "barred cup", "paired cups", "peak", "twin peaks",
	"small oval", "a low cap over short legs", "paired capped peaks", "a short accent above a capped peak", "barred elbow", "barred fold",
	"two posts between bars", "a short dash over a bar and one oval below it",
}

// In vowel order from ㅏ to ㅣ. Place horizontal vowels below the lead.
var vowels = [...]string{
	"with one short right tick on a stem", "with right link between stems", "with two right ticks", "with two right links",
	"with one short left tick on a stem", "with left tick and twin stems", "with two left ticks", "with two left ticks and twin stems",
	"above one upturn from a low bar",
	"above a low upturn into a right-ticked stem (one short tick pointing up from the bar, one separate right-facing tick on the adjacent stem)",
	"with one upturn and a right link between stems",
	"with one low upturn beside a plain stem", "above two upturns from a low bar",
	"above a flat crossbar with a single drop underneath", "with one drop below a bar and a short left tick on the adjacent stem",
	"with one drop and a left link between stems", "with one drop from a bar beside a plain stem",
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
			shape += ", keeping the bar below the corner"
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
func landmarks(name string) ([]rune, int, map[int]bool) {
	wordStarts := make(map[int]bool)
	var letters []rune
	accent, nextWord := -1, -1
	for _, r := range name {
		if !unicode.IsLetter(r) {
			wordStarts[len(letters)] = true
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
	return letters, accent, wordStarts
}

// A compound vowel occupies both axes. A final needs its own lower tier.
func density(r rune) int {
	if !hangul(r) {
		return 0
	}
	score := 0
	switch (r - '가') / 28 % 21 {
	case 9, 10, 11, 14, 15, 16, 19:
		score++
	}
	if (r-'가')%28 != 0 {
		score++
	}
	return score
}

// When there is no word or script boundary, keep the center by default.
// Prefer a distinctive interior syllable over reducing it to a rise or dip.
func middle(letters []rune) int {
	best := (len(letters) - 1) / 2
	for i := 1; i < len(letters)-1; i++ {
		if density(letters[i]) > density(letters[best]) {
			best = i
		}
	}
	return best
}

// Never turn a distinguishing tick or a final into a bridge. Keep a
// clear approach to a syllable that already needs both axes and a foot.
func liftBetween(left, right rune) bool {
	if !hangul(left) || !hangul(right) {
		return hangul(left) != hangul(right)
	}
	if (left-'가')%28 != 0 || density(right) == 2 {
		return true
	}
	switch (left - '가') / 28 % 21 {
	case 0, 2, 9: // ㅏ ㅑ ㅘ
		return true
	}
	return false
}

// Describe proportions without inferring a surname or dropping the entry.
func composition(letters []rune, join int, separated bool) string {
	last := len(letters) - 1
	if last == 0 {
		return "Use just this one letter. Preserve its interior space and invent no neighboring initials. "
	}
	for _, r := range letters {
		if hangul(r) != hangul(letters[0]) {
			return "Keep each script distinct within one balanced silhouette. "
		}
	}
	if !hangul(letters[0]) {
		if last == 1 && unicode.IsUpper(letters[0]) && unicode.IsUpper(letters[1]) {
			return "Balance two initials as one quick monogram. Keep both recognizable. "
		}
		return "Give the opening capital room to turn, then settle into compact cursive with a light release. "
	}

	plan := "Korean autograph. Keep each vowel close to its own lead and each tick clear of the next stroke. "
	if separated {
		return plan + "Respect the word breaks. "
	}
	if last > 1 {
		plan += "Use a light entry and focus on the middle and exit as a pair. "
	}
	// Only favor a uniquely dense gesture. Ties leave the balance to the artist.
	first, end := density(letters[0]), density(letters[last])
	center := -1
	if last > 1 {
		center = density(letters[join])
	}
	switch {
	case first > max(center, end):
		plan += "Leave more room at the entry. "
	case center > max(first, end):
		plan += "Leave more room at the middle. "
	case end > max(first, center):
		plan += "Leave more room at the exit. "
	}
	return plan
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
		consider(join, "middle")
	}
	if len(letters) > 1 {
		consider(len(letters)-1, "exit")
	}
	// A low exit bar can finish the pair without dragging an earlier
	// final underneath it.
	if len(letters) != 2 || best == 0 {
		consider(0, "entry")
	}
	return "For the one long line, extend " + target + " into a long, shallow sweep to the right. "
}

// Pass at most three local gestures. Compress remaining letters into a single
// rhythmic accent so long names don't become a row of tiny characters.
func strokePlan(name, style string) string {
	letters, accent, wordStarts := landmarks(name)
	separated := len(wordStarts) > 0
	last := len(letters) - 1
	join := accent
	if join == last {
		join = middle(letters)
	}
	// Keep at most two literal initials. Move the second to an ambiguous
	// interior corner only in a single unbroken Korean word.
	koreanTrio := last > 1 && hangul(letters[0]) && hangul(letters[join]) && hangul(letters[last])
	if koreanTrio && accent == last && openCorner(letters[join]) && !separated {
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
	plan := composition(letters, join, separated) + "Entry " + cue(0) + ". "
	previous := 0
	add := func(i int, position string) {
		// Do not join across an omitted boundary. An uninterrupted Latin
		// run can still flow through the compressed letters.
		for k := previous + 1; k <= i; k++ {
			if wordStarts[k] || liftBetween(letters[k-1], letters[k]) {
				plan += "Lift before the " + strings.ToLower(position) + ". "
				break
			}
		}
		plan += position + " " + cue(i) + ". "
		previous = i
	}
	if last > 1 {
		add(join, "Middle")
	}
	if last > 0 {
		add(last, "Exit")
	}
	if last > 2 {
		plan += connector(letters, join)
	}
	plan += styles[style] + " "
	if style == "bold" {
		plan += sweep(letters, join)
	} else {
		plan += "Add one long, thin line that underlines or crosses the name, rising gently to the right beyond the letters. "
	}
	return plan
}

// Reduce supporting letters to the rise and fall of the writing rhythm.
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
		return "Let the rhythm rise and dip. "
	case high:
		return "Give the rhythm a gentle rise. "
	case low:
		return "Let the rhythm dip briefly. "
	default:
		return "Keep the rhythm low and shallow. "
	}
}

func autographPrompt(name, style string) string {
	return "Draw ONE original handwritten stage autograph, like a quick personal signing with a fine black ink pen. " +
		"Someone who knows the name should recognize traces of it. Vary height and spacing in one balanced silhouette. " +
		"Continue only where the pen naturally flows in the same direction. Otherwise lift and restart close by. No lines filling the gaps between letters. " +
		"Make the first letter clearly larger and freer. Let the rest run small, quick and partly abbreviated. Mostly thin, fast lines with generous white space. " +
		"Use these as local pen movements, never as print. " +
		strokePlan(name, style) +
		"Keep the letter body dominant. Each oval stays within its own letter, never enclosing another stroke group. " +
		"You may add one small mark near the end, such as a tiny heart, star, sparkle or smile, smaller than a letter. No enclosing swoosh, tangled scribble, logos or extra writing. " +
		"Natural pen pressure, thin upstrokes, subtly heavier downstrokes and tapered tips. Center on a pure white background, landscape, at least 10% clear margin on every side. No texture or shadow."
}
