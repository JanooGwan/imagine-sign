// SignPen serves the static notebook and an optional same-origin image API.
package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"io"
	"log"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

type input struct {
	Name      string `json:"name"`
	Style     string `json:"style"`
	Day       string `json:"day"`
	RequestID string `json:"requestId"`
	Provider  string `json:"provider"`
}
type config struct {
	provider, key, model string
	personal, total      int
}
type generator func(context.Context, config, input) ([]byte, error)
type app struct {
	env, state, origin string
	generate           generator
	mu                 sync.Mutex
	busy               sync.Mutex
}

func newApp(env, state, origin string) *app {
	return &app{env: env, state: state, origin: origin, generate: route(map[string]generator{
		"openai": openAI("https://api.openai.com/v1/images/generations"),
		"gemini": gemini("https://generativelanguage.googleapis.com/v1beta/interactions"),
		"claude": claude("https://api.anthropic.com/v1/messages"),
	})}
}

var kst = time.FixedZone("KST", 9*3600)

func today(t time.Time) string { return t.In(kst).Format(time.DateOnly) }

var uuid = regexp.MustCompile(`^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$`)
var namePattern = regexp.MustCompile(`^[A-Za-z가-힣]+([ '-][A-Za-z가-힣]+)*$`)

// Re-read a single server-only file. No shell evaluation or client-side env injection.
func settings(path string) (config, bool) {
	c := config{personal: 2, total: 10}
	data, err := os.ReadFile(path)
	if err != nil {
		return c, false
	}
	values := make(map[string]string)
	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			return c, false
		}
		v = strings.Trim(strings.TrimSpace(v), "'\"")
		k = strings.TrimSpace(k)
		values[k] = v
		switch k {
		case "GLOBAL_DAILY_LIMIT":
			c.total, _ = strconv.Atoi(v)
		case "CLIENT_DAILY_LIMIT":
			c.personal, _ = strconv.Atoi(v)
		}
	}
	return c, c.choose(values) && c.personal > 0 && c.total > 0 && c.total <= 10000
}

type ledger struct {
	Day      string
	Salt     []byte
	Clients  map[string]int
	Requests map[string]bool
}

