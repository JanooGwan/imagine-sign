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

func sample() input { return input{"김하늘", "cute", today(time.Now()), clientID, "openai"} }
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
func TestModelFromServerFile(t *testing.T) {
	s := setup(t)
	received := make(chan string, 2)
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		if json.NewDecoder(r.Body).Decode(&body) != nil || body["quality"] != "medium" || body["size"] != "1536x1024" || body["output_format"] != "png" {
			t.Error("unexpected image settings")
		}
		received <- fmt.Sprint(body["model"])
		w.WriteHeader(http.StatusBadRequest)
	}))
	defer fake.Close()
	s.generate = openAI(fake.URL)

	i := sample()
	for _, bad := range []string{"gpt-image-2.6-typo", "gpt-image-1", "fake-key"} {
		enable(t, s, "OPENAI_IMAGE_MODEL="+bad)
		check(t, get(s, "/api/quota"), 503)
		check(t, post(s, i, clientID, origin), 503)
	}
	if _, err := os.Stat(s.state); !os.IsNotExist(err) || len(received) != 0 {
		t.Fatal("invalid model consumed quota or reached provider")
	}

	// Each request reloads the file without restarting or resetting the daily limit.
	enable(t, s, "OPENAI_IMAGE_MODEL = \"gpt-image-2.6-sunburst\"\n")
	check(t, post(s, i, clientID, origin), 502)
	if len(received) != 1 || <-received != "gpt-image-2.6-sunburst" {
		t.Fatal("model override was ignored")
	}
	i.RequestID = "00000000-0000-4000-8000-000000000002"
	enable(t, s, "OPENAI_IMAGE_MODEL=  ")
	check(t, post(s, i, clientID, origin), 502)
	if len(received) != 1 || <-received != "gpt-image-2.6-flare" {
		t.Fatal("blank model did not restore default")
	}
	i.RequestID = "00000000-0000-4000-8000-000000000003"
	enable(t, s, "")
	check(t, post(s, i, clientID, origin), 429)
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
		if r.Header.Get("Authorization") != "Bearer fake-key" || r.Method != "POST" || body["model"] != "gpt-image-2.6-flare" || body["n"] != float64(1) || strings.Contains(body["prompt"].(string), sample().Name) || !strings.Contains(body["prompt"].(string), "ㄱ") {
			t.Error("wrong payload")
		}
		fmt.Fprintf(w, `{"data":[{"b64_json":"%s"}]}`, base64.StdEncoding.EncodeToString(original.Bytes()))
	}))
	defer fake.Close()
	s := setup(t)
	enable(t, s, "")
	cfg, ok := settings(s.env)
	if !ok {
		t.Fatal("key-only settings must work")
	}
	data, err := openAI(fake.URL)(context.Background(), cfg, sample())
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
	for _, tc := range []struct{ name, style, first, second, feature string }{
		{"라온별", "neat", "ㄹ", "ㅂ", "low baseline"},
		{"Mira Vale", "bold", "M", "V", "one diagonal"},
		{"별-Luna", "cute", "ㅂ", "L", "bouncy"},
		{"Kira빛Sol", "neat", "K", "ㅂ", "low baseline"},
		{"힣", "bold", "ㅎ", "", "one diagonal"},
		{"O'Nova", "cute", "O", "N", "bouncy"},
	} {
		prompt := autographPrompt(tc.name, tc.style)
		for _, part := range []string{"from " + tc.first, tc.feature, "white background", "black ink"} {
			if !strings.Contains(prompt, part) {
				t.Errorf("%s missing %q", tc.style, part)
			}
		}
		if tc.second != "" && !strings.Contains(prompt, "from "+tc.second) {
			t.Errorf("wrong secondary initial for %s", tc.style)
		}
		for _, old := range []string{tc.name, "oversized tilted loop", "star-like point", "doodle", "inside the same stroke", "No readable name"} {
			if strings.Contains(prompt, old) {
				t.Errorf("literal name or retired direction in %s", tc.style)
			}
		}
	}
	for _, pair := range [][2]string{{"가", "고"}, {"라온별", "라솔별"}, {"Sora", "Sera"}, {"Marina", "Karina"}, {"Mara Vale", "Mara Vane"}, {"A", "Z"}} {
		if autographPrompt(pair[0], "neat") == autographPrompt(pair[1], "neat") {
			t.Error("lost name-specific detail")
		}
	}
}

