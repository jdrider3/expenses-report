package api

import (
	"mime"
	"net"
	"net/http"
	"net/url"
	"strings"
)

// devOrigins are the frontend origins (Vite dev and preview) allowed to call the API.
var devOrigins = map[string]bool{
	"http://localhost:5173": true,
	"http://127.0.0.1:5173": true,
	"http://[::1]:5173":     true,
	"http://localhost:4173": true,
	"http://127.0.0.1:4173": true,
	"http://[::1]:4173":     true,
}

func isLoopbackHost(hostport string) bool {
	u, err := url.Parse("http://" + hostport)
	if err != nil || u.Host != hostport {
		return false
	}
	if u.Hostname() == "localhost" {
		return true
	}
	ip := net.ParseIP(u.Hostname())
	return ip != nil && ip.IsLoopback()
}

// publicBase is the address the app is served at when it is a real site (BASE_URL, not localhost), or nil while
// developing locally. A real site accepts only its own host and origin; local development accepts loopback.
func (a *API) publicBase() *url.URL {
	u, err := url.Parse(a.BaseURL)
	if err != nil || u.Host == "" {
		return nil
	}
	if h := u.Hostname(); h == "localhost" || h == "127.0.0.1" || h == "::1" {
		return nil
	}
	return u
}

func (a *API) hostAllowed(host string) bool {
	if b := a.publicBase(); b != nil {
		return strings.EqualFold(host, b.Host)
	}
	return isLoopbackHost(host)
}

func (a *API) originAllowed(origin, host string) bool {
	if b := a.publicBase(); b != nil {
		return strings.EqualFold(origin, b.Scheme+"://"+b.Host)
	}
	return origin == "http://"+host || devOrigins[origin]
}

// secureHeaders are sent with every answer. The API only speaks JSON, so the policy forbids loading or framing
// anything from it; HSTS is added only when the site is served over https (a browser must never remember it for http).
func (a *API) secureHeaders(h http.Header) {
	h.Set("Cache-Control", "no-store") // temporary passwords and financial data must not stay in any cache
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("Cross-Origin-Resource-Policy", "same-origin")
	if b := a.publicBase(); b != nil && b.Scheme == "https" {
		h.Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
	}
}

// guard protects the API from other web pages open in the browser: the Host check stops DNS rebinding, and the
// Origin and Content-Type checks stop cross-site writes.
func (a *API) guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		a.secureHeaders(w.Header())
		if !a.hostAllowed(r.Host) {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "host no permitido"})
			return
		}
		if o := r.Header.Get("Origin"); o != "" && !a.originAllowed(o, r.Host) {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "origen no permitido"})
			return
		}
		if r.Method == http.MethodPost || r.Method == http.MethodPut || r.Method == http.MethodPatch {
			ct, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
			if err != nil || ct != "application/json" {
				writeJSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": "se requiere application/json"})
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}