func (s *app) reserve(c config, id string, i input, day string) (int, string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var l ledger
	b, err := os.ReadFile(s.state)
	if err == nil {
		if json.Unmarshal(b, &l) != nil || len(l.Salt) != 32 || l.Clients == nil || l.Requests == nil {
			return 0, "UNAVAILABLE"
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return 0, "UNAVAILABLE"
	}
	if l.Day != day {
		l = ledger{day, make([]byte, 32), map[string]int{}, map[string]bool{}}
		rand.Read(l.Salt)
	}
	digest := func(key string) string {
		h := hmac.New(sha256.New, l.Salt)
		h.Write([]byte(key))
		return hex.EncodeToString(h.Sum(nil))
	}
	client := digest("client:" + id)
	left := max(0, min(c.personal-l.Clients[client], c.total-len(l.Requests)))
	if i.RequestID == "" {
		return left, ""
	}
	if i.Day != day {
		return left, "DAY_CHANGED"
	}
	req := digest("request:" + i.RequestID)
	if l.Requests[req] {
		return left, "DUPLICATE"
	}
	if left == 0 {
		return 0, "LIMIT"
	}
	l.Clients[client]++
	l.Requests[req] = true
	// This deployment has a single live writer. Reserve before contacting the provider.
	buf, _ := json.Marshal(l)
	tmp := s.state + ".tmp"
	if os.WriteFile(tmp, buf, 0600) != nil || os.Rename(tmp, s.state) != nil {
		return 0, "UNAVAILABLE"
	}
	return left - 1, ""
}
func fail(w http.ResponseWriter, status int, code string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{"code": code})
}
func (s *app) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	id := r.Header.Get("X-SignPen-Client")
	if !uuid.MatchString(id) {
		fail(w, 400, "INVALID")
		return
	}
	c, on := settings(s.env)
	if !on {
		fail(w, 503, "UNAVAILABLE")
		return
	}
	now := time.Now().In(kst)
	day := today(now)
	if r.Method == "GET" && r.URL.Path == "/api/quota" {
		left, code := s.reserve(c, id, input{}, day)
		if code != "" {
			fail(w, 503, code)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		reset := time.Date(now.Year(), now.Month(), now.Day()+1, 0, 0, 0, 0, kst).UTC()
		json.NewEncoder(w).Encode(map[string]any{"remaining": left, "day": day, "resetAt": reset, "provider": c.provider})
		return
	}
	if r.Method != "POST" || r.URL.Path != "/api/signatures" {
		fail(w, 404, "NOT_FOUND")
		return
	}
	if r.Header.Get("Origin") != s.origin || s.origin == "" {
		fail(w, 403, "ORIGIN")
		return
	}
	media, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if media != "application/json" {
		fail(w, 400, "INVALID")
		return
	}
	var i input
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048))
	dec.DisallowUnknownFields()
	err := dec.Decode(&i)
	if err == nil {
		err = dec.Decode(new(any))
		if err == io.EOF {
			err = nil
		} else if err == nil {
			err = errors.New("extra JSON")
		}
	}
	var tooBig *http.MaxBytesError
	if errors.As(err, &tooBig) {
		fail(w, 413, "TOO_LARGE")
		return
	}
	if err != nil || !uuid.MatchString(i.RequestID) || !namePattern.MatchString(i.Name) || len([]rune(i.Name)) > 24 || styles[i.Style] == "" {
		fail(w, 400, "INVALID")
		return
	}
	// Consent names one company. Pages loaded before this field only named OpenAI.
	if i.Provider == "" {
		i.Provider = defaultProvider
	}
	if i.Provider != c.provider {
		fail(w, 409, "PROVIDER_CHANGED")
		return
	}
	if !s.busy.TryLock() {
		fail(w, 429, "BUSY")
		return
	}
	defer s.busy.Unlock()
	left, code := s.reserve(c, id, i, today(time.Now()))
	if code != "" {
		status := map[string]int{"UNAVAILABLE": 503, "DUPLICATE": 409, "DAY_CHANGED": 409, "LIMIT": 429}
		fail(w, status[code], code)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 120*time.Second)
	defer cancel()
	data, err := s.generate(ctx, c, i)
	if errors.Is(err, context.DeadlineExceeded) {
		fail(w, 504, "TIMEOUT")
		return
	}
	if err != nil {
		fail(w, 502, "PROVIDER")
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("X-SignPen-Remaining", strconv.Itoa(left))
	w.Write(data)
}

func router(s *app, web string) http.Handler {
	mux := http.NewServeMux()
	mux.Handle("/api/", s)
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, "ok\n") })
	files := http.FileServer(http.Dir(web))
	for _, prefix := range []string{"/assets/", "/fonts/", "/signpen.svg"} {
		mux.Handle("GET "+prefix, files)
	}
	for _, page := range []string{"/{$}", "/ko", "/en", "/ko/{$}", "/en/{$}", "/index.html"} {
		mux.HandleFunc("GET "+page, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-cache")
			http.ServeFile(w, r, filepath.Join(web, "index.html"))
		})
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
		mux.ServeHTTP(w, r)
	})
}
func main() {
	addr := flag.String("listen", "127.0.0.1:8787", "listen address")
	web := flag.String("web", "../web/dist", "web root")
	env := flag.String("env", "../.env", "server settings file")
	state := flag.String("state", "../.signpen-quota.json", "quota ledger")
	site := flag.String("origin", "http://localhost:8787", "allowed browser origin")
	flag.Parse()
	server := http.Server{Addr: *addr, Handler: router(newApp(*env, *state, *site), *web), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 140 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 16384, ErrorLog: log.New(io.Discard, "", 0)}
	log.Fatal(server.ListenAndServe())
}
