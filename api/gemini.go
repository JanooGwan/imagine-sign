package main

import (
	"bytes"
	"context"
	"image"
	_ "image/jpeg"
)

// Keep in sync with the Interactions API models that return 3:2 images.
var geminiModels = []string{
	"gemini-nano-banana-3", "gemini-nano-banana-2.1",
	"gemini-3.1-flash-image", "gemini-3.1-flash-lite-image", "gemini-3-pro-image",
}

func gemini(endpoint string) generator {
	return func(ctx context.Context, c config, i input) ([]byte, error) {
		// Interactions are stored by default, so opt out explicitly.
		// Omitting image_size keeps the standard 1K output.
		body := map[string]any{
			"model": c.model,
			"input": autographPrompt(i.Name, i.Style),
			"store": false,
			"response_format": map[string]any{
				"type": "image", "mime_type": "image/png", "aspect_ratio": "3:2",
			},
		}
		var out struct {
			Steps []struct {
				Type    string `json:"type"`
				Content []struct {
					Type string `json:"type"`
					Data []byte `json:"data"`
				} `json:"content"`
			} `json:"steps"`
		}
		if err := callProvider(ctx, endpoint, map[string]string{"x-goog-api-key": c.key}, body, &out); err != nil {
			return nil, err
		}
		// Thought steps may hold drafts. Only the final output counts.
		var data []byte
		for _, step := range out.Steps {
			if step.Type != "model_output" {
				continue
			}
			for _, part := range step.Content {
				if part.Type == "image" {
					data = part.Data
				}
			}
		}
		return geminiInk(data)
	}
}

// Pixel sizes differ slightly by model (1248x832, 1264x848), so check the shape
// instead of one size. The upper bound protects the small server's memory.
func geminiInk(data []byte) ([]byte, error) {
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width < 1000 || cfg.Width > 1600 || cfg.Width*10 < cfg.Height*14 || cfg.Width*10 > cfg.Height*16 {
		return nil, errImage
	}
	src, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, errImage
	}
	return ink(src)
}
