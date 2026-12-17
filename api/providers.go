package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"slices"
)

const defaultProvider = "openai"

// Each provider reads its own key and model, so switching keeps the others intact.
// Models are listed to reject typos before reserving a paid generation.
type provider struct {
	keyName, modelName string
	models             []string // the first entry is the default
}

var providers = map[string]provider{
	"openai": {"OPENAI_API_KEY", "OPENAI_IMAGE_MODEL", openAIModels},
	"gemini": {"GEMINI_API_KEY", "GEMINI_IMAGE_MODEL", geminiModels},
	"claude": {"ANTHROPIC_API_KEY", "ANTHROPIC_MODEL", claudeModels},
}

// Resolve only the selected provider. Never fall back to another company,
// because the person agreed to send their strokes to the one shown on screen.
func (c *config) choose(values map[string]string) bool {
	c.provider = values["AI_PROVIDER"]
	if c.provider == "" {
		c.provider = defaultProvider
	}
	p, ok := providers[c.provider]
	if !ok {
		return false
	}
	c.key, c.model = values[p.keyName], values[p.modelName]
	if c.model == "" {
		c.model = p.models[0]
	}
	return c.key != "" && slices.Contains(p.models, c.model)
}

func route(generators map[string]generator) generator {
	return func(ctx context.Context, c config, i input) ([]byte, error) {
		generate, ok := generators[c.provider]
		if !ok {
			return nil, errImage
		}
		return generate(ctx, c, i)
	}
}

// Do not follow redirects with credentials attached.
var providerClient = http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func callProvider(ctx context.Context, endpoint string, headers map[string]string, body, out any) error {
	data, err := json.Marshal(body)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, "POST", endpoint, bytes.NewReader(data))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	res, err := providerClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return errImage
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 6<<20)).Decode(out); err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return errImage
	}
	return nil
}
