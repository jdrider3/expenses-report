package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"finanzas/internal/auth"
	"finanzas/internal/db"
	"finanzas/internal/store"
)

const (
	adminPW = "admin-password-1"
	anaPW   = "ana-password-123"
)

// authFixture is the raw API (no automatic session) with an admin, ana and bea.
type authFixture struct {
	h http.Handler
	s *store.Store
	a *API
}

func newAuthFixture(t *testing.T) *authFixture {
	t.Helper()
	d, err := db.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.Close() })
	s := store.New(d)
	mk := func(in store.NewUser, pw string) {
		if pw != "" {
			h, err := auth.HashPassword(pw)
			if err != nil {
				t.Fatal(err)
			}
			in.PasswordHash = h
		}
		u, err := s.CreateUser(t.Context(), in)
		if err != nil {
			t.Fatal(err)
		}
		if in.Role == store.RoleUser {
			withExamples(t, s, u.ID)
		}
	}
	mk(store.NewUser{Username: "root", Role: store.RoleAdmin}, adminPW)
	mk(store.NewUser{Username: "ana", Email: "ana@example.com", Role: store.RoleUser}, anaPW)
	mk(store.NewUser{Username: "bea", Email: "bea@example.com", Role: store.RoleUser}, anaPW)
	mk(store.NewUser{Username: "google-only", Email: "g@example.com", Role: store.RoleUser}, "")
	a := &API{S: s}
	return &authFixture{h: a.Handler(), s: s, a: a}
}

func (f *authFixture) call(t *testing.T, method, path, body, cookie string) *httptest.ResponseRecorder {
	t.Helper()
	return f.callFrom(t, method, path, body, cookie, "192.0.2.1:5555")
}

func (f *authFixture) callFrom(t *testing.T, method, path, body, cookie, remote string) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	r.Host = "127.0.0.1:8080"
	r.RemoteAddr = remote
	if body != "" {
		r.Header.Set("Content-Type", "application/json")
	}
	if cookie != "" {
		r.AddCookie(&http.Cookie{Name: f.a.cookieName(sessionCookie), Value: cookie})
	}
	w := httptest.NewRecorder()
	f.h.ServeHTTP(w, r)
	return w
}

func sessionOf(t *testing.T, w *httptest.ResponseRecorder) *http.Cookie {
	t.Helper()
	for _, c := range w.Result().Cookies() {
		if strings.HasSuffix(c.Name, sessionCookie) {
			return c
		}
	}
	t.Fatalf("no session cookie in %d %s", w.Code, w.Body)
	return nil
}

func (f *authFixture) login(t *testing.T, user, pw string) string {
	t.Helper()
	w := f.call(t, "POST", "/api/auth/login", `{"username":"`+user+`","password":"`+pw+`"}`, "")
	if w.Code != 200 {
		t.Fatalf("login %s: %d %s", user, w.Code, w.Body)
	}
	return sessionOf(t, w).Value
}

func TestLoginSetsAHardenedSessionCookie(t *testing.T) {
	f := newAuthFixture(t)
	w := f.call(t, "POST", "/api/auth/login", `{"username":"ANA","password":"`+anaPW+`"}`, "")
	if w.Code != 200 {
		t.Fatalf("login: %d %s", w.Code, w.Body)
	}
	c := sessionOf(t, w)
	if !c.HttpOnly || c.SameSite != http.SameSiteLaxMode || c.Path != "/" || c.Secure || c.MaxAge != 30*24*3600 {
		t.Fatalf("cookie = %+v", c)
	}
	if strings.Contains(w.Body.String(), "hash") || strings.Contains(w.Body.String(), "argon2") {
		t.Fatalf("the response leaks credentials: %s", w.Body)
	}
	u := decodeBody[store.User](t, w)
	if u.Username != "ana" || u.Role != store.RoleUser || u.Email != "ana@example.com" {
		t.Fatalf("user = %+v", u)
	}
	if me := f.call(t, "GET", "/api/auth/me", "", c.Value); me.Code != 200 || decodeBody[store.User](t, me).Username != "ana" {
		t.Fatalf("me: %d %s", me.Code, me.Body)
	}

	f.a.SecureCookies = true
	if !sessionOf(t, f.call(t, "POST", "/api/auth/login", `{"username":"ana","password":"`+anaPW+`"}`, "")).Secure {
		t.Fatal("cookies must be Secure when served over https")
	}
}

