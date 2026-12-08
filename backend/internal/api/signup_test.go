package api

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"finanzas/internal/signin"
)

// googleSignIn goes through the whole Google flow as that identity, and returns where the browser ends up and the
// session it got, if any.
func googleSignIn(t *testing.T, f *authFixture, g *fakeGoogle, sub, email, remote string) (to, session string) {
	t.Helper()
	g.identity = signin.Identity{EmailTrusted: true, Subject: sub, Email: email}
	flow := f.startGoogle(t)
	w := f.callback(t, okQuery(g), flow, remote)
	if hasCookie(w, sessionCookie) {
		session = sessionOf(t, w).Value
	}
	return w.Header().Get("Location"), session
}

func signupStateIs(t *testing.T, f *authFixture, want string) {
	t.Helper()
	if w := f.call(t, "GET", "/api/auth/config", "", ""); !strings.Contains(w.Body.String(), `"signup":"`+want+`"`) {
		t.Fatalf("config: %s, want signup %s", w.Body, want)
	}
}

func TestSignupNeedsBothGoogleAndALimit(t *testing.T) {
	f := newAuthFixture(t)
	f.a.MaxUsers = 100
	signupStateIs(t, f, "off")
	g, _ := newGoogleFixture(t)
	signupStateIs(t, g, "off")
}

func TestGoogleCreatesAnAccountOnlyWhileSignupHasRoom(t *testing.T) {
	f, g := newGoogleFixture(t)
	f.a.MaxUsers = 4 // the fixture has three regular users
	signupStateIs(t, f, "open")
	const from = "192.0.2.20:1000"

	to, session := googleSignIn(t, f, g, "sub-new", "new@example.com", from)
	if to != "/" || session == "" {
		t.Fatalf("new person: %s", to)
	}
	if w := f.call(t, "GET", "/api/boards", "", session); w.Code != http.StatusOK {
		t.Fatalf("the new session cannot use the app: %d %s", w.Code, w.Body)
	}
	signupStateIs(t, f, "full")
	if to, session := googleSignIn(t, f, g, "sub-late", "late@example.com", from); to != "/?google=full" || session != "" {
		t.Fatalf("no room: %s %q", to, session)
	}
	if to, session := googleSignIn(t, f, g, "sub-new", "new@example.com", from); to != "/" || session == "" {
		t.Fatalf("existing account when full: %s", to)
	}
}

func TestOneAddressCanCreateOnlyAFewAccounts(t *testing.T) {
	f, g := newGoogleFixture(t)
	f.a.MaxUsers = 50
	const from, elsewhere = "192.0.2.10:1000", "192.0.2.11:1000"
	signIn := func(i int, remote string) string {
		to, _ := googleSignIn(t, f, g, fmt.Sprintf("sub-%d", i), fmt.Sprintf("u%d@example.com", i), remote)
		return to
	}
	for i := range 5 {
		if to := signIn(i, from); to != "/" {
			t.Fatalf("account %d: %s", i, to)
		}
	}
	if to := signIn(5, from); to != failedRedirect {
		t.Fatalf("sixth: %s", to)
	}
	if to := signIn(0, from); to != "/" {
		t.Fatalf("signing in again is not creating: %s", to)
	}
	if to := signIn(6, elsewhere); to != "/" {
		t.Fatalf("another address: %s", to)
	}
}

func TestWithGoogleOnlyTheAdminSignsInWithAPassword(t *testing.T) {
	f, _ := newGoogleFixture(t)
	f.login(t, "root", adminPW)
	w := f.call(t, "POST", "/api/auth/login", `{"username":"ana","password":"`+anaPW+`"}`, "")
	wrong := f.call(t, "POST", "/api/auth/login", `{"username":"nobody","password":"`+anaPW+`"}`, "")
	if w.Code != http.StatusUnauthorized || w.Body.String() != wrong.Body.String() || len(w.Result().Cookies()) != 0 {
		t.Fatalf("a user's right password: %d %s, want the same refusal as %s", w.Code, w.Body, wrong.Body)
	}
}

func TestAPendingPasswordChangeDoesNotBlockSomeoneUsingGoogle(t *testing.T) {
	f, g := newGoogleFixture(t)
	if _, err := f.s.DB.ExecContext(t.Context(), `UPDATE users SET must_change_password=1 WHERE username='ana'`); err != nil {
		t.Fatal(err)
	}
	_, session := googleSignIn(t, f, g, "sub-ana", "ana@example.com", "192.0.2.30:1000")
	if w := f.call(t, "GET", "/api/boards", "", session); w.Code != http.StatusOK {
		t.Fatalf("months: %d %s", w.Code, w.Body)
	}
	if w := f.call(t, "GET", "/api/auth/me", "", session); !strings.Contains(w.Body.String(), `"mustChangePassword":false`) {
		t.Fatalf("me: %s", w.Body)
	}
}

func TestWithGoogleTheAdminGivesPasswordsOnlyToAdmins(t *testing.T) {
	f, _ := newGoogleFixture(t)
	root := admin(t, f)
	create := func(body string) int {
		return f.call(t, "POST", "/api/admin/users", body, root).Code
	}
	if code := create(`{"username":"carl","email":"carl@example.com","role":"user","passwordless":false}`); code != http.StatusBadRequest {
		t.Fatalf("a user with a password: %d", code)
	}
	if code := create(`{"username":"carl","email":"carl@example.com","role":"user","passwordless":true}`); code != http.StatusCreated {
		t.Fatalf("a Google user: %d", code)
	}
	if code := create(`{"username":"root2","email":"","role":"admin","passwordless":false}`); code != http.StatusCreated {
		t.Fatalf("an admin: %d", code)
	}
	reset := func(name string) int {
		u, _, err := f.s.UserByUsername(t.Context(), name)
		if err != nil {
			t.Fatal(err)
		}
		return f.call(t, "POST", fmt.Sprintf("/api/admin/users/%d/password", u.ID), `{}`, root).Code
	}
	if code := reset("ana"); code != http.StatusConflict {
		t.Fatalf("resetting a user: %d", code)
	}
	if code := reset("root2"); code != http.StatusOK {
		t.Fatalf("resetting an admin: %d", code)
	}
	if w := f.call(t, "POST", "/api/admin/users/999/password", `{}`, root); w.Code != http.StatusNotFound {
		t.Fatalf("resetting nobody: %d", w.Code)
	}
}