func TestSyllableLandmarks(t *testing.T) {
	for style := range styles {
		prompt := autographPrompt("이뫈우", style)
		for _, part := range []string{"plain upright", "closed corners", "low upturn into a right", "lower elbow", "flat crossbar with a single drop underneath"} {
			if !strings.Contains(prompt, part) {
				t.Errorf("%s lost %s", style, part)
			}
		}
		if strings.Count(prompt, "from ㅇ") != 2 || strings.Contains(prompt, "ㅁ") {
			t.Error("use two separate outside initials and only motion for the middle")
		}
		single := autographPrompt("으", style)
		if strings.Count(single, "from ㅇ") != 1 || strings.Contains(single, "Middle") || strings.Contains(single, "Exit") || !strings.Contains(single, "just this one letter") {
			t.Error("fabricated strokes for a single letter")
		}
	}
	for _, pair := range [][2]rune{{'관', '민'}, {'관', '과'}, {'관', '간'}, {'관', '완'}, {'완', '왈'}, {'이', '우'}, {'우', '오'}} {
		if motion(pair[0]) == motion(pair[1]) {
			t.Error("lost a distinguishing consonant, vowel or final")
		}
	}
}

func TestStrokePlanBoundaries(t *testing.T) {
	// Every modern Hangul lead and vowel has its own gesture.
	for final := range 28 {
		want := 19 * 21
		seen := make(map[string]bool)
		for i := range want {
			letter := '가' + rune(i*28+final)
			seen[motion(letter)] = true
		}
		if len(seen) != want {
			t.Error("missing lead or vowel gesture")
		}
	}
	for _, name := range []string{"뫄린", "Sora", "Mira Vale", "Mira-Vale", "Mi'ra빛Sol", strings.Repeat("힣", 24)} {
		plan := strokePlan(name, "neat")
		if strings.Contains(plan, name) || (strings.Contains(plan, "Middle from ") && strings.Contains(plan, "Exit from ")) || strings.Count(plan, "Middle ") > 1 {
			t.Error("unexpected lettering or extra anchors")
		}
		for _, r := range plan {
			if hangul(r) {
				t.Error("raw syllable in stroke plan")
			}
		}
	}
}

func TestShortVowelStem(t *testing.T) {
	for style := range styles {
		for _, name := range []string{"민", "뫄민루", "뫄루민솜"} {
			prompt := autographPrompt(name, style)
			for _, retired := range []string{"twice the body height", "No gaps between blocks", "Lift the connector high"} {
				if strings.Contains(prompt, retired) {
					t.Errorf("%s still directs a spike or forced join", style)
				}
			}
		}
		if !strings.Contains(autographPrompt("뫄민루", style), "plain upright level with the lead") {
			t.Errorf("%s lost the stem height constraint", style)
		}
	}
	if !strings.Contains(autographPrompt("뫄민루", "bold"), "low return") {
		t.Error("missing lower sweep")
	}
}

func TestMiddleStroke(t *testing.T) {
	for _, tc := range []struct {
		name, shape, vowel string
	}{
		{"뮤민루", "closed corners", "plain upright"},
		{"뮤관루", "open underneath", "right-ticked stem"},
		{"뮤르민루", "closed corners", "plain upright"},
		{"뮤르관루", "open underneath", "right-ticked stem"},
	} {
		_, join, _ := strings.Cut(strokePlan(tc.name, "neat"), "Middle ")
		join, _, _ = strings.Cut(join, "Exit ")
		for _, hint := range []string{tc.shape, tc.vowel, "lower elbow"} {
			if !strings.Contains(join, hint) {
				t.Errorf("missing middle cue %q", hint)
			}
		}
	}
}