func TestLoginFailuresAreIndistinguishable(t *testing.T) {
	f := newAuthFixture(t)
	no := false
	if err := f.s.UpdateUser(t.Context(), 4, store.UserUpdate{Active: &no}); err != nil { // google-only
		t.Fatal(err)
	}
	var first string
	for name, body := range map[string]string{
		"wrong password":      `{"username":"ana","password":"not-the-password"}`,
		"unknown user":        `{"username":"nadie","password":"` + anaPW + `"}`,
		"account without one": `{"username":"google-only","password":"anything-at-all"}`,
		"empty":               `{"username":"","password":""}`,
	} {
		w := f.call(t, "POST", "/api/auth/login", body, "")
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("%s: %d %s", name, w.Code, w.Body)
		}
		if first == "" {
			first = w.Body.String()
		} else if w.Body.String() != first {
			t.Errorf("%s answers differently: %s vs %s", name, w.Body, first)
		}
		if len(w.Result().Cookies()) != 0 {
			t.Errorf("%s set a cookie", name)
		}
	}
	// A deactivated account with the right password gets the same answer.
	if err := f.s.UpdateUser(t.Context(), 3, store.UserUpdate{Active: &no}); err != nil {
		t.Fatal(err)
	}
	if w := f.call(t, "POST", "/api/auth/login", `{"username":"bea","password":"`+anaPW+`"}`, ""); w.Code != 401 || w.Body.String() != first {
		t.Fatalf("inactive account: %d %s", w.Code, w.Body)
	}
	if w := f.call(t, "POST", "/api/auth/login", `{bad`, ""); w.Code != 400 {
		t.Fatalf("malformed body: %d", w.Code)
	}
}

func TestRepeatedFailuresLockTheUsernameAndTheAddress(t *testing.T) {
	f := newAuthFixture(t)
	bad := `{"username":"ana","password":"not-the-password"}`
	for i := 0; i < 5; i++ {
		if w := f.callFrom(t, "POST", "/api/auth/login", bad, "", "192.0.2.10:1"); w.Code != 401 {
			t.Fatalf("attempt %d: %d", i, w.Code)
		}
	}
	// Locked even for the right password, from anywhere.
	w := f.callFrom(t, "POST", "/api/auth/login", `{"username":"ana","password":"`+anaPW+`"}`, "", "192.0.2.99:1")
	if w.Code != http.StatusTooManyRequests || w.Header().Get("Retry-After") == "" {
		t.Fatalf("locked username: %d retry-after %q", w.Code, w.Header().Get("Retry-After"))
	}
	// Other usernames are not affected.
	if w := f.callFrom(t, "POST", "/api/auth/login", `{"username":"bea","password":"`+anaPW+`"}`, "", "192.0.2.99:1"); w.Code != 200 {
		t.Fatalf("another user: %d", w.Code)
	}
	// One address guessing across many usernames gets locked too.
	for i := 0; i < 20; i++ {
		f.callFrom(t, "POST", "/api/auth/login", `{"username":"user`+itoa(i)+`","password":"x"}`, "", "192.0.2.50:1")
	}
	if w := f.callFrom(t, "POST", "/api/auth/login", `{"username":"bea","password":"`+anaPW+`"}`, "", "192.0.2.50:1"); w.Code != http.StatusTooManyRequests {
		t.Fatalf("locked address: %d", w.Code)
	}
}

func TestASuccessfulLoginClearsTheFailuresOfTheUsername(t *testing.T) {
	f := newAuthFixture(t)
	for round := 0; round < 3; round++ {
		for i := 0; i < 4; i++ {
			f.call(t, "POST", "/api/auth/login", `{"username":"bea","password":"nope-nope-nope"}`, "")
		}
		f.login(t, "bea", anaPW)
	}
}

