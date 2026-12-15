package main

import (
	"bytes"
	"errors"
	"image"
	"mime/multipart"
	"net/textproto"
	"regexp"
)

var guideName = regexp.MustCompile(`^[가-힣]{1,4}$`)
var errGuide = errors.New("edit changed guide geometry")

// Build the guide locally. No caller-supplied uploads, identifiers, or name text.
func (d *drawing) editRequest(model, style string) ([]byte, string, error) {
	var buf bytes.Buffer
	writer := multipart.NewWriter(&buf)
	prompt := "Refine the provided hand-drawn lettering with a fine black ink pen on pure white. Trace the original precisely at the same position and scale. Keep every short branch, gap, join, crossing and endpoint. Alter only the ink pressure and taper. No extra strokes, symbols, writing, paper or shadow. " +
		map[string]string{"neat": "Fine, light and understated.", "bold": "Strong downstrokes fading to fine hairlines.", "cute": "Soft, springy pressure with rounded turns."}[style]
	for key, value := range map[string]string{"model": model, "prompt": prompt, "n": "1", "size": "1536x1024", "quality": "medium", "output_format": "png"} {
		if err := writer.WriteField(key, value); err != nil {
			return nil, "", err
		}
	}
	part, err := writer.CreatePart(textproto.MIMEHeader{
		"Content-Disposition": {`form-data; name="image[]"; filename="guide.png"`},
		"Content-Type":        {"image/png"},
	})
	if err != nil {
		return nil, "", err
	}
	if _, err = part.Write(d.png()); err != nil {
		return nil, "", err
	}
	if err = writer.Close(); err != nil {
		return nil, "", err
	}
	return buf.Bytes(), writer.FormDataContentType(), nil
}

// Compare ink in both directions on a 16px grid. Allow small pen variations,
// but not a displaced word or missing short branches. This is not OCR.
func (d *drawing) matches(ink *image.NRGBA) bool {
	const tile = 16
	type grid [1024 / tile][1536 / tile]bool
	var source, result grid
	for _, path := range d.paths {
		pen(path, d.width, func(p point, _ float64) { source[int(p.y)/tile][int(p.x)/tile] = true })
	}
	for y := 0; y < 1024; y++ {
		for x := 0; x < 1536; x++ {
			if ink.Pix[y*ink.Stride+x*4+3] > 100 {
				result[y/tile][x/tile] = true
			}
		}
	}
	near := func(g *grid, x, y int) bool {
		for row := max(0, y-1); row <= min(len(g)-1, y+1); row++ {
			for col := max(0, x-1); col <= min(len(g[0])-1, x+1); col++ {
				if g[row][col] {
					return true
				}
			}
		}
		return false
	}
	for _, p := range d.anchors {
		x, y := int(p.x), int(p.y)
		found := false
		for row := y - 14; row <= y+14 && !found; row++ {
			for col := x - 14; col <= x+14; col++ {
				if ink.Pix[row*ink.Stride+col*4+3] > 100 {
					found = true
					break
				}
			}
		}
		if !found {
			return false
		}
	}
	covered := func(a, b *grid) bool {
		total, hits := 0, 0
		for y, row := range a {
			for x, on := range row {
				if on {
					total++
					if near(b, x, y) {
						hits++
					}
				}
			}
		}
		return total > 0 && hits*100 >= total*90
	}
	return covered(&source, &result) && covered(&result, &source)
}
