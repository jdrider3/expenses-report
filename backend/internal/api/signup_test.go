package api

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"finanzas/internal/auth"
	"finanzas/internal/google"
)

const signupPW = "a long enough password"

func signupBody(user, pw string) string {
	return fmt.Sprintf(`{"username":%q,"password":%q}`, user, pw)
}

// newSignupFixture has three regular users already; room is how many more fit.
func newSignupFixture(t *testing.T, room int) *authFixture {
	t.Helper()
	f := newAuthFixture(t)
	f.a.MaxUsers = 3 + room
	return f
}

func TestSignupIsOffByDefault(t *testing.T) {
	f := newAuthFixture(t)
	if w := f.call(t, "POST", "/api/auth/signup", signupBody("nuevo", signupPW), ""); w.Code != http.StatusNotFound {
		t.Fatalf("signup: %d", w.Code)
	}
	if w := f.call(t, "GET", "/api/auth/config", "", ""); !strings.Contains(w.Body.String(), `"signup":"off"`) {
		t.Fatalf("config: %s", w.Body)
	}
}

func TestSignupCreatesTheAccountAndSignsIn(t *testing.T) {
	f := newSignupFixture(t, 1)
	if w := f.call(t, "GET", "/api/auth/config", "", ""); !strings.Contains(w.Body.String(), `"signup":"open"`) {
		t.Fatalf("config: %s", w.Body)
	}
	w := f.call(t, "POST", "/api/auth/signup", signupBody("nuevo", signupPW), "")
	if w.Code != http.StatusCreated {
		t.Fatalf("signup: %d %s", w.Code, w.Body)
	}
	cookie := sessionOf(t, w)
	if me := f.call(t, "GET", "/api/months", "", cookie.Value); me.Code != http.StatusOK {
		t.Fatalf("the new session cannot use the app: %d %s", me.Code, me.Body)
	}
	f.login(t, "nuevo", signupPW)

	// That was the last place.
	if w := f.call(t, "GET", "/api/auth/config", "", ""); !strings.Contains(w.Body.String(), `"signup":"full"`) {
		t.Fatalf("config: %s", w.Body)
	}
	w = f.call(t, "POST", "/api/auth/signup", signupBody("tarde", signupPW), "")
	if w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), `"code":"signup_full"`) {
		t.Fatalf("over the limit: %d %s", w.Code, w.Body)
	}
}

func TestSignupRejectsBadRequests(t *testing.T) {
	f := newSignupFixture(t, 5)
	for name, tc := range map[string]struct {
		body string
		want int
	}{
		"short password":   {signupBody("nuevo", "short"), http.StatusBadRequest},
		"invalid username": {signupBody("a b", signupPW), http.StatusBadRequest},
		"taken username":   {signupBody("ANA", signupPW), http.StatusConflict},
		"role smuggled in": {`{"username":"x","password":"a long enough password","role":"admin"}`, http.StatusBadRequest},
		"email not taken":  {`{"username":"x","password":"a long enough password","email":"ana@example.com"}`, http.StatusBadRequest},
	} {
		t.Run(name, func(t *testing.T) {
			if w := f.call(t, "POST", "/api/auth/signup", tc.body, ""); w.Code != tc.want {
				t.Fatalf("got %d %s, want %d", w.Code, w.Body, tc.want)
			}
		})
	}
}

func TestOneAddressCanCreateOnlyAFewAccounts(t *testing.T) {
	f := newSignupFixture(t, 50)
	const from, elsewhere = "192.0.2.10:1000", "192.0.2.11:1000"
	for i := range 5 {
		if w := f.callFrom(t, "POST", "/api/auth/signup", signupBody(fmt.Sprintf("u%d", i), signupPW), "", from); w.Code != http.StatusCreated {
			t.Fatalf("account %d: %d %s", i, w.Code, w.Body)
		}
	}
	w := f.callFrom(t, "POST", "/api/auth/signup", signupBody("u6", signupPW), "", from)
	if w.Code != http.StatusTooManyRequests || !strings.Contains(w.Body.String(), `"code":"signup_limit"`) {
		t.Fatalf("sixth: %d %s", w.Code, w.Body)
	}
	if w := f.callFrom(t, "POST", "/api/auth/signup", signupBody("u7", signupPW), "", elsewhere); w.Code != http.StatusCreated {
		t.Fatalf("another address: %d %s", w.Code, w.Body)
	}
}

func TestSignupRequestsFromOneAddressAreLimited(t *testing.T) {
	f := newSignupFixture(t, 5)
	for range 20 {
		f.call(t, "POST", "/api/auth/signup", signupBody("ana", signupPW), "")
	}
	if w := f.call(t, "POST", "/api/auth/signup", signupBody("nuevo", signupPW), ""); w.Code != http.StatusTooManyRequests {
		t.Fatalf("got %d %s", w.Code, w.Body)
	}
}

func TestSignupIsRefusedWhileTheServerIsBusyHashing(t *testing.T) {
	f := newSignupFixture(t, 5)
	gate := auth.NewGate(1)
	gate.TryAcquire()
	f.a.verify = gate
	if w := f.call(t, "POST", "/api/auth/signup", signupBody("nuevo", signupPW), ""); w.Code != http.StatusServiceUnavailable {
		t.Fatalf("got %d %s", w.Code, w.Body)
	}
}

func TestGoogleCreatesAnAccountOnlyWhileSignupHasRoom(t *testing.T) {
	f, g := newGoogleFixture(t)
	f.a.MaxUsers = 4
	signIn := func(sub, email string) (string, bool) {
		g.identity = google.Identity{Subject: sub, Email: email}
		flow := f.startGoogle(t)
		w := f.callback(t, "state="+g.state+"&code=c", flow, "192.0.2.20:1000")
		return w.Header().Get("Location"), hasCookie(w, "finanzas_session")
	}
	if to, in := signIn("sub-new", "new@example.com"); to != "/" || !in {
		t.Fatalf("new person: %s %v", to, in)
	}
	if to, in := signIn("sub-late", "late@example.com"); to != "/?google=full" || in {
		t.Fatalf("no room: %s %v", to, in)
	}
	if to, in := signIn("sub-new", "new@example.com"); to != "/" || !in {
		t.Fatalf("existing account when full: %s %v", to, in)
	}
}
