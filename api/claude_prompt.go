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

// Hand-drawn references for made-up names. Words alone kept producing print-like letters.
const penSamples = "Three reference signatures by one skilled signer follow. Study their slant, swelling strokes, tight spacing, climbing baseline, tall stems and long exits. " +
	"Match that hand and energy, but build new strokes for the requested name and never include a letter it lacks. " +
	"Reference 이건우: " + `{"strokes":[{"points":[{"x":352,"y":505,"w":8},{"x":290,"y":530,"w":15},{"x":245,"y":610,"w":18},{"x":250,"y":690,"w":17},{"x":305,"y":715,"w":14},{"x":370,"y":665,"w":12},{"x":405,"y":580,"w":12},{"x":390,"y":515,"w":10},{"x":335,"y":498,"w":5}]},{"points":[{"x":590,"y":250,"w":6},{"x":566,"y":380,"w":18},{"x":522,"y":560,"w":24},{"x":480,"y":740,"w":19},{"x":440,"y":900,"w":4}]},{"points":[{"x":640,"y":425,"w":8},{"x":720,"y":402,"w":15},{"x":805,"y":383,"w":19},{"x":795,"y":430,"w":18},{"x":745,"y":515,"w":13},{"x":665,"y":595,"w":4}]},{"points":[{"x":780,"y":505,"w":7},{"x":830,"y":492,"w":13},{"x":885,"y":484,"w":9}]},{"points":[{"x":925,"y":285,"w":7},{"x":908,"y":400,"w":21},{"x":884,"y":520,"w":18},{"x":862,"y":605,"w":5}]},{"points":[{"x":718,"y":625,"w":9},{"x":692,"y":695,"w":18},{"x":715,"y":732,"w":19},{"x":805,"y":716,"w":14},{"x":925,"y":665,"w":4}]},{"points":[{"x":1095,"y":300,"w":8},{"x":1038,"y":328,"w":15},{"x":1008,"y":395,"w":16},{"x":1035,"y":440,"w":14},{"x":1097,"y":415,"w":12},{"x":1132,"y":350,"w":11},{"x":1110,"y":303,"w":9},{"x":1075,"y":308,"w":5}]},{"points":[{"x":950,"y":550,"w":6},{"x":1060,"y":512,"w":15},{"x":1200,"y":480,"w":18},{"x":1330,"y":466,"w":11},{"x":1410,"y":480,"w":3}]},{"points":[{"x":1178,"y":488,"w":9},{"x":1165,"y":600,"w":21},{"x":1130,"y":730,"w":18},{"x":1080,"y":860,"w":10},{"x":1035,"y":930,"w":3}]}]}` +
	" Reference 한별: " + `{"strokes":[{"points":[{"x":325,"y":318,"w":7},{"x":372,"y":342,"w":16},{"x":405,"y":350,"w":6}]},{"points":[{"x":225,"y":462,"w":6},{"x":340,"y":428,"w":16},{"x":460,"y":404,"w":14},{"x":405,"y":448,"w":6},{"x":330,"y":500,"w":11},{"x":288,"y":570,"w":17},{"x":322,"y":628,"w":17},{"x":400,"y":598,"w":14},{"x":428,"y":528,"w":12},{"x":388,"y":482,"w":8},{"x":340,"y":494,"w":4}]},{"points":[{"x":610,"y":225,"w":6},{"x":586,"y":370,"w":21},{"x":546,"y":540,"w":23},{"x":500,"y":715,"w":5}]},{"points":[{"x":568,"y":458,"w":8},{"x":640,"y":436,"w":16},{"x":700,"y":432,"w":4}]},{"points":[{"x":378,"y":700,"w":8},{"x":344,"y":782,"w":18},{"x":375,"y":830,"w":20},{"x":500,"y":808,"w":15},{"x":650,"y":740,"w":4}]},{"points":[{"x":752,"y":355,"w":7},{"x":735,"y":440,"w":17},{"x":724,"y":520,"w":15},{"x":762,"y":548,"w":13},{"x":842,"y":520,"w":13},{"x":868,"y":430,"w":15},{"x":884,"y":335,"w":6}]},{"points":[{"x":742,"y":452,"w":7},{"x":800,"y":440,"w":11},{"x":862,"y":428,"w":8}]},{"points":[{"x":900,"y":402,"w":6},{"x":950,"y":390,"w":13},{"x":1000,"y":384,"w":8}]},{"points":[{"x":888,"y":476,"w":6},{"x":940,"y":462,"w":13},{"x":986,"y":456,"w":8}]},{"points":[{"x":1030,"y":235,"w":6},{"x":1012,"y":360,"w":21},{"x":988,"y":480,"w":19},{"x":968,"y":570,"w":5}]},{"points":[{"x":790,"y":642,"w":6},{"x":880,"y":616,"w":15},{"x":965,"y":600,"w":17},{"x":945,"y":650,"w":14},{"x":860,"y":690,"w":11},{"x":806,"y":732,"w":15},{"x":832,"y":774,"w":18},{"x":960,"y":757,"w":16},{"x":1150,"y":700,"w":10},{"x":1345,"y":590,"w":3}]}]}` +
	" Reference 조민: " + `{"strokes":[{"points":[{"x":230,"y":400,"w":6},{"x":340,"y":372,"w":16},{"x":440,"y":350,"w":17},{"x":432,"y":392,"w":16},{"x":360,"y":490,"w":14},{"x":250,"y":595,"w":4}]},{"points":[{"x":368,"y":478,"w":6},{"x":412,"y":530,"w":14},{"x":480,"y":568,"w":4}]},{"points":[{"x":378,"y":588,"w":8},{"x":366,"y":635,"w":15},{"x":352,"y":684,"w":12}]},{"points":[{"x":190,"y":728,"w":6},{"x":340,"y":692,"w":17},{"x":480,"y":668,"w":14},{"x":565,"y":665,"w":3}]},{"points":[{"x":652,"y":385,"w":7},{"x":632,"y":460,"w":17},{"x":622,"y":532,"w":10}]},{"points":[{"x":648,"y":392,"w":7},{"x":735,"y":364,"w":14},{"x":800,"y":360,"w":16},{"x":798,"y":408,"w":16},{"x":768,"y":496,"w":12},{"x":705,"y":526,"w":9},{"x":626,"y":536,"w":4}]},{"points":[{"x":925,"y":215,"w":6},{"x":905,"y":350,"w":21},{"x":870,"y":520,"w":22},{"x":828,"y":675,"w":4}]},{"points":[{"x":692,"y":605,"w":8},{"x":660,"y":682,"w":18},{"x":690,"y":724,"w":20},{"x":800,"y":705,"w":15},{"x":985,"y":640,"w":10},{"x":1235,"y":500,"w":3}]}]}` + ". "

func claudePrompt(name, style string) string {
	p := fmt.Sprintf("Design a handwritten autograph for the name %q, the way its owner signs it in two seconds with a fine pen. Someone who knows the name must still read it. ", name)
	if s := spelling(name); s != "" {
		p += "Hangul letters in writing order: " + s + ". " +
			"Draw every listed jamo once, with its correct shape and tick direction. " +
			"Inside each syllable, a tall vowel sits right of the lead, a flat vowel sits below it, and a final sits underneath both. " +
			penHabits
	}
	return p + penSamples + "Composition: make the first letter the largest, with one long dramatic stroke. Make the following letters about two thirds of its size, " +
		"tucked close together so their outlines nearly touch, on a baseline that climbs slightly to the right. Slant every upright forward by 15 to 20 degrees. " +
		"Vary stroke lengths boldly and never space the letters evenly like print. " +
		"Joining: let two strokes run together only inside one letter group, where the first ends near the start of the next and already heads that way. " +
		"Otherwise lift the pen and restart close by. Short gaps look natural. Never draw a line whose only job is to connect, and never cross a letter with one. " +
		"Finish by extending the last stroke of the last letter into one tapered sweep to the right. " +
		styles[style] + " No decorations, underline or extra marks."
}
