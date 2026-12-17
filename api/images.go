package main

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/png"
)

// Keep in sync with the Images API models that accept 1536x1024, medium, PNG.
var openAIModels = []string{
	"gpt-image-2.6-flare", "gpt-image-2.6-sunburst",
	"gpt-image-2.5-flare", "gpt-image-2.5-flare-2026-09-08",
	"gpt-image-2.5-sunburst", "gpt-image-2.5-sunburst-2026-09-08",
	"gpt-image-2", "gpt-image-2-2026-04-21",
	"gpt-image-1.5", "gpt-image-1-mini", "chatgpt-image-latest",
}

var errImage = errors.New("invalid provider response")

func openAI(endpoint string) generator {
	return func(ctx context.Context, c config, i input) ([]byte, error) {
		body := map[string]any{"model": c.model, "prompt": autographPrompt(i.Name, i.Style), "n": 1, "size": "1536x1024", "quality": "medium", "output_format": "png"}
		var out struct {
			Data []struct {
				Image []byte `json:"b64_json"`
			} `json:"data"`
		}
		if err := callProvider(ctx, endpoint, map[string]string{"Authorization": "Bearer " + c.key}, body, &out); err != nil {
			return nil, err
		}
		if len(out.Data) != 1 {
			return nil, errImage
		}
		return inkPNG(out.Data[0].Image)
	}
}

func inkPNG(data []byte) ([]byte, error) {
	cfg, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width != 1536 || cfg.Height != 1024 {
		return nil, errImage
	}
	src, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, errImage
	}
	return ink(src)
}

// Derive coverage from premultiplied luminance, preserving antialiasing and
// existing transparency. Re-encoding also removes provider metadata.
func ink(src image.Image) ([]byte, error) {
	origin, width, height := src.Bounds().Min, src.Bounds().Dx(), src.Bounds().Dy()
	dst := image.NewNRGBA(image.Rect(0, 0, width, height))
	marks := 0
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			r, g, b, a := src.At(origin.X+x, origin.Y+y).RGBA()
			dark := int(a-(r*3+g*6+b)/10) >> 8
			if dark < 18 {
				continue
			}
			if dark > 105 {
				if x < 2 || y < 2 || x >= width-2 || y >= height-2 {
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
	if marks < 100 || marks > width*height/2 {
		return nil, errImage
	}
	var imageData bytes.Buffer
	encoder := png.Encoder{CompressionLevel: png.BestSpeed}
	if err := encoder.Encode(&imageData, dst); err != nil {
		return nil, err
	}
	return imageData.Bytes(), nil
}