func TestLogoutEndsTheSession(t *testing.T) {
	f := newAuthFixture(t)
	tok := f.login(t, "ana", anaPW)
	w := f.call(t, "POST", "/api/auth/logout", `{}`, tok)
	if w.Code != 204 {
		t.Fatalf("logout: %d %s", w.Code, w.Body)
	}
	if c := sessionOf(t, w); c.MaxAge >= 0 || c.Value != "" {
		t.Fatalf("the cookie must be cleared: %+v", c)
	}
	if w := f.call(t, "GET", "/api/auth/me", "", tok); w.Code != 401 {
		t.Fatalf("the token must stop working: %d", w.Code)
	}
	if w := f.call(t, "POST", "/api/auth/logout", `{}`, ""); w.Code != 204 {
		t.Fatalf("logging out twice is fine: %d", w.Code)
	}
}

func TestEverythingExceptLoginNeedsASession(t *testing.T) {
	f := newAuthFixture(t)
	for _, tc := range [][2]string{
		{"GET", "/api/auth/me"}, {"GET", "/api/boards/1/months"}, {"GET", "/api/boards/1/months/1"}, {"GET", "/api/boards/1/templates/fund"},
		{"GET", "/api/boards/1/templates/savings"}, {"GET", "/api/boards/1/templates/fixed"}, {"GET", "/api/admin/users"},
		{"DELETE", "/api/boards/1/months/1"}, {"DELETE", "/api/boards/1/fixed-expenses/1"},
	} {
		if w := f.call(t, tc[0], tc[1], "", ""); w.Code != 401 {
			t.Errorf("%s %s without a session: %d", tc[0], tc[1], w.Code)
		}
		if w := f.call(t, tc[0], tc[1], "", "forged-token"); w.Code != 401 {
			t.Errorf("%s %s with a forged token: %d", tc[0], tc[1], w.Code)
		}
	}
	for _, tc := range [][2]string{{"POST", "/api/boards/1/months"}, {"PUT", "/api/boards/1/templates/fund"}, {"POST", "/api/boards/1/incomes"}} {
		if w := f.call(t, tc[0], tc[1], `{}`, ""); w.Code != 401 {
			t.Errorf("%s %s without a session: %d", tc[0], tc[1], w.Code)
		}
	}
	if w := f.call(t, "GET", "/api/auth/config", "", ""); w.Code != 200 || !strings.Contains(w.Body.String(), `"password":true`) || !strings.Contains(w.Body.String(), `"google":false`) {
		t.Fatalf("login methods must be public: %d %s", w.Code, w.Body)
	}
}

func TestRolesAreKeptApart(t *testing.T) {
	f := newAuthFixture(t)
	admin, ana := f.login(t, "root", adminPW), f.login(t, "ana", anaPW)

	// The admin never touches financial data.
	for _, tc := range [][2]string{
		{"GET", "/api/boards/1/months"}, {"GET", "/api/boards/1/months/1"}, {"GET", "/api/boards/1/templates/fixed"}, {"GET", "/api/boards/1/templates/income"},
		{"GET", "/api/boards/1/templates/fund"}, {"GET", "/api/boards/1/templates/savings"}, {"DELETE", "/api/boards/1/months/1"}, {"DELETE", "/api/boards/1/incomes/1"},
	} {
		if w := f.call(t, tc[0], tc[1], "", admin); w.Code != http.StatusForbidden {
			t.Errorf("admin %s %s: %d, want 403", tc[0], tc[1], w.Code)
		}
	}
	for _, tc := range [][2]string{{"POST", "/api/boards/1/months"}, {"PUT", "/api/boards/1/templates/fund"}, {"POST", "/api/boards/1/fixed-expenses"}, {"POST", "/api/boards/1/months/1/close"}} {
		if w := f.call(t, tc[0], tc[1], `{}`, admin); w.Code != http.StatusForbidden {
			t.Errorf("admin %s %s: %d, want 403", tc[0], tc[1], w.Code)
		}
	}
	// A regular user never reaches the admin area.
	if w := f.call(t, "GET", "/api/admin/users", "", ana); w.Code != http.StatusForbidden {
		t.Errorf("user on /api/admin/users: %d, want 403", w.Code)
	}
	// Each reaches their own.
	if w := f.call(t, "GET", "/api/boards/1/months", "", ana); w.Code != 200 {
		t.Errorf("user on /api/boards/1/months: %d", w.Code)
	}
	w := f.call(t, "GET", "/api/admin/users", "", admin)
	if w.Code != 200 || strings.Contains(w.Body.String(), "argon2") {
		t.Fatalf("admin users: %d %s", w.Code, w.Body)
	}
	if got := decodeBody[[]store.User](t, w); len(got) != 4 {
		t.Fatalf("users = %+v", got)
	}
}

