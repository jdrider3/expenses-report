package api

import (
	"mime"
	"net"
	"net/http"
	"net/url"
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

// guard protects the unauthenticated API from other web pages open in the browser:
// the Host check stops DNS rebinding, and the Origin and Content-Type checks stop
// cross-site writes.
func guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Nothing the API says (temporary passwords, financial data) may stay in a browser or proxy cache.
		w.Header().Set("Cache-Control", "no-store")
		if !isLoopbackHost(r.Host) {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "host no permitido"})
			return
		}
		if o := r.Header.Get("Origin"); o != "" && o != "http://"+r.Host && !devOrigins[o] {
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
