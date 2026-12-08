package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// raw sends a request with full control over Host, Origin and extra headers.
func (f *authFixture) raw(t *testing.T, method, path, body, host, origin string, hdr map[string]string) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	r.Host = host
	r.RemoteAddr = "192.0.2.1:5555"
	if body != "" {
		r.Header.Set("Content-Type", "application/json")
	}
	if origin != "" {
		r.Header.Set("Origin", origin)
	}
	for k, v := range hdr {
		r.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	f.h.ServeHTTP(w, r)
	return w
}

const badLogin = `{"username":"nobody","password":"not-a-password"}`

func TestAPublicBaseURLAcceptsOnlyItsOwnHostAndOrigin(t *testing.T) {
	for _, base := range []string{"https://finanzas.example.com", "https://finanzas.example.com/"} {
		f := newAuthFixture(t)
		f.a.BaseURL = base
		const site = "finanzas.example.com"
		hosts := map[string]int{
			site:                         200,
			"FINANZAS.Example.com":       200,
			"127.0.0.1:8080":             403, // loopback is a development convenience, not a public host
			"localhost:5173":             403,
			"evil.example":               403,
			site + ":8443":               403, // another port is another site
			"finanzas.example.com.evil.": 403,
			"":                           403,
		}
		for host, want := range hosts {
			if w := f.raw(t, "GET", "/api/auth/config", "", host, "", nil); w.Code != want {
				t.Errorf("%s: Host %q: %d, want %d", base, host, w.Code, want)
			}
		}
		origins := map[string]int{
			"https://finanzas.example.com": 401, // passes the guard; the login itself fails
			"":                             401, // not a browser: no Origin to check
			"http://localhost:5173":        403, // the development origins stop applying in production
			"http://127.0.0.1:5173":        403,
			"https://evil.example":         403,
			"http://finanzas.example.com":  403, // wrong scheme
			"null":                         403,
		}
		for origin, want := range origins {
			if w := f.raw(t, "POST", "/api/auth/login", badLogin, site, origin, nil); w.Code != want {
				t.Errorf("%s: Origin %q: %d, want %d", base, origin, w.Code, want)
			}
		}
	}
}

func TestAPublicBaseURLWithAPortNeedsThatPort(t *testing.T) {
	f := newAuthFixture(t)
	f.a.BaseURL = "https://finanzas.example.com:8443"
	if w := f.raw(t, "GET", "/api/auth/config", "", "finanzas.example.com:8443", "", nil); w.Code != 200 {
		t.Errorf("with the port: %d", w.Code)
	}
	if w := f.raw(t, "GET", "/api/auth/config", "", "finanzas.example.com", "", nil); w.Code != 403 {
		t.Errorf("without the port: %d", w.Code)
	}
	if w := f.raw(t, "POST", "/api/auth/login", badLogin, "finanzas.example.com:8443", "https://finanzas.example.com:8443", nil); w.Code != 401 {
		t.Errorf("origin with the port: %d", w.Code)
	}
}

func TestALocalOrMissingBaseURLKeepsTheDevelopmentRules(t *testing.T) {
	for _, base := range []string{"", "http://localhost:5173", "http://127.0.0.1:8080", "not a url"} {
		f := newAuthFixture(t)
		f.a.BaseURL = base
		for host, want := range map[string]int{"127.0.0.1:8080": 200, "localhost:8080": 200, "[::1]:8080": 200, "finanzas.example.com": 403, "evil.example": 403} {
			if w := f.raw(t, "GET", "/api/auth/config", "", host, "", nil); w.Code != want {
				t.Errorf("BaseURL %q: Host %q: %d, want %d", base, host, w.Code, want)
			}
		}
		if w := f.raw(t, "POST", "/api/auth/login", badLogin, "127.0.0.1:8080", "http://localhost:5173", nil); w.Code != 401 {
			t.Errorf("BaseURL %q: the Vite origin: %d", base, w.Code)
		}
		if w := f.raw(t, "POST", "/api/auth/login", badLogin, "127.0.0.1:8080", "https://evil.example", nil); w.Code != 403 {
			t.Errorf("BaseURL %q: a foreign origin: %d", base, w.Code)
		}
	}
}

