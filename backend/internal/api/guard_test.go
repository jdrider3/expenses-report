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
			r := httptest.NewRequest(tc.method, "/api/months", strings.NewReader(body))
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
