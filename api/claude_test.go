package main

import (
	"bytes"
	"context"
	"encoding/json"
	"image/png"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

const samplePlan = `{"strokes":[{"points":[{"x":300,"y":600,"w":4},{"x":500,"y":380,"w":14},{"x":640,"y":620,"w":10},{"x":520,"y":700,"w":6},{"x":460,"y":560,"w":5},{"x":900,"y":500,"w":12},{"x":1200,"y":420,"w":3}]},{"points":[{"x":800,"y":360,"w":9},{"x":800,"y":360,"w":9},{"x":820,"y":640,"w":4}]}]}`

func TestClaudeContract(t *testing.T) {
	var stop, text string
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		var body struct {
			Model    string
			Messages []struct{ Role, Content string }
			Output   struct{ Format struct{ Type string } } `json:"output_config"`
		}
		json.Unmarshal(raw, &body)
		if r.Header.Get("x-api-key") != "fake-key" || r.Header.Get("anthropic-version") != "2026-10-21" ||
			body.Model != "claude-opus-5-5" || body.Output.Format.Type != "json_schema" ||
			len(body.Messages) != 1 || !strings.Contains(body.Messages[0].Content, "김 = ㄱ + ㅣ + ㅁ, 하 = ㅎ + ㅏ, 늘 = ㄴ + ㅡ + ㄹ") {
			t.Error("wrong payload")
		}
		json.NewEncoder(w).Encode(map[string]any{"stop_reason": stop, "content": []any{
			map[string]any{"type": "thinking", "thinking": ""}, map[string]any{"type": "text", "text": text}}})
	}))
	defer fake.Close()
	c := config{provider: "claude", key: "fake-key", model: "claude-opus-5-5"}
	for _, tc := range []struct {
		stop, text string
		ok         bool
	}{
		{"end_turn", samplePlan, true},
		{"refusal", samplePlan, false},
		{"max_tokens", samplePlan[:80], false},
		{"end_turn", "not json", false},
		{"end_turn", `{"strokes":[]}`, false},
	} {
		stop, text = tc.stop, tc.text
		data, err := claude(fake.URL)(context.Background(), c, sample())
		if (err == nil) != tc.ok {
			t.Fatalf("%s: %v", tc.stop, err)
		}
		if tc.ok {
			img, err := png.Decode(bytes.NewReader(data))
			if err != nil || img.Bounds().Dx() != canvasWidth || img.Bounds().Dy() != canvasHeight {
				t.Fatal("wrong canvas")
			}
			if out := os.Getenv("SIGNPEN_PREVIEW"); out != "" {
				os.WriteFile(out, data, 0600)
			}
		}
	}
}

func TestDrawnStrokesFitCanvas(t *testing.T) {
	// A plan drawn off canvas is moved inside instead of wasting the attempt.
	data, err := drawStrokes([][]penPoint{{{-900, 100, 8}, {200, 900, 200}, {1500, -300, 0}}})
	if err != nil {
		t.Fatal(err)
	}
	img, _ := png.Decode(bytes.NewReader(data))
	left, right := canvasWidth, 0
	for y := range canvasHeight {
		for x := range canvasWidth {
			if _, _, _, a := img.At(x, y).RGBA(); a > 0 {
				left, right = min(left, x), max(right, x)
				if y < 90 || y > canvasHeight-90 {
					t.Fatal("lost vertical margin")
				}
			}
		}
	}
	if left < 140 || right > canvasWidth-140 || right-left < 700 {
		t.Errorf("uncentered ink from %d to %d", left, right)
	}
	for _, bad := range [][][]penPoint{
		nil, {{}}, {{{5, 5, 5}}}, make([][]penPoint, 61), {make([]penPoint, 2001)}, {{{0, 0, 4}, {90000, 0, 4}}},
	} {
		if _, err := drawStrokes(bad); err == nil {
			t.Error("accepted an invalid plan")
		}
	}
}

func TestClaudePromptFollowsReferenceTraits(t *testing.T) {
	for _, name := range []string{"라온별", "Mira Vale", "라온 Vale"} {
		for style := range styles {
			prompt := claudePrompt(name, style)
			if strings.Count(prompt, "one long, thin line")+strings.Count(prompt, "For the one long line") != 1 {
				t.Errorf("%s %s: want exactly one long line", name, style)
			}
			if strings.Contains(prompt, "one small mark") != (style != "neat") || !strings.Contains(prompt, "first letter clearly larger") {
				t.Errorf("%s %s: missing reference traits", name, style)
			}
			if strings.Contains(prompt, latinHabits) != strings.Contains(name, "Vale") || strings.Contains(prompt, penHabits) != strings.Contains(name, "라온") {
				t.Errorf("%s %s: wrong script habits", name, style)
			}
		}
	}
}

func TestPenSamplesAreDrawable(t *testing.T) {
	for style := range styles {
		if len(penSamples[style]) == 0 || claudeStyles[style] == "" {
			t.Errorf("%s has no references", style)
		}
		for _, sample := range penSamples[style] {
			var plan struct {
				Strokes []struct{ Points []penPoint }
			}
			if err := json.Unmarshal([]byte(sample[strings.Index(sample, "{"):]), &plan); err != nil {
				t.Fatal(err)
			}
			var strokes [][]penPoint
			for _, stroke := range plan.Strokes {
				for _, p := range stroke.Points {
					if p.W > 10 {
						t.Errorf("%s: heavy stroke %v", style, p.W)
					}
				}
				strokes = append(strokes, stroke.Points)
			}
			if _, err := drawStrokes(strokes); err != nil {
				t.Error(style, err)
			}
		}
	}
}