func TestEveryAnswerCarriesTheSecurityHeaders(t *testing.T) {
	want := map[string]string{
		"X-Content-Type-Options":       "nosniff",
		"Content-Security-Policy":      "default-src 'none'; frame-ancestors 'none'",
		"Referrer-Policy":              "no-referrer",
		"Cross-Origin-Resource-Policy": "same-origin",
		"Cache-Control":                "no-store",
	}
	f := newAuthFixture(t)
	f.a.BaseURL = "https://finanzas.example.com"
	for name, w := range map[string]*httptest.ResponseRecorder{
		"ok":             f.raw(t, "GET", "/api/auth/config", "", "finanzas.example.com", "", nil),
		"refused host":   f.raw(t, "GET", "/api/auth/config", "", "evil.example", "", nil),
		"refused origin": f.raw(t, "POST", "/api/auth/login", badLogin, "finanzas.example.com", "https://evil.example", nil),
		"unknown route":  f.raw(t, "GET", "/api/nope", "", "finanzas.example.com", "", nil),
		"unauthorized":   f.raw(t, "GET", "/api/boards/1/months", "", "finanzas.example.com", "", nil),
	} {
		for h, v := range want {
			if got := w.Header().Get(h); got != v {
				t.Errorf("%s (%d): %s = %q, want %q", name, w.Code, h, got, v)
			}
		}
	}
}

func TestHSTSOnlyWhenTheSiteIsServedOverHTTPS(t *testing.T) {
	f := newAuthFixture(t)
	for base, want := range map[string]string{
		"https://finanzas.example.com": "max-age=31536000; includeSubDomains",
		"http://localhost:5173":        "",
		"":                             "",
	} {
		f.a.BaseURL = base
		host := "127.0.0.1:8080"
		if strings.HasPrefix(base, "https://") {
			host = "finanzas.example.com"
		}
		if got := f.raw(t, "GET", "/api/auth/config", "", host, "", nil).Header().Get("Strict-Transport-Security"); got != want {
			t.Errorf("BaseURL %q: Strict-Transport-Security = %q, want %q", base, got, want)
		}
	}
}

func TestPatchWithoutJSONIsStillRefusedInPublicMode(t *testing.T) {
	f := newAuthFixture(t)
	f.a.BaseURL = "https://finanzas.example.com"
	r := httptest.NewRequest("PATCH", "/api/admin/users/2", strings.NewReader(`{"active":false}`))
	r.Host = "finanzas.example.com"
	r.Header.Set("Content-Type", "text/plain")
	w := httptest.NewRecorder()
	f.h.ServeHTTP(w, r)
	if w.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("%d", w.Code)
	}
}

func TestHealthzAnswersForMonitorsWhateverTheHostWithoutLeakingAnything(t *testing.T) {
	f := newAuthFixture(t)
	f.a.BaseURL = "https://finanzas.example.com" // a load balancer or monitor calls with the instance address, not the site name
	for _, host := range []string{"10.0.0.5:8080", "127.0.0.1:8080", "finanzas.example.com", ""} {
		w := f.raw(t, "GET", "/healthz", "", host, "", nil)
		if w.Code != http.StatusOK || strings.TrimSpace(w.Body.String()) != `{"status":"ok"}` {
			t.Errorf("Host %q: %d %s", host, w.Code, w.Body)
		}
	}
	w := f.raw(t, "GET", "/healthz", "", "10.0.0.5:8080", "", nil)
	if w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Errorf("the security headers must be there too: %v", w.Header())
	}
	if len(w.Result().Cookies()) != 0 {
		t.Error("a health check must not set cookies")
	}
}

func TestHealthzSaysUnavailableWhenTheDatabaseIsGone(t *testing.T) {
	f := newAuthFixture(t)
	f.s.DB.Close()
	w := f.raw(t, "GET", "/healthz", "", "127.0.0.1:8080", "", nil)
	if w.Code != http.StatusServiceUnavailable || strings.TrimSpace(w.Body.String()) != `{"status":"unavailable"}` {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if strings.Contains(strings.ToLower(w.Body.String()), "sql") || strings.Contains(w.Body.String(), "closed") {
		t.Fatalf("the reason stays in the log, not in the answer: %s", w.Body)
	}
}

func TestHealthzOnlyAnswersReads(t *testing.T) {
	f := newAuthFixture(t)
	for _, m := range []string{"POST", "PUT", "DELETE", "PATCH"} {
		if w := f.raw(t, m, "/healthz", "{}", "127.0.0.1:8080", "", nil); w.Code != http.StatusMethodNotAllowed {
			t.Errorf("%s /healthz: %d", m, w.Code)
		}
	}
	if w := f.raw(t, "HEAD", "/healthz", "", "127.0.0.1:8080", "", nil); w.Code != http.StatusOK {
		t.Errorf("HEAD /healthz: %d", w.Code)
	}
}
