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

const defaultImageModel = "gpt-image-2.6-flare"

// Reject typos and retired models before reserving a paid generation.
// Keep in sync with the Images API models that accept 1536x1024, medium, PNG.
func supportedImageModel(model string) bool {
	switch model {
	case defaultImageModel, "gpt-image-2.6-sunburst",
		"gpt-image-2.5-flare", "gpt-image-2.5-flare-2026-09-08",
		"gpt-image-2.5-sunburst", "gpt-image-2.5-sunburst-2026-09-08",
		"gpt-image-2", "gpt-image-2-2026-04-21",
		"gpt-image-1.5", "gpt-image-1-mini", "chatgpt-image-latest":
		return true
	default:
		return false
	}
}

var errImage = errors.New("invalid provider response")

func openAI(endpoint string) generator {
	client := http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	return func(ctx context.Context, c config, i input) ([]byte, error) {
		prompt := autographPrompt(i.Name, i.Style)
		body, _ := json.Marshal(map[string]any{"model": c.model, "prompt": prompt, "n": 1, "size": "1536x1024", "quality": "medium", "output_format": "png"})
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
