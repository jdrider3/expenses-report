package api

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"finanzas/internal/signin"
	"finanzas/internal/store"
)

// fakeGoogle stands in for the Google client and records what the server hands it.
type fakeGoogle struct {
	authErr  error
	identity signin.Identity
	exchErr  error

	state, nonce, verifier string // given to AuthURL
	code, gotVerifier      string // given to Exchange
	gotNonce               string
	exchanges              int
}

func (g *fakeGoogle) AuthURL(_ context.Context, state, nonce, verifier string) (string, error) {
	if g.authErr != nil {
		return "", g.authErr
	}
	g.state, g.nonce, g.verifier = state, nonce, verifier
	return "https://accounts.example/auth?state=" + url.QueryEscape(state), nil
}

func (g *fakeGoogle) Exchange(_ context.Context, code, verifier, nonce string) (signin.Identity, error) {
	g.exchanges++
	g.code, g.gotVerifier, g.gotNonce = code, verifier, nonce
	return g.identity, g.exchErr
}

const (
	oidcCookieName = "finanzas_oidc"
	failedRedirect = "/?google=failed"
)

func newGoogleFixture(t *testing.T) (*authFixture, *fakeGoogle) {
	t.Helper()
	f := newAuthFixture(t)
	g := &fakeGoogle{identity: signin.Identity{EmailTrusted: true, Subject: "google-sub-ana", Email: "ana@example.com"}}
	f.a.Google = g
	return f, g
}

// start begins a sign-in and returns the flow cookie the browser would keep.
func (f *authFixture) startGoogle(t *testing.T) *http.Cookie {
	t.Helper()
	w := f.call(t, "GET", "/api/auth/google/start", "", "")
	if w.Code != http.StatusFound {
		t.Fatalf("start: %d %s", w.Code, w.Body)
	}
	for _, c := range w.Result().Cookies() {
		if strings.HasSuffix(c.Name, oidcCookieName) {
			return c
		}
	}
	t.Fatal("start set no flow cookie")
	return nil
}

func (f *authFixture) callback(t *testing.T, query string, flow *http.Cookie, remote string) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest("GET", "/api/auth/google/callback?"+query, nil)
	r.Host = "127.0.0.1:8080"
	r.RemoteAddr = remote
	if flow != nil {
		r.AddCookie(&http.Cookie{Name: flow.Name, Value: flow.Value})
	}
	w := httptest.NewRecorder()
	f.h.ServeHTTP(w, r)
	return w
}

func hasCookie(w *httptest.ResponseRecorder, name string) bool {
	for _, c := range w.Result().Cookies() {
		if strings.HasSuffix(c.Name, name) && c.MaxAge >= 0 && c.Value != "" {
			return true
		}
	}
	return false
}

func TestGoogleSignInIsOffUnlessConfigured(t *testing.T) {
	f := newAuthFixture(t)
	for _, path := range []string{"/api/auth/google/start", "/api/auth/google/callback?state=x&code=y"} {
		if w := f.call(t, "GET", path, "", ""); w.Code != http.StatusNotFound {
			t.Errorf("%s without Google configured: %d", path, w.Code)
		}
	}
	if w := f.call(t, "GET", "/api/auth/config", "", ""); !strings.Contains(w.Body.String(), `"google":false`) {
		t.Fatalf("config: %s", w.Body)
	}
	f.a.Google = &fakeGoogle{}
	if w := f.call(t, "GET", "/api/auth/config", "", ""); !strings.Contains(w.Body.String(), `"google":true`) || !strings.Contains(w.Body.String(), `"password":true`) {
		t.Fatalf("config once configured: %s", w.Body)
	}
}

func TestStartSendsTheBrowserToGoogleWithAFreshHardenedFlowCookie(t *testing.T) {
	f, g := newGoogleFixture(t)
	w := f.call(t, "GET", "/api/auth/google/start", "", "")
	if w.Code != http.StatusFound || !strings.HasPrefix(w.Header().Get("Location"), "https://accounts.example/auth?state=") {
		t.Fatalf("start: %d %q", w.Code, w.Header().Get("Location"))
	}
	var flow *http.Cookie
	for _, c := range w.Result().Cookies() {
		if c.Name == oidcCookieName {
			flow = c
		}
	}
	if flow == nil || !flow.HttpOnly || flow.SameSite != http.SameSiteLaxMode || flow.Path != "/api/auth/google" || flow.MaxAge != 600 || flow.Secure {
		t.Fatalf("flow cookie = %+v", flow)
	}
	if g.state == "" || g.nonce == "" || g.verifier == "" || g.state == g.nonce || g.nonce == g.verifier {
		t.Fatalf("state %q nonce %q verifier %q must be three different random values", g.state, g.nonce, g.verifier)
	}
	if strings.Contains(w.Header().Get("Location"), g.verifier) || strings.Contains(w.Header().Get("Location"), g.nonce) {
		t.Fatal("only the state may travel in the URL here; the verifier and nonce stay server-side or in the cookie")
	}

	first := g.state
	f.call(t, "GET", "/api/auth/google/start", "", "")
	if g.state == first {
		t.Fatal("every sign-in needs a new state")
	}

	f.a.SecureCookies = true
	if c := f.startGoogle(t); !c.Secure {
		t.Fatal("the flow cookie must be Secure over https")
	}
}

