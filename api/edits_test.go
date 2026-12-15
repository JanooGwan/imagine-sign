package main

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func guidedPost(s *app, i input) *httptest.ResponseRecorder {
	i.Guide = true
	return post(s, i, clientID, origin)
}

func TestGuidedEdits(t *testing.T) {
	for _, tc := range []struct {
		result   string
		status   int
		fallback bool
	}{
		{"match", 200, false}, {"changed", 200, true}, {"missing tick", 200, true}, {"missing right tick", 200, true}, {"failure", 502, false},
	} {
		t.Run(tc.result, func(t *testing.T) {
			s := setup(t)
			enable(t, s, "OPENAI_IMAGE_MODEL=gpt-image-2.6-sunburst")
			i := sample()
			i.Name = "피관우"
			g := layout(i.Name, i.Style)
			original := g.png()
			answer := original
			switch tc.result {
			case "changed":
				answer = layout("뮤건로", "neat").png()
			case "missing tick", "missing right tick":
				anchor := g.anchors[0]
				if tc.result == "missing right tick" {
					anchor = g.anchors[1]
				}
				for j, path := range g.paths {
					if path[0] == anchor || path[len(path)-1] == anchor {
						g.paths = append(g.paths[:j], g.paths[j+1:]...)
						break
					}
				}
				answer = g.png()
			}
			calls := make(chan bool, 4)
			fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls <- true
				if r.URL.Path != "/v1/images/edits" || r.Method != "POST" || r.Header.Get("Authorization") != "Bearer fake-key" || r.ParseMultipartForm(1<<20) != nil {
					t.Error("edit contract")
					w.WriteHeader(400)
					return
				}
				f, header, err := r.FormFile("image[]")
				if err != nil {
					t.Error("missing guide")
					w.WriteHeader(400)
					return
				}
				defer f.Close()
				var guide bytes.Buffer
				guide.ReadFrom(f)
				if !bytes.Equal(guide.Bytes(), original) || header.Filename != "guide.png" || header.Header.Get("Content-Type") != "image/png" || len(r.MultipartForm.File) != 1 || len(r.MultipartForm.Value) != 6 || r.FormValue("model") != "gpt-image-2.6-sunburst" || r.FormValue("size") != "1536x1024" || r.FormValue("n") != "1" || r.FormValue("output_format") != "png" || r.FormValue("quality") != "medium" {
					t.Error("incorrect guide or options")
				}
				p := r.FormValue("prompt")
				if !strings.Contains(p, "pressure") || strings.Contains(p, i.Name) || strings.Contains(p, "Lift before") || strings.Contains(p, i.RequestID) {
					t.Error("unsafe or conflicting instructions")
				}
				if tc.result == "failure" {
					w.WriteHeader(403)
					return
				}
				fmt.Fprintf(w, `{"data":[{"b64_json":"%s"}]}`, base64.StdEncoding.EncodeToString(answer))
			}))
			defer fake.Close()
			s.generate = openAI(fake.URL + "/v1/images/generations")
			w := guidedPost(s, i)
			check(t, w, tc.status)
			if len(calls) != 1 {
				t.Fatal("expected one provider request")
			}
			if tc.fallback != (w.Header().Get("X-SignPen-Result") == "guide") {
				t.Fatal("unexpected result source")
			}
			if tc.fallback {
				expected, err := inkPNG(original)
				if err != nil || !bytes.Equal(w.Body.Bytes(), expected) {
					t.Fatal("not the original guide")
				}
			}
			check(t, guidedPost(s, i), 409)
			if len(calls) != 1 {
				t.Fatal("replayed paid request")
			}
		})
	}
}
func TestGuideRejectsUnsupportedBeforeQuota(t *testing.T) {
	s := setup(t)
	enable(t, s, "")
	i := sample()
	for _, name := range []string{"뮤로뮈라루", "뮤 루", "A", "루Q"} {
		i.Name = name
		check(t, guidedPost(s, i), 400)
	}
	if !strings.Contains(get(s, "/api/quota").Body.String(), `"remaining":2`) {
		t.Fatal("lost quota")
	}
}