func TestADeactivatedAccountLosesItsSessionAtOnce(t *testing.T) {
	f := newAuthFixture(t)
	tok := f.login(t, "ana", anaPW)
	no := false
	if err := f.s.UpdateUser(t.Context(), 2, store.UserUpdate{Active: &no}); err != nil {
		t.Fatal(err)
	}
	if w := f.call(t, "GET", "/api/boards/1/months", "", tok); w.Code != 401 {
		t.Fatalf("deactivated user: %d", w.Code)
	}
}

func TestAnAdminSetPasswordMustBeChangedBeforeAnythingElse(t *testing.T) {
	f := newAuthFixture(t)
	if err := f.s.SetPassword(t.Context(), 2, mustHash(t, "temporary-pass-1"), true); err != nil {
		t.Fatal(err)
	}
	tok := f.login(t, "ana", "temporary-pass-1")

	w := f.call(t, "GET", "/api/boards/1/months", "", tok)
	if w.Code != http.StatusForbidden || !strings.Contains(w.Body.String(), `"code":"must_change_password"`) {
		t.Fatalf("data before changing the password: %d %s", w.Code, w.Body)
	}
	if me := f.call(t, "GET", "/api/auth/me", "", tok); me.Code != 200 || !decodeBody[store.User](t, me).MustChangePassword {
		t.Fatalf("me must still work and report it: %d %s", me.Code, me.Body)
	}

	for name, body := range map[string]string{
		"wrong current":  `{"current":"not-it-not-it-1","new":"a-brand-new-password"}`,
		"too short":      `{"current":"temporary-pass-1","new":"short"}`,
		"same password":  `{"current":"temporary-pass-1","new":"temporary-pass-1"}`,
		"malformed body": `{`,
	} {
		if w := f.call(t, "POST", "/api/auth/password", body, tok); w.Code != 400 {
			t.Errorf("%s: %d %s", name, w.Code, w.Body)
		}
	}
	if w := f.call(t, "POST", "/api/auth/password", `{"current":"x","new":"a-brand-new-password"}`, ""); w.Code != 401 {
		t.Errorf("changing a password needs a session: %d", w.Code)
	}

	w = f.call(t, "POST", "/api/auth/password", `{"current":"temporary-pass-1","new":"a-brand-new-password"}`, tok)
	if w.Code != 200 {
		t.Fatalf("change: %d %s", w.Code, w.Body)
	}
	fresh := sessionOf(t, w).Value
	if fresh == tok {
		t.Fatal("a password change must issue a new session")
	}
	if w := f.call(t, "GET", "/api/auth/me", "", tok); w.Code != 401 {
		t.Fatalf("the old session must end: %d", w.Code)
	}
	if w := f.call(t, "GET", "/api/boards/1/months", "", fresh); w.Code != 200 {
		t.Fatalf("data after changing the password: %d %s", w.Code, w.Body)
	}
	f.login(t, "ana", "a-brand-new-password")
	if w := f.call(t, "POST", "/api/auth/login", `{"username":"ana","password":"temporary-pass-1"}`, ""); w.Code != 401 {
		t.Fatalf("the old password must stop working: %d", w.Code)
	}
}

func mustHash(t *testing.T, pw string) string {
	t.Helper()
	h, err := auth.HashPassword(pw)
	if err != nil {
		t.Fatal(err)
	}
	return h
}

