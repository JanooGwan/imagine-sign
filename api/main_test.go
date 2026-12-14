package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const clientID = "00000000-0000-4000-8000-000000000001"
const origin = "https://signpen.r-e.kr"

func sample() input { return input{"김하늘", "cute", today(time.Now()), clientID} }
func post(s *app, i input, id, site string) *httptest.ResponseRecorder {
	data, _ := json.Marshal(i)
	req := httptest.NewRequest("POST", "/api/signatures", bytes.NewReader(data))
	req.Header.Set("Origin", site)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-SignPen-Client", id)
	w := httptest.NewRecorder()
	s.ServeHTTP(w, req)
	return w
}
func get(s *app, path string) *httptest.ResponseRecorder {
	req := httptest.NewRequest("GET", path, nil)
	req.Header.Set("X-SignPen-Client", clientID)
	w := httptest.NewRecorder()
	s.ServeHTTP(w, req)
	return w
}
func check(t *testing.T, w *httptest.ResponseRecorder, code int) {
	t.Helper()
	if w.Code != code || w.Header().Get("Cache-Control") != "no-store" || bytes.Contains(w.Body.Bytes(), []byte("fake-key")) {
		t.Fatalf("status %d, wanted %d, or unsafe response", w.Code, code)
	}
}
func setup(t *testing.T) *app {
	dir := t.TempDir()
	s := newApp(filepath.Join(dir, ".env"), filepath.Join(dir, "quota"), origin)
	s.generate = func(context.Context, config, input) ([]byte, error) { return []byte("testPNG"), nil }
	return s
}
func enable(t *testing.T, s *app, more string) {
	if err := os.WriteFile(s.env, []byte("OPENAI_API_KEY=fake-key\n"+more), 0600); err != nil {
		t.Fatal(err)
	}
}
func TestKeySwitchAndValidation(t *testing.T) {
	s := setup(t)
	i := sample()
	check(t, get(s, "/api/quota"), 503)
	check(t, post(s, i, clientID, origin), 503)
	enable(t, s, "")
	check(t, get(s, "/api/quota"), 200)
	check(t, post(s, i, clientID, "https://other.invalid"), 403)
	check(t, post(s, i, "bad", origin), 400)
	bad := i
	bad.Name = "a\ninstructions"
	check(t, post(s, bad, clientID, origin), 400)
	bad = i
	bad.Style = "other"
	check(t, post(s, bad, clientID, origin), 400)
	bad = i
	bad.Day = "2000-01-01"
	check(t, post(s, bad, clientID, origin), 409)
	bad = i
	bad.Name = strings.Repeat("A", 2100)
	check(t, post(s, bad, clientID, origin), 413)
	w := post(s, i, clientID, origin)
	check(t, w, 200)
	if w.Header().Get("X-SignPen-Remaining") != "1" {
		t.Fatal("unexpected quota")
	}
	if err := os.Remove(s.env); err != nil {
		t.Fatal(err)
	}
	check(t, get(s, "/api/quota"), 503)
}
func TestQuotaSurvivesRestartAndProviderFailure(t *testing.T) {
	s := setup(t)
	enable(t, s, "GLOBAL_DAILY_LIMIT=3")
	i := sample()
	check(t, post(s, i, clientID, origin), 200)
	s = newApp(s.env, s.state, origin)
	calls := 0
	s.generate = func(context.Context, config, input) ([]byte, error) { calls++; return nil, fmt.Errorf("fake-key") }
	check(t, post(s, i, clientID, origin), 409)
	i.RequestID = "00000000-0000-4000-8000-000000000002"
	check(t, post(s, i, clientID, origin), 502)
	i.RequestID = "00000000-0000-4000-8000-000000000003"
	check(t, post(s, i, clientID, origin), 429)
	check(t, post(s, i, i.RequestID, origin), 502)
	i.RequestID = "00000000-0000-4000-8000-000000000004"
	check(t, post(s, i, i.RequestID, origin), 429)
	if calls != 2 {
		t.Fatal("duplicate calls")
	}
	b, err := os.ReadFile(s.state)
	if err != nil || strings.Contains(string(b), "김하늘") || strings.Contains(string(b), clientID) {
		t.Fatal("sensitive quota data")
	}
}
func TestParallelRequests(t *testing.T) {
	s := setup(t)
	enable(t, s, "")
	entered, release := make(chan struct{}), make(chan struct{})
	s.generate = func(context.Context, config, input) ([]byte, error) {
		close(entered)
		<-release
		return nil, context.DeadlineExceeded
	}
	done := make(chan *httptest.ResponseRecorder, 1)
	go func() { done <- post(s, sample(), clientID, origin) }()
	<-entered
	check(t, post(s, sample(), clientID, origin), 429)
	close(release)
	check(t, <-done, 504)
}
func TestKoreanMidnight(t *testing.T) {
	if today(time.Date(2026, 12, 14, 15, 0, 0, 0, time.UTC)) != "2026-12-15" {
		t.Fatal("wrong day")
	}
}
func TestImagesContractAndAlpha(t *testing.T) {
	var original bytes.Buffer
	pic := image.NewGray(image.Rect(0, 0, 1536, 1024))
	for i := range pic.Pix {
		pic.Pix[i] = 255
	}
	for i := 100; i < 1300; i++ {
		pic.SetGray(i, 500, color.Gray{32})
	}
	png.Encode(&original, pic)
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		json.NewDecoder(r.Body).Decode(&body)
		if r.Header.Get("Authorization") != "Bearer fake-key" || r.Method != "POST" || body["model"] != "gpt-image-2.6-flare" || body["n"] != float64(1) || strings.Contains(body["prompt"].(string), sample().Name) || !strings.Contains(body["prompt"].(string), "김") {
			t.Error("wrong payload")
		}
		fmt.Fprintf(w, `{"data":[{"b64_json":"%s"}]}`, base64.StdEncoding.EncodeToString(original.Bytes()))
	}))
	defer fake.Close()
	data, err := openAI(fake.URL)(context.Background(), config{key: "fake-key"}, sample())
	if err != nil {
		t.Fatal(err)
	}
	img, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	_, _, _, a := img.At(0, 0).RGBA()
	_, _, _, b := img.At(400, 500).RGBA()
	if a != 0 || b == 0 {
		t.Fatal("alpha conversion")
	}
}

