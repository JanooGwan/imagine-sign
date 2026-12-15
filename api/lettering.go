package main

import "math"

// Pen coordinates are local to a syllable, before slant, bounce and fitting.
// Each row is one continuous movement through x,y pairs in a 100×100 box.
var consonants = map[rune][][]float64{
	'ㄱ': {{0, 22, 52, 4, 98, 3, 86, 41, 41, 100}},
	'ㄴ': {{10, 0, 1, 88, 24, 97, 100, 76}},
	'ㄷ': {{0, 16, 100, 0}, {9, 15, 2, 95, 100, 78}},
	'ㄹ': {{0, 14, 98, 0, 84, 43, 10, 57, 0, 99, 100, 82}},
	'ㅁ': {{6, 9, 2, 98, 92, 82, 99, 2, 5, 16}},
	'ㅂ': {{6, 4, 3, 99, 92, 85, 99, 0}, {3, 53, 95, 39}},
	'ㅅ': {{56, 0, 44, 48, 0, 100}, {47, 36, 70, 69, 100, 82}},
	'ㅈ': {{0, 20, 99, 0}, {67, 8, 45, 52, 0, 100}, {51, 40, 73, 68, 100, 83}},
	'ㅊ': {{41, 0, 58, 14}, {0, 35, 99, 20}, {65, 27, 46, 60, 0, 100}, {49, 49, 72, 72, 100, 86}},
	'ㅋ': {{0, 17, 99, 1, 76, 53, 46, 100}, {3, 61, 77, 45}},
	'ㅌ': {{0, 14, 100, 0}, {9, 15, 2, 98, 100, 80}, {5, 55, 87, 40}},
	'ㅍ': {{0, 18, 98, 0}, {18, 17, 23, 92}, {83, 9, 70, 82}, {0, 100, 100, 79}},
	'ㅎ': {{39, 0, 54, 13}, {0, 37, 100, 21}, {60, 50, 33, 50, 12, 80, 30, 100, 76, 87, 86, 56, 60, 45, 40, 54}},
}
var pairs = map[rune]string{
	'ㄲ': "ㄱㄱ", 'ㄸ': "ㄷㄷ", 'ㅃ': "ㅂㅂ", 'ㅆ': "ㅅㅅ", 'ㅉ': "ㅈㅈ",
	'ㄳ': "ㄱㅅ", 'ㄵ': "ㄴㅈ", 'ㄶ': "ㄴㅎ", 'ㄺ': "ㄹㄱ", 'ㄻ': "ㄹㅁ", 'ㄼ': "ㄹㅂ", 'ㄽ': "ㄹㅅ", 'ㄾ': "ㄹㅌ", 'ㄿ': "ㄹㅍ", 'ㅀ': "ㄹㅎ", 'ㅄ': "ㅂㅅ",
}
var finals = []rune(" ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ")

// Split compound vowels into a low bar and its adjacent upright.
var low = []rune("        ㅗㅗㅗㅗㅛㅜㅜㅜㅜㅠㅡㅡ ")
var side = []rune("ㅏㅐㅑㅒㅓㅔㅕㅖ ㅏㅐㅣ  ㅓㅔㅣ  ㅣㅣ")

type point struct{ x, y float64 }
type drawing struct {
	paths   [][]point
	anchors []point
	shared  bool
	width   float64
}
type cell struct {
	*drawing
	x, y, w, h, lean float64
	style            string
}

func (c cell) at(x, y float64) point {
	return point{c.x + c.w*x/100 + c.lean*(70-y), c.y + c.h*y/100 - x*.055}
}