func TestUsersCannotReachEachOthersData(t *testing.T) {
	f := newAuthFixture(t)
	ana, bea := f.login(t, "ana", anaPW), f.login(t, "bea", anaPW)

	w := f.call(t, "POST", "/api/boards/1/months", `{"year":2026,"month":1}`, ana)
	if w.Code != 201 {
		t.Fatalf("create: %d %s", w.Code, w.Body)
	}
	m := decodeBody[store.MonthDetail](t, w)
	id := itoa(int(m.Month.ID))
	fid := itoa(int(m.Fixed[0].ID))

	for name, w := range map[string]*httptest.ResponseRecorder{
		"read":          f.call(t, "GET", "/api/boards/2/months/"+id, "", bea),
		"delete":        f.call(t, "DELETE", "/api/boards/2/months/"+id, "", bea),
		"close":         f.call(t, "POST", "/api/boards/2/months/"+id+"/close", `{"destination":"Ahorro"}`, bea),
		"edit entry":    f.call(t, "PUT", "/api/boards/2/fixed-expenses/"+fid, `{"monthId":`+id+`,"concept":"x","dueDate":"2026-01-01","amount":1,"status":"Pagado"}`, bea),
		"delete entry":  f.call(t, "DELETE", "/api/boards/2/fixed-expenses/"+fid, "", bea),
		"add to month":  f.call(t, "POST", "/api/boards/2/variable-expenses", `{"monthId":`+id+`,"date":"2026-01-02","concept":"x","amount":1}`, bea),
		"edit template": f.call(t, "PUT", "/api/boards/2/templates/fixed/1", `{"concept":"x","dueDay":1,"active":true}`, bea),
		"ana's board":   f.call(t, "GET", "/api/boards/1/months", "", bea),
	} {
		if w.Code != http.StatusNotFound {
			t.Errorf("bea %s ana's data: %d %s, want 404", name, w.Code, w.Body)
		}
	}
	if list := decodeBody[[]store.Month](t, f.call(t, "GET", "/api/boards/2/months", "", bea)); len(list) != 0 {
		t.Fatalf("bea sees %+v", list)
	}
	if w := f.call(t, "GET", "/api/boards/1/months/"+id, "", ana); w.Code != 200 {
		t.Fatalf("ana's month must be untouched: %d", w.Code)
	}
}

func TestTheAdminMustAlsoChangeAConfigSetPasswordFirst(t *testing.T) {
	f := newAuthFixture(t)
	if err := f.s.SetPassword(t.Context(), 1, mustHash(t, "temporary-admin-1"), true); err != nil {
		t.Fatal(err)
	}
	tok := f.login(t, "root", "temporary-admin-1")

	w := f.call(t, "GET", "/api/admin/users", "", tok)
	if w.Code != http.StatusForbidden || !strings.Contains(w.Body.String(), `"code":"must_change_password"`) {
		t.Fatalf("admin area before changing the password: %d %s", w.Code, w.Body)
	}
	if me := f.call(t, "GET", "/api/auth/me", "", tok); me.Code != 200 {
		t.Fatalf("me must still work: %d", me.Code)
	}
	w = f.call(t, "POST", "/api/auth/password", `{"current":"temporary-admin-1","new":"a-brand-new-admin-pass"}`, tok)
	if w.Code != 200 {
		t.Fatalf("change: %d %s", w.Code, w.Body)
	}
	if w := f.call(t, "GET", "/api/admin/users", "", sessionOf(t, w).Value); w.Code != 200 {
		t.Fatalf("admin area after changing the password: %d %s", w.Code, w.Body)
	}
}

func TestABurstOfLoginsCannotOutrunTheLimit(t *testing.T) {
	f := newAuthFixture(t)
	f.a.verify = auth.NewGate(100) // this test is about the attempt limit, not the concurrency gate
	var wrong, locked atomic.Int32
	var wg sync.WaitGroup
	for i := 0; i < 40; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			switch f.call(t, "POST", "/api/auth/login", `{"username":"ana","password":"not-the-password"}`, "").Code {
			case http.StatusUnauthorized:
				wrong.Add(1)
			case http.StatusTooManyRequests:
				locked.Add(1)
			}
		}()
	}
	wg.Wait()
	if wrong.Load() != 5 || locked.Load() != 35 {
		t.Fatalf("40 parallel guesses: %d were checked and %d refused, want 5 and 35", wrong.Load(), locked.Load())
	}
}