func TestLowReturnAnchoredToLetter(t *testing.T) {
	for _, name := range []string{"뮤민루", "뮤관루", "리민민", "A-민"} {
		prompt := autographPrompt(name, "bold")
		if strings.Count(prompt, "sweep to the right") != 1 || !strings.Contains(prompt, "extend the lower elbow") {
			t.Error("expected one sweep from the chosen foot")
		}
		for _, style := range []string{"neat", "cute"} {
			if strings.Contains(autographPrompt(name, style), "extend the lower elbow") {
				t.Error("sweep leaked into another style")
			}
		}
	}
	for _, name := range []string{"뮤미루", "뮤말루", "Mira Vale"} {
		if strings.Contains(autographPrompt(name, "bold"), "extend the lower elbow") {
			t.Error("invented a final consonant")
		}
	}
}

func TestSweepPosition(t *testing.T) {
	for _, tc := range []struct{ name, point string }{
		{"민", "the lower elbow at the entry"},
		{"뮤민", "the lower elbow at the exit"},
		{"민민민", "the lower elbow at the middle"},
		{"뮤말루", "the bottom edge of the folded foot at the middle"},
		{"뮤미루", "the horizontal bar at the exit"},
		{"뮤르민루", "the lower elbow at the middle"},
		{"Mira Vale", "an existing low stroke"},
	} {
		if !strings.Contains(strokePlan(tc.name, "bold"), "extend "+tc.point) {
			t.Errorf("missing sweep at %s", tc.point)
		}
	}
}

func TestOpenCornerAndVowel(t *testing.T) {
	for _, r := range []rune{'가', '과', '관', '완', '민'} {
		if strings.Contains(motion(r), "below the corner") != (r == '과' || r == '관') {
			t.Error("incorrect corner placement for vowel")
		}
	}
	for _, name := range []string{"Mi-관", "관A모", "M관L", "관"} {
		if strings.Contains(strokePlan(name, "bold"), "focus on the middle and exit") {
			t.Error("three-part Korean layout applied outside its scope")
		}
	}
}

func TestCornerUsesSecondInitial(t *testing.T) {
	for _, name := range []string{"뮤관루", "뮤괘루", "뮤괴루", "뮤권루", "뮤궤루", "뮤귀루"} {
		plan := strokePlan(name, "bold")
		if !strings.Contains(plan, "Middle from ㄱ") || !strings.Contains(plan, "Entry from ㅁ") || strings.Contains(plan, "ㄹ") {
			t.Error("use the second initial to retain an open corner")
		}
	}
	for _, name := range []string{"뮤관-루", "뮤관A", "뮤민루"} {
		if strings.Contains(strokePlan(name, "bold"), "Middle from ㄱ") {
			t.Error("do not displace a word or script boundary")
		}
	}
}

// Preferences from reviewed reference signatures: one long line and one
// optional small mark in every style, with the bold line grown from a stroke.
func TestLongLineAndSmallMark(t *testing.T) {
	for _, name := range []string{"라온별", "Mira Vale", "별"} {
		for style := range styles {
			prompt := autographPrompt(name, style)
			if strings.Count(prompt, "long line") != 1 && strings.Count(prompt, "long, thin line") != 1 {
				t.Errorf("%s %s: want exactly one long line", name, style)
			}
			if (style == "bold") != strings.Contains(prompt, "For the one long line, extend") || (style == "bold") == strings.Contains(prompt, "long, thin line") {
				t.Errorf("%s %s: bold extends a stroke, others draw a separate line", name, style)
			}
			if !strings.Contains(prompt, "one small mark") || !strings.Contains(prompt, "first letter clearly larger") {
				t.Errorf("%s %s: missing reference traits", name, style)
			}
			for _, retired := range []string{"separate underlines", "hearts, stars, faces"} {
				if strings.Contains(prompt, retired) {
					t.Errorf("%s %s: still bans %q", name, style, retired)
				}
			}
		}
	}
}
