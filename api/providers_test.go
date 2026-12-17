package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func write(t *testing.T, s *app, lines ...string) {
	t.Helper()
	if err := os.WriteFile(s.env, []byte(strings.Join(lines, "\n")), 0600); err != nil {
		t.Fatal(err)
	}
}

func page(width, height int) *image.Gray {
	pic := image.NewGray(image.Rect(0, 0, width, height))
	for i := range pic.Pix {
		pic.Pix[i] = 255
	}
	for x := 100; x < 900; x++ {
		for y := 400; y < 406; y++ {
			pic.SetGray(x, y, color.Gray{20})
		}
	}
	return pic
}

func TestProviderSettings(t *testing.T) {
	s := setup(t)
	keys := []string{"OPENAI_API_KEY=open", "GEMINI_API_KEY=gem", "ANTHROPIC_API_KEY=ant"}
	for _, tc := range []struct {
		lines                []string
		on                   bool
		provider, key, model string
	}{
		{keys, true, "openai", "open", "gpt-image-2.6-flare"},
		{append([]string{"AI_PROVIDER="}, keys...), true, "openai", "open", "gpt-image-2.6-flare"},
		{append([]string{"AI_PROVIDER=gemini"}, keys...), true, "gemini", "gem", "gemini-nano-banana-3"},
		{append([]string{"AI_PROVIDER=gemini", "GEMINI_IMAGE_MODEL=gemini-3-pro-image", "OPENAI_IMAGE_MODEL=typo"}, keys...), true, "gemini", "gem", "gemini-3-pro-image"},
		{append([]string{"AI_PROVIDER=gemini", "GEMINI_IMAGE_MODEL=gpt-image-2"}, keys...), false, "", "", ""},
		{append([]string{"AI_PROVIDER=claude"}, keys...), true, "claude", "ant", "claude-opus-5-5"},
		{append([]string{"AI_PROVIDER=claude", "ANTHROPIC_MODEL='claude-sonnet-5-5'"}, keys...), true, "claude", "ant", "claude-sonnet-5-5"},
		{append([]string{"AI_PROVIDER=other"}, keys...), false, "", "", ""},
		// A missing key never falls back to another company.
		{[]string{"AI_PROVIDER=gemini", "OPENAI_API_KEY=open"}, false, "", "", ""},
	} {
		write(t, s, tc.lines...)
		c, on := settings(s.env)
		if on != tc.on || on && (c.provider != tc.provider || c.key != tc.key || c.model != tc.model) {
			t.Errorf("%v resolved to %v %s %s", tc.lines, on, c.provider, c.model)
		}
	}
}

func TestProviderConsent(t *testing.T) {
	s := setup(t)
	calls := 0
	s.generate = func(context.Context, config, input) ([]byte, error) { calls++; return []byte("testPNG"), nil }
	write(t, s, "AI_PROVIDER=gemini", "GEMINI_API_KEY=fake-key")
	i := sample()
	for _, agreed := range []string{"", "openai", "claude"} {
		i.Provider = agreed
		check(t, post(s, i, clientID, origin), 409)
	}
	var quota struct {
		Remaining int
		Provider  string
	}
	w := get(s, "/api/quota")
	check(t, w, 200)
	json.Unmarshal(w.Body.Bytes(), &quota)
	if calls != 0 || quota.Remaining != 2 || quota.Provider != "gemini" {
		t.Fatal("sent or charged without matching consent")
	}
	i.Provider = "gemini"
	check(t, post(s, i, clientID, origin), 200)
	// A page loaded before this field existed only ever named OpenAI.
	enable(t, s, "")
	i.Provider, i.RequestID = "", "00000000-0000-4000-8000-000000000002"
	check(t, post(s, i, clientID, origin), 200)
}

func TestGeminiContract(t *testing.T) {
	var lossless, lossy, square bytes.Buffer
	png.Encode(&lossless, page(1264, 848))
	jpeg.Encode(&lossy, page(1248, 832), nil)
	png.Encode(&square, page(1024, 1024))
	var reply string
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		var body struct {
			Model, Input string
			Store        *bool
			Format       map[string]string `json:"response_format"`
		}
		json.Unmarshal(raw, &body)
		if r.Header.Get("x-goog-api-key") != "fake-key" || r.Header.Get("Authorization") != "" || r.URL.RawQuery != "" ||
			body.Model != "gemini-nano-banana-3" || body.Store == nil || *body.Store || body.Format["aspect_ratio"] != "3:2" ||
			strings.Contains(string(raw), sample().Name) || !strings.Contains(body.Input, "ㄱ") {
			t.Error("wrong payload")
		}
		io.WriteString(w, reply)
	}))
	defer fake.Close()
	step := func(kind string, data []byte) string {
		return fmt.Sprintf(`{"type":%q,"content":[{"type":"text","text":"x"},{"type":"image","data":%q}]}`, kind, base64.StdEncoding.EncodeToString(data))
	}
	c := config{provider: "gemini", key: "fake-key", model: "gemini-nano-banana-3"}
	for _, tc := range []struct {
		steps string
		width int
	}{
		{step("model_output", lossless.Bytes()), 1264},
		{step("model_output", lossy.Bytes()), 1248},
		{step("thought", lossless.Bytes()) + "," + step("model_output", lossy.Bytes()), 1248},
		{step("thought", lossless.Bytes()), 0},
		{step("model_output", square.Bytes()), 0},
		{step("model_output", []byte("broken")), 0},
		{"", 0},
	} {
		reply = `{"status":"completed","steps":[` + tc.steps + `]}`
		data, err := gemini(fake.URL)(context.Background(), c, sample())
		if tc.width == 0 {
			if err == nil {
				t.Error("accepted an unusable response")
			}
			continue
		}
		if err != nil {
			t.Fatal(err)
		}
		img, err := png.Decode(bytes.NewReader(data))
		if err != nil || img.Bounds().Dx() != tc.width {
			t.Fatal("wrong image")
		}
		_, _, _, paper := img.At(0, 0).RGBA()
		_, _, _, stroke := img.At(400, 403).RGBA()
		if paper != 0 || stroke == 0 {
			t.Error("alpha conversion")
		}
	}
}