func TestLoginsAreRefusedWhenTooManyAreBeingChecked(t *testing.T) {
	f := newAuthFixture(t)
	f.a.verify = auth.NewGate(0) // every slot busy
	w := f.call(t, "POST", "/api/auth/login", `{"username":"ana","password":"`+anaPW+`"}`, "")
	if w.Code != http.StatusServiceUnavailable || w.Header().Get("Retry-After") == "" {
		t.Fatalf("busy server: %d retry-after %q", w.Code, w.Header().Get("Retry-After"))
	}
	f.a.verify = auth.NewGate(2)
	for i := 0; i < 5; i++ { // the refused attempts must not have counted against ana
		f.login(t, "ana", anaPW)
	}
}

func TestGuessingTheCurrentPasswordIsRateLimited(t *testing.T) {
	f := newAuthFixture(t)
	tok := f.login(t, "ana", anaPW)
	wrong := `{"current":"not-the-password","new":"a-brand-new-password"}`
	for i := 0; i < 5; i++ {
		if w := f.call(t, "POST", "/api/auth/password", wrong, tok); w.Code != 400 {
			t.Fatalf("guess %d: %d", i+1, w.Code)
		}
	}
	right := `{"current":"` + anaPW + `","new":"a-brand-new-password"}`
	w := f.call(t, "POST", "/api/auth/password", right, tok)
	if w.Code != http.StatusTooManyRequests || w.Header().Get("Retry-After") == "" {
		t.Fatalf("locked after repeated guesses: %d %s", w.Code, w.Body)
	}
	// The same lockout stops logins for that account, so guessing cannot just move to the login form.
	if w := f.call(t, "POST", "/api/auth/login", `{"username":"ana","password":"`+anaPW+`"}`, ""); w.Code != http.StatusTooManyRequests {
		t.Fatalf("login while locked: %d", w.Code)
	}
}

func TestChangingThePasswordWithTheRightOneStillWorksAfterAFewTypos(t *testing.T) {
	f := newAuthFixture(t)
	tok := f.login(t, "ana", anaPW)
	for i := 0; i < 3; i++ {
		f.call(t, "POST", "/api/auth/password", `{"current":"typo-typo-typo","new":"a-brand-new-password"}`, tok)
	}
	if w := f.call(t, "POST", "/api/auth/password", `{"current":"`+anaPW+`","new":"a-brand-new-password"}`, tok); w.Code != 200 {
		t.Fatalf("change after typos: %d %s", w.Code, w.Body)
	}
}

func TestAuthEndpointsRejectMalformedBodies(t *testing.T) {
	f := newAuthFixture(t)
	tok := f.login(t, "ana", anaPW)
	good := `{"username":"ana","password":"` + anaPW + `"}`
	for name, tc := range map[string]struct {
		path, body, cookie string
		want               int
	}{
		"login unknown field":      {"/api/auth/login", `{"username":"ana","password":"x","admin":true}`, "", 400},
		"login trailing data":      {"/api/auth/login", good + `{"again":1}`, "", 400},
		"login trailing garbage":   {"/api/auth/login", good + ` x`, "", 400},
		"login oversized":          {"/api/auth/login", `{"username":"` + strings.Repeat("a", 2<<20) + `"}`, "", 413},
		"password unknown field":   {"/api/auth/password", `{"current":"a","new":"b","role":"admin"}`, tok, 400},
		"password trailing data":   {"/api/auth/password", `{"current":"a","new":"b"}{}`, tok, 400},
		"password wrong json type": {"/api/auth/password", `{"current":1,"new":2}`, tok, 400},
	} {
		if w := f.call(t, "POST", tc.path, tc.body, tc.cookie); w.Code != tc.want {
			t.Errorf("%s: %d %s, want %d", name, w.Code, truncate(w.Body.String()), tc.want)
		}
	}
	// Strictness is for the credential endpoints; an ordinary write still ignores extra fields it does not know.
	if w := f.call(t, "POST", "/api/boards/1/months", `{"year":2026,"month":1,"somethingNew":true}`, tok); w.Code != 201 {
		t.Errorf("a data endpoint must keep accepting extra fields: %d %s", w.Code, truncate(w.Body.String()))
	}
	if w := f.call(t, "POST", "/api/boards/1/months", `{"year":2026,"month":2}{}`, tok); w.Code != 400 {
		t.Errorf("trailing data on a data endpoint: %d", w.Code)
	}
}

