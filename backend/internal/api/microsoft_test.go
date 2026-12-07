package api

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"finanzas/internal/signin"
)

func newMicrosoftFixture(t *testing.T) (*authFixture, *fakeGoogle) {
	t.Helper()
	f := newAuthFixture(t)
	m := &fakeGoogle{identity: signin.Identity{Subject: "ms-ana", Email: "ana@example.com", EmailTrusted: true}}
	f.a.Microsoft = m
	return f, m
}

func (f *authFixture) startMicrosoft(t *testing.T) *http.Cookie {
	t.Helper()
	w := f.call(t, "GET", "/api/auth/microsoft/start", "", "")
	for _, c := range w.Result().Cookies() {
		if c.Name == "finanzas_oidc_ms" {
			if c.Path != "/api/auth/microsoft" || !c.HttpOnly {
				t.Fatalf("flow cookie = %+v", c)
			}
			return c
		}
	}
	t.Fatalf("start set no flow cookie: %d %s", w.Code, w.Body)
	return nil
}

func (f *authFixture) finishMicrosoft(t *testing.T, m *fakeGoogle) (location string, signedIn bool) {
	t.Helper()
	flow := f.startMicrosoft(t)
	req := httptest.NewRequest("GET", "/api/auth/microsoft/callback?code=c&state="+url.QueryEscape(m.state), nil)
	req.Host = "127.0.0.1:8080"
	req.AddCookie(&http.Cookie{Name: flow.Name, Value: flow.Value})
	r := httptest.NewRecorder()
	f.h.ServeHTTP(r, req)
	return r.Header().Get("Location"), hasCookie(r, sessionCookie)
}

func TestMicrosoftSignsInAndAloneTurnsPasswordsOffForUsers(t *testing.T) {
	f, m := newMicrosoftFixture(t)
	config := f.call(t, "GET", "/api/auth/config", "", "").Body.String()
	if !strings.Contains(config, `"microsoft":true`) || !strings.Contains(config, `"google":false`) {
		t.Fatalf("config: %s", config)
	}
	if w := f.call(t, "GET", "/api/auth/google/start", "", ""); w.Code != http.StatusNotFound {
		t.Fatalf("google is not configured: %d", w.Code)
	}
	if f.a.usesPassword("user") || !f.a.usesPassword("admin") {
		t.Fatal("with Microsoft on, only the admin uses a password")
	}
	if loc, ok := f.finishMicrosoft(t, m); loc != "/" || !ok {
		t.Fatalf("callback: %q %v", loc, ok)
	}
}

func TestMicrosoftRefusesAnUntrustedEmail(t *testing.T) {
	f, m := newMicrosoftFixture(t)
	m.identity.EmailTrusted = false
	if loc, ok := f.finishMicrosoft(t, m); loc != "/?microsoft=failed" || ok {
		t.Fatalf("callback: %q %v", loc, ok)
	}
}

func TestMicrosoftSignupSharesTheLimit(t *testing.T) {
	f, m := newMicrosoftFixture(t)
	f.a.MaxUsers = 100
	if got := f.call(t, "GET", "/api/auth/config", "", "").Body.String(); !strings.Contains(got, `"signup":"open"`) {
		t.Fatalf("config: %s", got)
	}
	m.identity = signin.Identity{Subject: "new", Email: "new@outlook.com", EmailTrusted: true}
	if loc, ok := f.finishMicrosoft(t, m); loc != "/" || !ok {
		t.Fatalf("signup: %q %v", loc, ok)
	}
	f.a.MaxUsers = 1
	m.identity = signin.Identity{Subject: "late", Email: "late@outlook.com", EmailTrusted: true}
	if loc, ok := f.finishMicrosoft(t, m); loc != "/?microsoft=full" || ok {
		t.Fatalf("full: %q %v", loc, ok)
	}
}