func (c cell) line(xy ...float64) {
	path := make([]point, 0, len(xy)/2)
	for i := 0; i < len(xy); i += 2 {
		path = append(path, c.at(xy[i], xy[i+1]))
	}
	c.paths = append(c.paths, path)
}
func (c cell) consonant(ch rune, x, y, w, h float64) {
	if pair := []rune(pairs[ch]); len(pair) > 0 {
		c.consonant(pair[0], x, y, w*.45, h)
		c.consonant(pair[1], x+w*.55, y, w*.45, h)
		return
	}
	if ch == 'ㅇ' {
		tilt := .35
		if c.style == "cute" {
			tilt = .16
		}
		if c.style == "bold" {
			tilt = .5
		}
		path := make([]point, 0, 28)
		for i := 0; i < 28; i++ {
			a := -1.08 - float64(i)*math.Pi/12
			px, py := math.Cos(a), math.Sin(a)
			path = append(path, c.at(x+w*(.5+.47*px), y+h*(.5+.45*(py-tilt*px))))
		}
		c.paths = append(c.paths, path)
		return
	}
	for _, stroke := range consonants[ch] {
		line := make([]float64, len(stroke))
		for i := 0; i < len(stroke); i += 2 {
			line[i] = x + w*stroke[i]/100
			line[i+1] = y + h*stroke[i+1]/100
		}
		c.line(line...)
	}
}

func (c cell) upright(v rune, bottom float64, compound bool) {
	left := v == 'ㅓ' || v == 'ㅔ' || v == 'ㅕ' || v == 'ㅖ'
	double := v == 'ㅐ' || v == 'ㅔ' || v == 'ㅒ' || v == 'ㅖ'
	x := 78.
	if left || v == 'ㅣ' {
		x = 91
	}
	if double {
		x -= 13
	}
	if v == 'ㅣ' && !compound && c.style == "cute" {
		c.line(x, 0, x-4, bottom*.78, x, bottom, x+15, bottom-7)
		return
	}
	if v == 'ㅣ' && !compound {
		c.line(x-5, 6, x, 0, x-5, bottom*.58, x-6, bottom+4)
	} else {
		c.line(x, 0, x-3, bottom*.5, x-5, bottom)
	}
	if double {
		c.line(100, 0, 95, bottom+3)
	}
	if v == 'ㅣ' {
		return
	}
	end := 103.
	if left {
		end = x - 20
	} else if double {
		end = 96
	}
	ticks := []float64{.54}
	if v == 'ㅑ' || v == 'ㅒ' || v == 'ㅕ' || v == 'ㅖ' {
		ticks = []float64{.34, .68}
	}
	for _, k := range ticks {
		y := bottom * k
		c.line(x-3, y, end, y-6)
		if compound && v == 'ㅏ' {
			c.anchors = append(c.anchors, c.at(end, y-6))
		}
	}
}

func (c cell) lower(v rune, bar, end, bottom float64, joined, compound, last bool) {
	mid := end * .5
	if !joined {
		tail := end
		if last && !compound && c.style == "bold" {
			tail += 42
		}
		c.line(-3, bar+10, mid, bar, tail, bar-3)
	}
	ticks := []float64{mid}
	if v == 'ㅛ' || v == 'ㅠ' {
		ticks = []float64{end * .33, end * .69}
	}
	for _, x := range ticks {
		y := bar + (mid-x)*.1
		switch v {
		case 'ㅗ', 'ㅛ':
			c.line(x-2, y-18, x, y+1)
			if compound {
				c.anchors = append(c.anchors, c.at(x-2, y-18))
			}
		case 'ㅜ', 'ㅠ':
			if last && v == 'ㅜ' && !compound && c.style == "cute" {
				c.line(x, y-1, x+3, bottom-9, x+14, bottom, x+37, bottom-13)
			} else if last && v == 'ㅜ' && !compound && c.style == "bold" {
				c.line(x, y-1, x-1, bottom-6, x-17, bottom+14, x-27, bottom+16, x-23, bottom+8, x+20, bottom-9, x+108, bottom-12)
			} else {
				c.line(x, y-1, x-1, (y+bottom)/2, x-12, bottom)
			}
		}
	}
}

