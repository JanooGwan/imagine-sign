package main

import (
	"bytes"
	"image/png"
	"testing"
)

func TestStructure(t *testing.T) {
	for _, style := range []string{"neat", "bold", "cute"} {
		seen := map[string]bool{}
		for _, name := range []string{"피관루", "피건루", "피간루", "피괸루", "피관우", "피관유"} {
			g := layout(name, style)
			data := g.png()
			if seen[string(data)] {
				t.Fatal("lost vowel distinction", style)
			}
			seen[string(data)] = true
			img, err := png.Decode(bytes.NewReader(data))
			if err != nil || img.Bounds().Dx() != 1536 || img.Bounds().Dy() != 1024 {
				t.Fatal("guide canvas")
			}
			if name == "피관우" {
				if len(g.anchors) != 2 || !g.shared {
					t.Fatal("expected both branches and a shared exit")
				}
				for _, p := range g.anchors {
					r, _, _, _ := img.At(int(p.x), int(p.y)).RGBA()
					if r > 0x7fff {
						t.Fatal("missing branch")
					}
				}
			}
			if name == "피관루" && g.shared {
				t.Fatal("must not join through folded lead")
			}
		}
	}
}
func TestEverySyllableAndStyle(t *testing.T) {
	for r := '가'; r <= '힣'; r++ {
		g := layout(string(r), "neat")
		if len(g.paths) < 2 {
			t.Fatal("missing stroke", r)
		}
		for _, s := range g.paths {
			for _, p := range s {
				if !(p.x > 128 && p.x < 1408 && p.y > 86 && p.y < 938) {
					t.Fatal("outside margins", r, p)
				}
			}
		}
	}
	seen := map[string]bool{}
	for _, style := range []string{"neat", "bold", "cute"} {
		g := layout("뮤뫈우", style)
		svg := g.svg()
		if seen[svg] || !bytes.Contains([]byte(svg), []byte("<path")) {
			t.Fatal("different vector compositions required")
		}
		seen[svg] = true
	}
}