func TestStartFailsGracefullyWhenGoogleCannotBeReached(t *testing.T) {
	f, g := newGoogleFixture(t)
	g.authErr = errors.New("discovery failed")
	w := f.call(t, "GET", "/api/auth/google/start", "", "")
	if w.Code != http.StatusFound || w.Header().Get("Location") != failedRedirect || hasCookie(w, oidcCookieName) {
		t.Fatalf("start with Google down: %d %q", w.Code, w.Header().Get("Location"))
	}
}

func TestCallbackSignsInAnAllowedAccount(t *testing.T) {
	f, g := newGoogleFixture(t)
	flow := f.startGoogle(t)

	w := f.callback(t, "state="+url.QueryEscape(g.state)+"&code=the-code", flow, "192.0.2.1:1")
	if w.Code != http.StatusFound || w.Header().Get("Location") != "/" {
		t.Fatalf("callback: %d %q %s", w.Code, w.Header().Get("Location"), w.Body)
	}
	if g.code != "the-code" || g.gotVerifier != g.verifier || g.gotNonce != g.nonce {
		t.Fatalf("Exchange got code %q verifier %q nonce %q, want the code and the values handed out at start", g.code, g.gotVerifier, g.gotNonce)
	}
	c := sessionOf(t, w)
	if !c.HttpOnly || c.SameSite != http.SameSiteLaxMode || c.MaxAge != 30*24*3600 {
		t.Fatalf("session cookie = %+v", c)
	}
	if me := f.call(t, "GET", "/api/auth/me", "", c.Value); me.Code != 200 || decodeBody[store.User](t, me).Username != "ana" {
		t.Fatalf("me with the new session: %d %s", me.Code, me.Body)
	}
	if hasCookie(w, oidcCookieName) {
		t.Fatal("the flow cookie is single use and must be cleared")
	}
	// The identity is now linked: Google may report another email and the same person still gets in.
	g.identity.Email = "renamed@example.com"
	flow = f.startGoogle(t)
	if w := f.callback(t, "state="+url.QueryEscape(g.state)+"&code=c2", flow, "192.0.2.1:1"); w.Header().Get("Location") != "/" {
		t.Fatalf("second sign-in: %q", w.Header().Get("Location"))
	}
}

func TestCallbackWorksForAnAccountWithoutAPassword(t *testing.T) {
	f, g := newGoogleFixture(t)
	g.identity = signin.Identity{EmailTrusted: true, Subject: "sub-g", Email: "g@example.com"}
	flow := f.startGoogle(t)
	w := f.callback(t, "state="+url.QueryEscape(g.state)+"&code=c", flow, "192.0.2.1:1")
	if w.Header().Get("Location") != "/" {
		t.Fatalf("Google-only account: %q", w.Header().Get("Location"))
	}
	if me := f.call(t, "GET", "/api/auth/me", "", sessionOf(t, w).Value); decodeBody[store.User](t, me).Username != "google-only" {
		t.Fatalf("me: %s", me.Body)
	}
}

