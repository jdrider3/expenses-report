package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestGuard(t *testing.T) {
	h, _ := newServer(t)
	const host, ct = "127.0.0.1:8080", "application/json"
	body := `{"year":2026,"month":5}`

	tests := []struct {
		name, method, host, origin, contentType string
		want                                    int
	}{
		{"local read", "GET", host, "", "", 200},
		{"localhost name", "GET", "localhost:8080", "", "", 200},
		{"ipv6 loopback", "GET", "[::1]:8080", "", "", 200},
		{"rebinding host", "GET", "evil.example:8080", "", "", 403},
		{"lookalike host", "GET", "127.0.0.1.evil.example", "", "", 403},
		{"userinfo host", "GET", "evil.example@127.0.0.1", "", "", 403},
		{"empty host", "GET", "", "", "", 403},
		{"foreign origin", "POST", host, "https://evil.example", ct, 403},
		{"null origin", "POST", host, "null", ct, 403},
		{"other local port", "POST", host, "http://localhost:9999", ct, 403},
		{"simple cross-site post", "POST", host, "", "text/plain", 415},
		{"missing content type", "POST", host, "", "", 415},
		{"put needs json", "PUT", host, "", "text/plain", 415},
		{"vite dev origin", "POST", host, "http://localhost:5173", ct + "; charset=utf-8", 201},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest(tc.method, "/api/boards/1/months", strings.NewReader(body))
			r.Host = tc.host
			if tc.origin != "" {
				r.Header.Set("Origin", tc.origin)
			}
			if tc.contentType != "" {
				r.Header.Set("Content-Type", tc.contentType)
			}
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != tc.want {
				t.Fatalf("status %d want %d (%s)", w.Code, tc.want, w.Body)
			}
			if tc.want >= http.StatusBadRequest && !strings.Contains(w.Body.String(), `"error"`) {
				t.Fatalf("missing error body: %s", w.Body)
			}
		})
	}
}

// The temporary passwords and everything financial must not stay in a browser or proxy cache.
func TestEveryAnswerIsMarkedUncacheable(t *testing.T) {
	h, _ := newServer(t)
	for name, tc := range map[string]struct{ method, host, body string }{
		"read":               {"GET", "127.0.0.1:8080", ""},
		"write":              {"POST", "127.0.0.1:8080", `{"year":2026,"month":5}`},
		"refused host":       {"GET", "evil.example", ""},
		"unknown route":      {"GET", "127.0.0.1:8080", ""},
		"refused media type": {"POST", "127.0.0.1:8080", ""},
	} {
		path := "/api/boards/1/months"
		if name == "unknown route" {
			path = "/api/nope"
		}
		r := httptest.NewRequest(tc.method, path, strings.NewReader(tc.body))
		r.Host = tc.host
		if tc.body != "" {
			r.Header.Set("Content-Type", "application/json")
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if got := w.Header().Get("Cache-Control"); got != "no-store" {
			t.Errorf("%s (%d): Cache-Control = %q, want no-store", name, w.Code, got)
		}
	}
}

func TestTheTemporaryPasswordResponseIsUncacheable(t *testing.T) {
	f := newAuthFixture(t)
	adm := admin(t, f)
	for _, c := range [][3]string{
		{"POST", "/api/admin/users", `{"username":"cris","email":"c@example.com","role":"user"}`},
		{"POST", "/api/admin/users/2/password", `{}`},
	} {
		w := f.call(t, c[0], c[1], c[2], adm)
		if w.Code >= 300 || w.Header().Get("Cache-Control") != "no-store" {
			t.Errorf("%s %s: %d Cache-Control %q", c[0], c[1], w.Code, w.Header().Get("Cache-Control"))
		}
	}
}