func truncate(s string) string {
	if len(s) > 80 {
		return s[:80]
	}
	return s
}

func TestOverHTTPSTheSessionCookieIsAHostCookie(t *testing.T) {
	f := newAuthFixture(t)
	f.a.SecureCookies = true
	w := f.call(t, "POST", "/api/auth/login", `{"username":"ana","password":"`+anaPW+`"}`, "")
	c := sessionOf(t, w)
	if c.Name != "__Host-finanzas_session" || !c.Secure || !c.HttpOnly || c.Path != "/" || c.Domain != "" {
		t.Fatalf("cookie = %+v: a __Host- cookie must be Secure, Path=/ and have no Domain, so a subdomain cannot set it", c)
	}
	if me := f.call(t, "GET", "/api/auth/me", "", c.Value); me.Code != 200 {
		t.Fatalf("the prefixed cookie must work: %d", me.Code)
	}
	// A cookie with the plain name (for example one planted from a sibling subdomain) is not a session.
	r := httptest.NewRequest("GET", "/api/auth/me", nil)
	r.Host = "127.0.0.1:8080"
	r.AddCookie(&http.Cookie{Name: sessionCookie, Value: c.Value})
	rec := httptest.NewRecorder()
	f.h.ServeHTTP(rec, r)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("the plain-named cookie must not authenticate over https: %d", rec.Code)
	}
	out := f.call(t, "POST", "/api/auth/logout", `{}`, c.Value)
	if cleared := sessionOf(t, out); cleared.Name != "__Host-finanzas_session" || cleared.MaxAge >= 0 {
		t.Fatalf("logout must clear the prefixed cookie: %+v", cleared)
	}
}

func TestOverHTTPTheSessionCookieKeepsItsPlainName(t *testing.T) {
	f := newAuthFixture(t)
	c := sessionOf(t, f.call(t, "POST", "/api/auth/login", `{"username":"ana","password":"`+anaPW+`"}`, ""))
	if c.Name != "finanzas_session" || c.Secure {
		t.Fatalf("cookie = %+v (a __Host- cookie cannot be set over plain http, so development keeps the plain name)", c)
	}
}

func TestTourDoneIsKeptPerAccountAndShownByMe(t *testing.T) {
	f := newAuthFixture(t)
	ana, bea := f.login(t, "ana", anaPW), f.login(t, "bea", anaPW)

	if me := decodeBody[store.User](t, f.call(t, "GET", "/api/auth/me", "", ana)); me.TourDone {
		t.Fatal("a new account has the guide still to do")
	}
	w := f.call(t, "PUT", "/api/auth/tour", `{"done":true}`, ana)
	if w.Code != 200 || !decodeBody[store.User](t, w).TourDone {
		t.Fatalf("close guide: %d %s", w.Code, w.Body)
	}
	if me := decodeBody[store.User](t, f.call(t, "GET", "/api/auth/me", "", ana)); !me.TourDone {
		t.Fatal("me must show the closed guide")
	}
	if me := decodeBody[store.User](t, f.call(t, "GET", "/api/auth/me", "", bea)); me.TourDone {
		t.Fatal("another account's guide is untouched")
	}
	if w := f.call(t, "PUT", "/api/auth/tour", `{"done":false}`, ana); w.Code != 200 || decodeBody[store.User](t, w).TourDone {
		t.Fatalf("bring the guide back: %d %s", w.Code, w.Body)
	}
}

func TestTourRouteRules(t *testing.T) {
	f := newAuthFixture(t)
	ana, root := f.login(t, "ana", anaPW), f.login(t, "root", adminPW)
	for name, c := range map[string]struct {
		cookie, body string
		want         int
	}{
		"signed out":    {"", `{"done":true}`, 401},
		"admin":         {root, `{"done":true}`, 403},
		"unknown field": {ana, `{"done":true,"role":"admin"}`, 400},
		"not json":      {ana, `nope`, 400},
	} {
		if w := f.call(t, "PUT", "/api/auth/tour", c.body, c.cookie); w.Code != c.want {
			t.Errorf("%s: %d %s, want %d", name, w.Code, w.Body, c.want)
		}
	}
}