func TestAutographBrief(t *testing.T) {
	for _, tc := range []struct {
		name, start, finish string
	}{
		{"라온별", "라", "별"},
		{"Mira Vale", "Mi", "V"},
		{"별-Luna", "별", "L"},
		{"Kira빛Sol", "Ki", "빛"},
		{"하늘", "하", "ㄴ"},
		{"힣", "힣", ""},
		{"O'Nova", "O", "N"},
		{"Luna", "Lu", "a"},
		{"A", "A", ""},
		{"가가", "가", "ㄱ"},
		{"Z-Z", "Z", "Z"},
	} {
		for style, feature := range map[string]string{"neat": "ligature", "bold": "slash", "cute": "doodle"} {
			prompt := autographPrompt(tc.name, style)
			for _, part := range []string{"opening «" + tc.start + "»", feature, "white background", "black ink"} {
				if !strings.Contains(prompt, part) {
					t.Errorf("%s missing %q", style, part)
				}
			}
			if tc.finish == "" && strings.Contains(prompt, "closing «") {
				t.Error("invented a second letter")
			}
			if tc.finish != "" && !strings.Contains(prompt, "closing «"+tc.finish+"»") {
				t.Errorf("missing ending for %s", tc.name)
			}
			if len([]rune(tc.name)) > 1 && strings.Contains(prompt, tc.name) {
				t.Error("sent complete spelling")
			}
			for _, old := range []string{"exact name", "No readable name", "abstract personal mark", "oversized tilted loop", "tiny compressed core"} {
				if strings.Contains(prompt, old) {
					t.Errorf("obsolete prompt %q", old)
				}
			}
		}
	}
	for _, pair := range [][2]string{{"가", "고"}, {"라온별", "라솔별"}, {"Sora", "Sera"}, {"Marina", "Karina"}, {"Mara Vale", "Mara Vane"}, {"A", "Z"}} {
		if autographPrompt(pair[0], "neat") == autographPrompt(pair[1], "neat") {
			t.Error("lost name-specific detail")
		}
	}
}
