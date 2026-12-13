package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"io"
	"net/http"
)

var styles = map[string]string{
	"neat": "Elegant legible penmanship, slender flowing lines, a graceful capital and a tapered tail.",
	"bold": "An expressive autograph with dramatic angular joins, athletic changes of pressure and one sweeping underline.",
	"cute": "Rounded buoyant handwriting with a small open heart integrated into the last stroke.",
}
var errImage = errors.New("invalid provider response")

func openAI(endpoint string) generator {
	client := http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	return func(ctx context.Context, c config, i input) ([]byte, error) {
		prompt := "Draw an original autograph in pure black ink on a completely white background. " +
			"Write only the exact name below, once, on one line. Keep the script, Hangul syllable order, spelling, case and punctuation. " +
			"No references to existing signatures. Center it with 10% clear margins. No other text, paper texture, shadows, borders or mockups. " +
			styles[i.Style] + "\nName: " + i.Name
		body, _ := json.Marshal(map[string]any{"model": "gpt-image-2.6-flare", "prompt": prompt, "n": 1, "size": "1536x1024", "quality": "medium", "output_format": "png"})
		req, err := http.NewRequestWithContext(ctx, "POST", endpoint, bytes.NewReader(body))
		if err != nil {
			return nil, err
		}
		req.Header.Set("Authorization", "Bearer "+c.key)
		req.Header.Set("Content-Type", "application/json")
		res, err := client.Do(req)
		if err != nil {
			return nil, err
		}
		defer res.Body.Close()
		if res.StatusCode != http.StatusOK {
			return nil, errImage
		}
		var out struct {
			Data []struct {
				Image []byte `json:"b64_json"`
			} `json:"data"`
		}
		if json.NewDecoder(io.LimitReader(res.Body, 6<<20)).Decode(&out) != nil || len(out.Data) != 1 {
			return nil, errImage
		}
		return inkPNG(out.Data[0].Image)
	}
}

// Derive coverage from premultiplied luminance, preserving antialiasing and
// existing transparency. Re-encoding also removes provider metadata.
func inkPNG(data []byte) ([]byte, error) {
	cfg, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width != 1536 || cfg.Height != 1024 {
		return nil, errImage
	}
	src, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, errImage
	}
	dst := image.NewNRGBA(src.Bounds())
	marks := 0
	for y := 0; y < cfg.Height; y++ {
		for x := 0; x < cfg.Width; x++ {
			r, g, b, a := src.At(x, y).RGBA()
			dark := int(a-(r*3+g*6+b)/10) >> 8
			if dark < 18 {
				continue
			}
			if dark > 105 {
				if x < 2 || y < 2 || x >= cfg.Width-2 || y >= cfg.Height-2 {
					return nil, errImage
				}
				marks++
			}
			p := dst.PixOffset(x, y)
			dst.Pix[p] = 23
			dst.Pix[p+1] = 25
			dst.Pix[p+2] = 21
			dst.Pix[p+3] = byte(min(255, (dark-17)*255/210))
		}
	}
	if marks < 100 || marks > cfg.Width*cfg.Height/2 {
		return nil, errImage
	}
	var imageData bytes.Buffer
	encoder := png.Encoder{CompressionLevel: png.BestSpeed}
	if err := encoder.Encode(&imageData, dst); err != nil {
		return nil, err
	}
	return imageData.Bytes(), nil
}
