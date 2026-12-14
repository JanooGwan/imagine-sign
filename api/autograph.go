package main

import "unicode"

// Each style changes the motion of a letter, never adds a symbol.
var styles = map[string]string{
	"neat": "Quiet and spare. Skim a low baseline with a forward lean. Reuse the bottom of the first turn as the approach to the next. Short rising taper.",
	"bold": "Dramatic contrast. Stretch one diagonal out of the main bend to twice the body height. Sweep it back ONCE under the adjoining bend in a tight shallow arc. Keep the rest compact and crisp.",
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
	"open top elbow", "twin top elbows", "open lower elbow", "square turn", "double square turn",
	"stepped fold", "small box with closed corners", "barred cup", "paired cups", "peak", "twin peaks",
	"small oval", "capped peak", "paired capped peaks", "ticked peak", "barred elbow", "barred fold",
	"two posts between bars", "capped small oval",
}

// In vowel order from ㅏ to ㅣ. Place horizontal vowels below the lead.
var vowels = [...]string{
	"with right tick on a stem", "with right link between stems", "with two right ticks", "with two right links",
	"with left tick on a stem", "with left tick and twin stems", "with two left ticks", "with two left ticks and twin stems",
	"above an upturn from a low bar", "with low upturn into a right-ticked stem", "with low upturn into a right link between stems",
	"with low upturn beside a stem", "above two upturns from a low bar",
	"above a flat crossbar with a single drop underneath", "with drop from a bar into a left-ticked stem",
	"with drop from a bar into a left link between stems", "with drop from a bar beside a stem",
	"above two drops from a bar", "above a flat glide", "with flat glide into a stem", "with plain upright",
}

func foot(final rune) string {
	switch final {
	case 0:
		return ""
	case 4, 5, 6: // ㄴ ㄵ ㄶ
		return ", open lower elbow at the foot"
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

func motion(r rune) string {
	if hangul(r) {
		index := r - '가'
		lead, vowel := index/(21*28), index/28%21
		return entries[lead] + " " + vowels[vowel] + foot(index%28)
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

// Pass at most three local gestures. Compress remaining letters into a single
// rhythmic accent so long names don't become a row of tiny characters.
func strokePlan(name string) string {
	letters, accent := landmarks(name)
	last := len(letters) - 1
	join := accent
	if join == last {
		join = last / 2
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
		plan += "Join " + cue(join) + ". "
	}
	if last > 0 {
		plan += "Exit " + cue(last) + ". "
	}
	if last > 2 {
		plan += connector(letters, join)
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
			high = high || vowel <= 12 || vowel == 20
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
		return "Lift the connector high. "
	case low:
		return "Dip the connector below the body. "
	default:
		return "Keep the connector low and shallow. "
	}
}

func autographPrompt(name, style string) string {
	link := "Fuse neighboring bends by extending a single stroke of one directly into the next. "
	if len([]rune(name)) == 1 {
		link = "Use just this one letter. Preserve its interior space and invent no neighboring initials. "
	}
	return "One original artist's autograph. A compact, fast, highly stylized ligature in fine black ink, as signed by hand on a fan card. " +
		"Make one distinctive silhouette with a clear diagonal flow, roughly 3 times as wide as tall. " +
		styles[style] + " " +
		"Use these as physical clues to a pen route, in order: " + strokePlan(name) +
		"Abbreviate until recognizable only to someone who knows the name. " + link +
		"Vary their scale substantially. No gaps between blocks, no row of written syllables or invented lettering. " +
		"Keep ovals local and small. No surrounding arc, tangled scribble, hearts, stars, faces, icons or extra writing. " +
		"Hairline upstrokes, slightly heavier downstrokes, crisp tapered tips. Center on a pure white background, landscape, at least 10% clear margin on every side. No texture or shadow."
}