func TestCallbackRefusesEverythingThatIsNotAFreshSignInOfAnAllowedAccount(t *testing.T) {
	no := false
	tests := []struct {
		name  string
		setup func(t *testing.T, f *authFixture, g *fakeGoogle)
		query func(g *fakeGoogle) string
		flow  func(real *http.Cookie) *http.Cookie
	}{
		{"no flow cookie", nil, okQuery, func(*http.Cookie) *http.Cookie { return nil }},
		{"state of another attempt", nil, func(*fakeGoogle) string { return "state=someone-elses&code=c" }, same},
		{"no state", nil, func(*fakeGoogle) string { return "code=c" }, same},
		{"no code", nil, func(g *fakeGoogle) string { return "state=" + url.QueryEscape(g.state) }, same},
		{"Google reported an error", nil, func(g *fakeGoogle) string { return "error=access_denied&state=" + url.QueryEscape(g.state) }, same},
		{"malformed cookie", nil, okQuery, func(c *http.Cookie) *http.Cookie { return &http.Cookie{Name: c.Name, Value: "garbage"} }},
		{"cookie with empty parts", nil, okQuery, func(c *http.Cookie) *http.Cookie { return &http.Cookie{Name: c.Name, Value: ".."} }},
		{"token verification fails", func(t *testing.T, f *authFixture, g *fakeGoogle) { g.exchErr = errors.New("bad token") }, okQuery, same},
		{"email not on the allowlist", func(t *testing.T, f *authFixture, g *fakeGoogle) {
			g.identity = signin.Identity{EmailTrusted: true, Subject: "s", Email: "stranger@example.com"}
		}, okQuery, same},
		{"account is inactive", func(t *testing.T, f *authFixture, g *fakeGoogle) {
			if err := f.s.UpdateUser(t.Context(), 2, store.UserUpdate{Active: &no}); err != nil {
				t.Fatal(err)
			}
		}, okQuery, same},
		{"another Google identity with an allowed email", func(t *testing.T, f *authFixture, g *fakeGoogle) {
			if _, err := f.s.DB.Exec(`UPDATE users SET google_sub='ana-original' WHERE id=2`); err != nil {
				t.Fatal(err)
			}
			g.identity = signin.Identity{EmailTrusted: true, Subject: "impostor", Email: "ana@example.com"}
		}, okQuery, same},
		{"admin", func(t *testing.T, f *authFixture, g *fakeGoogle) {
			if _, err := f.s.DB.Exec(`UPDATE users SET google_sub='admin-sub' WHERE id=1`); err != nil {
				t.Fatal(err)
			}
			g.identity = signin.Identity{EmailTrusted: true, Subject: "admin-sub", Email: "root@example.com"}
		}, okQuery, same},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			f, g := newGoogleFixture(t)
			if tc.setup != nil {
				tc.setup(t, f, g)
			}
			flow := f.startGoogle(t)
			w := f.callback(t, tc.query(g), tc.flow(flow), "192.0.2.1:1")
			if w.Code != http.StatusFound || w.Header().Get("Location") != failedRedirect {
				t.Fatalf("%d %q, want the generic failure redirect", w.Code, w.Header().Get("Location"))
			}
			if hasCookie(w, sessionCookie) {
				t.Fatal("a refused sign-in must not create a session")
			}
		})
	}
}

func okQuery(g *fakeGoogle) string     { return "state=" + url.QueryEscape(g.state) + "&code=c" }
func same(c *http.Cookie) *http.Cookie { return c }

func TestEveryRefusalLooksTheSameFromOutside(t *testing.T) {
	// Whether an email has an account must not be learnable by trying it.
	f, g := newGoogleFixture(t)
	var seen []string
	for _, email := range []string{"ana@example.com", "stranger@example.com"} {
		g.identity = signin.Identity{EmailTrusted: true, Subject: "sub-" + email, Email: email}
		g.exchErr = errors.New("x")
		flow := f.startGoogle(t)
		w := f.callback(t, okQuery(g), flow, "192.0.2.1:1")
		seen = append(seen, w.Header().Get("Location")+"|"+w.Body.String())
	}
	if seen[0] != seen[1] {
		t.Fatalf("different answers: %q vs %q", seen[0], seen[1])
	}
}

func TestCallbackAttemptsAreRateLimitedPerAddress(t *testing.T) {
	f, g := newGoogleFixture(t)
	g.exchErr = errors.New("bad")
	for i := 0; i < 25; i++ {
		flow := f.startGoogle(t)
		f.callback(t, okQuery(g), flow, "192.0.2.77:1")
	}
	g.exchErr = nil
	before := g.exchanges
	flow := f.startGoogle(t)
	w := f.callback(t, okQuery(g), flow, "192.0.2.77:1")
	if w.Header().Get("Location") != failedRedirect || g.exchanges != before {
		t.Fatalf("a flooding address must be refused before any work is done (exchanges %d -> %d, %q)", before, g.exchanges, w.Header().Get("Location"))
	}
	// Someone else is not affected.
	flow = f.startGoogle(t)
	if w := f.callback(t, okQuery(g), flow, "192.0.2.78:1"); w.Header().Get("Location") != "/" {
		t.Fatalf("another address: %q", w.Header().Get("Location"))
	}
}

func TestOverHTTPSTheFlowCookieIsAHostCookieToo(t *testing.T) {
	f, g := newGoogleFixture(t)
	f.a.SecureCookies = true
	flow := f.startGoogle(t)
	if flow.Name != "__Host-finanzas_oidc" || !flow.Secure || !flow.HttpOnly || flow.Path != "/" || flow.Domain != "" {
		t.Fatalf("flow cookie = %+v", flow)
	}
	// The whole sign-in still works with the prefixed names.
	w := f.callback(t, "state="+url.QueryEscape(g.state)+"&code=c", flow, "192.0.2.1:1")
	if w.Header().Get("Location") != "/" || sessionOf(t, w).Name != "__Host-finanzas_session" {
		t.Fatalf("callback: %d %q", w.Code, w.Header().Get("Location"))
	}
}