func (c cell) letter(r rune, joined, last bool, next *cell) {
	idx := r - '가'
	lead, v, foot := initial(r), idx/28%21, finals[idx%28]
	bottom := 98.
	if foot != ' ' {
		bottom = 62
	}
	l, s := low[v], side[v]
	compound := l != ' ' && s != ' '
	w, h := 94., bottom*.83
	if s != ' ' {
		w = 58
		if s == 'ㅣ' {
			w = 70
		}
		if s == 'ㅓ' || s == 'ㅕ' || s == 'ㅔ' || s == 'ㅖ' {
			w = 48
		}
	}
	if l != ' ' {
		bar := bottom - 4
		if l == 'ㅜ' || l == 'ㅠ' {
			bar = bottom * .55
		}
		h = bar - 14
		if l == 'ㅗ' || l == 'ㅛ' {
			h = bar - 26
		}
		if joined {
			h = bar - 17
			w = 65
		}
		c.consonant(lead, 5, 0, w, h)
		end := 104.
		if compound {
			end = 70
			if s == 'ㅓ' || s == 'ㅔ' {
				end = 54
			}
		}
		c.lower(l, bar, end, bottom, joined, compound, last)
	} else {
		if lead == 'ㅇ' && s == 'ㅣ' {
			h *= .82
		}
		c.consonant(lead, 1, 6, w, h)
	}
	if s != ' ' {
		c.upright(s, bottom, compound)
	}
	switch foot {
	case ' ':
	case 'ㄴ':
		if next != nil {
			// One pen movement from the final elbow to the next ㅜ crossbar.
			reach := 116.
			if c.style == "bold" {
				reach = 160
			}
			if c.style == "cute" {
				reach = 103
			}
			c.paths = append(c.paths, []point{c.at(31, 73), c.at(32, 95), c.at(49, 93), next.at(-10, 67), next.at(52, 54), next.at(reach*.83, 54), next.at(reach, 60)})
			c.shared = true
		} else {
			reach := 103.
			if last && c.style == "bold" {
				reach = 168
			}
			c.line(29, 72, 29, 97, 51, 94, reach, 80)
		}
	default:
		c.consonant(foot, 15, 72, 76, 30)
	}
}

// Join only an open lower elbow into a final standalone ㅇ + ㅜ.
// Other consonants may have a low stroke that would collide with the join.
func layout(name, style string) *drawing {
	letters := []rune(name)
	d := &drawing{}
	cells := make([]cell, len(letters))
	x := 0.
	for i, r := range letters {
		w := 92. + float64(density(r))*12
		y, h, lean := 0., 94., .34
		if i == 0 && len(letters) > 1 {
			h = 104
			w -= 6
		}
		switch style {
		case "bold":
			lean = .61
			y = -float64(i) * 8
			if i == 0 {
				h = 114
			}
		case "cute":
			lean = .15
			y = float64(i%2) * 17
			w *= 1.08
			h = 102 - float64(i%2)*13
		default:
			h *= .89
		}
		cells[i] = cell{d, x, y, w, h, lean, style}
		x += w + 9
	}
	joined := false
	for i, r := range letters {
		var next *cell
		if i == len(letters)-2 && (r-'가')%28 == 4 && letters[i+1] == '우' {
			next = &cells[i+1]
		}
		cells[i].letter(r, joined, i == len(letters)-1, next)
		joined = next != nil
	}
	d.fit(style)
	return d
}

func (d *drawing) fit(style string) {
	x0, y0, x1, y1 := math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)
	for _, s := range d.paths {
		for _, p := range s {
			x0 = min(x0, p.x)
			x1 = max(x1, p.x)
			y0 = min(y0, p.y)
			y1 = max(y1, p.y)
		}
	}
	scale := min(1190/(x1-x0), 734/(y1-y0))
	project := func(p point) point { return point{768 + (p.x-(x1+x0)/2)*scale, 512 + (p.y-(y1+y0)/2)*scale} }
	for _, s := range d.paths {
		for j, p := range s {
			s[j] = project(p)
		}
	}
	for i, p := range d.anchors {
		d.anchors[i] = project(p)
	}
	d.width = min(17, scale*3.55)
	if style == "bold" {
		d.width *= 1.14
	}
	if style == "cute" {
		d.width *= 1.20
	}
}
