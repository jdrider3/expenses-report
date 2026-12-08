package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"finanzas/internal/signin"
	"finanzas/internal/store"
)

type createdUser struct {
	User              store.User `json:"user"`
	TemporaryPassword string     `json:"temporaryPassword"`
}

type tempPassword struct {
	TemporaryPassword string `json:"temporaryPassword"`
}

func admin(t *testing.T, f *authFixture) string { t.Helper(); return f.login(t, "root", adminPW) }

func (f *authFixture) auditEvents(t *testing.T, adm, query string) []store.AuditEvent {
	t.Helper()
	w := f.call(t, "GET", "/api/admin/audit"+query, "", adm)
	if w.Code != 200 {
		t.Fatalf("audit: %d %s", w.Code, w.Body)
	}
	return decodeBody[[]store.AuditEvent](t, w)
}

func TestCreatingAUserHandsOutATemporaryPasswordOnce(t *testing.T) {
	f := newAuthFixture(t)
	adm := admin(t, f)

	w := f.call(t, "POST", "/api/admin/users", `{"username":"cris","email":"cris@example.com","role":"user"}`, adm)
	if w.Code != http.StatusCreated {
		t.Fatalf("create: %d %s", w.Code, w.Body)
	}
	got := decodeBody[createdUser](t, w)
	if got.User.Username != "cris" || got.User.Role != store.RoleUser || !got.User.MustChangePassword || !got.User.HasPassword || !got.User.Active {
		t.Fatalf("user = %+v", got.User)
	}
	if len(got.TemporaryPassword) < 16 {
		t.Fatalf("temporary password %q is too short", got.TemporaryPassword)
	}
	if strings.Contains(w.Body.String(), "argon2") {
		t.Fatalf("the response leaks a hash: %s", w.Body)
	}

	// The password works, and must be changed before anything else.
	tok := f.login(t, "cris", got.TemporaryPassword)
	if me := f.call(t, "GET", "/api/auth/me", "", tok); !decodeBody[store.User](t, me).MustChangePassword {
		t.Fatal("a handed-out password must be flagged for change")
	}
	if w := f.call(t, "GET", "/api/boards/1/months", "", tok); w.Code != http.StatusForbidden {
		t.Fatalf("data before changing it: %d", w.Code)
	}

	// Nothing afterwards, in the list or the log, shows it again.
	for _, path := range []string{"/api/admin/users", "/api/admin/audit"} {
		if body := f.call(t, "GET", path, "", adm).Body.String(); strings.Contains(body, got.TemporaryPassword) {
			t.Fatalf("%s shows the temporary password", path)
		}
	}
	two := decodeBody[createdUser](t, f.call(t, "POST", "/api/admin/users", `{"username":"dani","email":"dani@example.com","role":"user"}`, adm))
	if two.TemporaryPassword == got.TemporaryPassword {
		t.Fatal("every account needs its own random password")
	}
}

func TestCreatingAGoogleOnlyUserNeedsNoPassword(t *testing.T) {
	f := newAuthFixture(t)
	adm := admin(t, f)
	w := f.call(t, "POST", "/api/admin/users", `{"username":"dani","email":"dani@example.com","role":"user","passwordless":true}`, adm)
	if w.Code != http.StatusCreated {
		t.Fatalf("create: %d %s", w.Code, w.Body)
	}
	got := decodeBody[createdUser](t, w)
	if got.TemporaryPassword != "" || got.User.HasPassword || got.User.MustChangePassword {
		t.Fatalf("a Google-only account has no password to hand out: %+v", got)
	}
}

func TestCreatingAnAdminNeedsAPasswordAndNoEmail(t *testing.T) {
	f := newAuthFixture(t)
	adm := admin(t, f)
	w := f.call(t, "POST", "/api/admin/users", `{"username":"adm2","role":"admin"}`, adm)
	got := decodeBody[createdUser](t, w)
	if w.Code != http.StatusCreated || got.User.Role != store.RoleAdmin || got.TemporaryPassword == "" || got.User.Email != "" {
		t.Fatalf("admin: %d %s", w.Code, w.Body)
	}
}

func TestCreatingAUserRejectsWhatCannotBeAnAccount(t *testing.T) {
	f := newAuthFixture(t)
	adm := admin(t, f)
	for name, tc := range map[string]struct {
		body string
		want int
	}{
		"no username":                {`{"role":"user","email":"x@example.com"}`, 400},
		"bad characters in username": {`{"username":"a b","role":"user"}`, 400},
		"unknown role":               {`{"username":"x","role":"root"}`, 400},
		"no role":                    {`{"username":"x"}`, 400},
		"bad email":                  {`{"username":"x","role":"user","email":"nope"}`, 400},
		"admin with an email":        {`{"username":"x","role":"admin","email":"x@example.com"}`, 400},
		"google only for an admin":   {`{"username":"x","role":"admin","passwordless":true}`, 400},
		"google only without email":  {`{"username":"x","role":"user","passwordless":true}`, 400},
		"unknown field":              {`{"username":"x","role":"user","password":"chosen-by-me-123"}`, 400},
		"trailing data":              {`{"username":"x","role":"user"}{}`, 400},
		"username taken":             {`{"username":"ANA","role":"user"}`, 409},
		"email taken":                {`{"username":"x","role":"user","email":"ANA@example.com"}`, 409},
	} {
		if w := f.call(t, "POST", "/api/admin/users", tc.body, adm); w.Code != tc.want {
			t.Errorf("%s: %d %s, want %d", name, w.Code, w.Body, tc.want)
		}
	}
	if got := decodeBody[[]store.User](t, f.call(t, "GET", "/api/admin/users", "", adm)); len(got) != 4 {
		t.Fatalf("a refused request created accounts: %d users", len(got))
	}
}

func TestUpdatingAUser(t *testing.T) {
	f := newAuthFixture(t)
	adm := admin(t, f)
	w := f.call(t, "PATCH", "/api/admin/users/2", `{"email":"ana.new@example.com"}`, adm)
	if w.Code != 200 || decodeBody[store.User](t, w).Email != "ana.new@example.com" {
		t.Fatalf("email: %d %s", w.Code, w.Body)
	}
	w = f.call(t, "PATCH", "/api/admin/users/2", `{"active":false}`, adm)
	if w.Code != 200 || decodeBody[store.User](t, w).Active {
		t.Fatalf("deactivate: %d %s", w.Code, w.Body)
	}
	if w := f.call(t, "POST", "/api/auth/login", `{"username":"ana","password":"`+anaPW+`"}`, ""); w.Code != 401 {
		t.Fatalf("a deactivated account must not sign in: %d", w.Code)
	}
	if w := f.call(t, "PATCH", "/api/admin/users/2", `{"active":true,"email":""}`, adm); w.Code != 200 {
		t.Fatalf("reactivate and clear the email: %d %s", w.Code, w.Body)
	}
	if w := f.call(t, "PATCH", "/api/admin/users/2", `{"role":"admin"}`, adm); w.Code != 200 || decodeBody[store.User](t, w).Role != store.RoleAdmin {
		t.Fatalf("promote: %d %s", w.Code, w.Body)
	}
	if w := f.call(t, "PATCH", "/api/admin/users/3", `{}`, adm); w.Code != 200 {
		t.Fatalf("an empty change is allowed and does nothing: %d", w.Code)
	}
}

func TestUpdatingAUserRefusesWhatIsNotAllowed(t *testing.T) {
	f := newAuthFixture(t)
	adm := admin(t, f)
	for name, tc := range map[string]struct {
		path, body string
		want       int
	}{
		"own account deactivated":  {"/api/admin/users/1", `{"active":false}`, 409},
		"own account demoted":      {"/api/admin/users/1", `{"role":"user"}`, 409},
		"admin given an email":     {"/api/admin/users/1", `{"email":"root@example.com"}`, 400},
		"user promoted with email": {"/api/admin/users/2", `{"role":"admin"}`, 400},
		"bad email":                {"/api/admin/users/2", `{"email":"nope"}`, 400},
		"email already used":       {"/api/admin/users/2", `{"email":"bea@example.com"}`, 409},
		"unknown role":             {"/api/admin/users/2", `{"role":"root"}`, 400},
		"unknown field":            {"/api/admin/users/2", `{"username":"renamed"}`, 400},
		"unknown account":          {"/api/admin/users/999", `{"active":false}`, 404},
		"not a number":             {"/api/admin/users/abc", `{}`, 400},
	} {
		if w := f.call(t, "PATCH", tc.path, tc.body, adm); w.Code != tc.want {
			t.Errorf("%s: %d %s, want %d", name, w.Code, w.Body, tc.want)
		}
	}
	// The last active admin cannot be removed by anyone, even another admin.
	f.call(t, "POST", "/api/admin/users", `{"username":"adm2","role":"admin"}`, adm)
	if w := f.call(t, "PATCH", "/api/admin/users/5", `{"active":false}`, adm); w.Code != 200 {
		t.Fatalf("deactivating a second admin: %d %s", w.Code, w.Body)
	}
}

func TestUpdatesNeedAJSONContentType(t *testing.T) {
	f := newAuthFixture(t)
	adm := admin(t, f)
	r := httptest.NewRequest("PATCH", "/api/admin/users/2", strings.NewReader(`{"active":false}`))
	r.Host = "127.0.0.1:8080"
	r.Header.Set("Content-Type", "text/plain")
	r.AddCookie(&http.Cookie{Name: sessionCookie, Value: adm})
	w := httptest.NewRecorder()
	f.h.ServeHTTP(w, r)
	if w.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("PATCH with text/plain: %d (a cross-site form could send this)", w.Code)
	}
	if got, _ := f.s.GetUser(t.Context(), 2); !got.Active {
		t.Fatal("the change was applied anyway")
	}
}

func TestResettingAPassword(t *testing.T) {
	f := newAuthFixture(t)
	adm := admin(t, f)
	old := f.login(t, "ana", anaPW)

	w := f.call(t, "POST", "/api/admin/users/2/password", `{}`, adm)
	if w.Code != 200 {
		t.Fatalf("reset: %d %s", w.Code, w.Body)
	}
	temp := decodeBody[tempPassword](t, w).TemporaryPassword
	if len(temp) < 16 {
		t.Fatalf("temporary password %q", temp)
	}
	if w := f.call(t, "GET", "/api/auth/me", "", old); w.Code != 401 {
		t.Fatalf("the old session must end: %d", w.Code)
	}
	if w := f.call(t, "POST", "/api/auth/login", `{"username":"ana","password":"`+anaPW+`"}`, ""); w.Code != 401 {
		t.Fatalf("the old password must stop working: %d", w.Code)
	}
	tok := f.login(t, "ana", temp)
	if me := f.call(t, "GET", "/api/auth/me", "", tok); !decodeBody[store.User](t, me).MustChangePassword {
		t.Fatal("the new password must be flagged for change")
	}

	for name, tc := range map[string]struct {
		path, body string
		want       int
	}{
		"own account":     {"/api/admin/users/1/password", `{}`, 409},
		"unknown account": {"/api/admin/users/999/password", `{}`, 404},
		"not a number":    {"/api/admin/users/x/password", `{}`, 400},
		"unknown field":   {"/api/admin/users/2/password", `{"password":"chosen"}`, 400},
	} {
		if w := f.call(t, "POST", tc.path, tc.body, adm); w.Code != tc.want {
			t.Errorf("%s: %d %s, want %d", name, w.Code, w.Body, tc.want)
		}
	}
}

func TestDeletingAUser(t *testing.T) {
	f := newAuthFixture(t)
	adm := admin(t, f)
	bea := f.login(t, "bea", anaPW)
	if w := f.call(t, "POST", "/api/boards/2/months", `{"year":2026,"month":1}`, bea); w.Code != 201 {
		t.Fatalf("create month: %d", w.Code)
	}

	if w := f.call(t, "DELETE", "/api/admin/users/3", "", adm); w.Code != http.StatusNoContent {
		t.Fatalf("delete: %d %s", w.Code, w.Body)
	}
	if w := f.call(t, "GET", "/api/auth/me", "", bea); w.Code != 401 {
		t.Fatalf("their session must end: %d", w.Code)
	}
	var months int
	_ = f.s.DB.QueryRow(`SELECT COUNT(*) FROM months WHERE board_id IN (SELECT id FROM boards WHERE user_id=3)`).Scan(&months)
	if months != 0 {
		t.Fatalf("their data survived: %d months", months)
	}
	for name, tc := range map[string]struct {
		path string
		want int
	}{
		"own account":     {"/api/admin/users/1", 409},
		"unknown account": {"/api/admin/users/999", 404},
		"not a number":    {"/api/admin/users/x", 400},
	} {
		if w := f.call(t, "DELETE", tc.path, "", adm); w.Code != tc.want {
			t.Errorf("%s: %d %s, want %d", name, w.Code, w.Body, tc.want)
		}
	}
}

func TestOnlyAnAdminWhoIsReadyCanUseTheAdminEndpoints(t *testing.T) {
	f := newAuthFixture(t)
	ana := f.login(t, "ana", anaPW)
	calls := [][3]string{
		{"POST", "/api/admin/users", `{"username":"x","role":"user"}`}, {"PATCH", "/api/admin/users/2", `{}`},
		{"POST", "/api/admin/users/3/password", `{}`}, {"DELETE", "/api/admin/users/3", ``}, {"GET", "/api/admin/audit", ``},
	}
	for _, c := range calls {
		if w := f.call(t, c[0], c[1], c[2], ana); w.Code != http.StatusForbidden {
			t.Errorf("regular user %s %s: %d, want 403", c[0], c[1], w.Code)
		}
		if w := f.call(t, c[0], c[1], c[2], ""); w.Code != http.StatusUnauthorized {
			t.Errorf("no session %s %s: %d, want 401", c[0], c[1], w.Code)
		}
	}
	// An admin whose password still has to be changed cannot manage anyone yet.
	if err := f.s.SetPassword(t.Context(), 1, mustHash(t, "temporary-admin-1"), true); err != nil {
		t.Fatal(err)
	}
	tok := f.login(t, "root", "temporary-admin-1")
	for _, c := range calls {
		w := f.call(t, c[0], c[1], c[2], tok)
		if w.Code != http.StatusForbidden || !strings.Contains(w.Body.String(), "must_change_password") {
			t.Errorf("admin before changing the password %s %s: %d %s", c[0], c[1], w.Code, w.Body)
		}
	}
	if got, _ := f.s.ListUsers(t.Context()); len(got) != 4 {
		t.Fatalf("a refused request changed the accounts: %d users", len(got))
	}
}

func TestEveryAdminActionAndSignInLeavesARecord(t *testing.T) {
	f := newAuthFixture(t)
	adm := admin(t, f)
	f.call(t, "POST", "/api/admin/users", `{"username":"cris","email":"cris@example.com","role":"user"}`, adm)
	f.call(t, "PATCH", "/api/admin/users/2", `{"active":false}`, adm)
	f.call(t, "PATCH", "/api/admin/users/2", `{"active":true}`, adm)
	f.call(t, "PATCH", "/api/admin/users/3", `{"email":"bea.new@example.com"}`, adm)
	f.call(t, "POST", "/api/admin/users/3/password", `{}`, adm)
	f.call(t, "DELETE", "/api/admin/users/4", "", adm)

	var actions []string
	for _, e := range f.auditEvents(t, adm, "") {
		if !strings.HasPrefix(e.Action, "login.") && e.Actor != "root" {
			t.Errorf("%+v: admin actions are recorded under the admin", e)
		}
		if !strings.HasPrefix(e.Action, "login.") {
			actions = append([]string{e.Action}, actions...) // oldest first
		}
	}
	want := "user.create,user.deactivate,user.activate,user.update,user.password_reset,user.delete"
	if strings.Join(actions, ",") != want {
		t.Fatalf("actions = %v, want %s", actions, want)
	}
}

func TestSignInsAreRecordedWithoutKeepingWhatWasTyped(t *testing.T) {
	f := newAuthFixture(t)
	f.login(t, "ana", anaPW)
	f.call(t, "POST", "/api/auth/login", `{"username":"ana","password":"wrong-password-1"}`, "")
	f.call(t, "POST", "/api/auth/login", `{"username":"hunter2-typed-in-the-wrong-box","password":"x"}`, "")
	adm := admin(t, f)

	ev := f.auditEvents(t, adm, "")
	if len(ev) < 4 {
		t.Fatalf("events = %+v", ev)
	}
	byAction := map[string][]store.AuditEvent{}
	for _, e := range ev {
		byAction[e.Action] = append(byAction[e.Action], e)
	}
	if len(byAction["login.success"]) != 2 || len(byAction["login.failure"]) != 2 {
		t.Fatalf("expected two successes (ana, root) and two failures: %+v", ev)
	}
	for _, e := range byAction["login.failure"] {
		if e.Actor != "ana" && e.Actor != "(desconocido)" {
			t.Errorf("failure actor %q", e.Actor)
		}
		if e.Detail != "password" || e.IP != "192.0.2.1" {
			t.Errorf("failure %+v", e)
		}
	}
	for _, e := range ev {
		if strings.Contains(e.Actor+e.Detail+e.Target, "hunter2") {
			t.Fatalf("what was typed into the username box reached the log: %+v", e)
		}
	}
}

func TestAttemptsRefusedByTheRateLimitAreNotLogged(t *testing.T) {
	f := newAuthFixture(t)
	for i := 0; i < 5; i++ {
		f.call(t, "POST", "/api/auth/login", `{"username":"ana","password":"not-the-password"}`, "")
	}
	if w := f.call(t, "POST", "/api/auth/login", `{"username":"ana","password":"`+anaPW+`"}`, ""); w.Code != 429 {
		t.Fatalf("should be locked: %d", w.Code)
	}
	adm := admin(t, f) // another address is not locked... the admin is a different username
	n := 0
	for _, e := range f.auditEvents(t, adm, "") {
		if e.Action == "login.failure" {
			n++
		}
	}
	if n != 5 {
		t.Fatalf("%d failures logged, want the 5 real ones and not the refused attempt", n)
	}
}

func TestGoogleSignInsAreRecordedToo(t *testing.T) {
	f, g := newGoogleFixture(t)
	flow := f.startGoogle(t)
	f.callback(t, okQuery(g), flow, "192.0.2.1:1") // ana is allowed
	g.identity = signin.Identity{EmailTrusted: true, Subject: "s", Email: "stranger@example.com"}
	flow = f.startGoogle(t)
	f.callback(t, okQuery(g), flow, "192.0.2.1:1") // refused
	adm := admin(t, f)

	var ok, bad *store.AuditEvent
	ev := f.auditEvents(t, adm, "")
	for i := range ev {
		switch {
		case ev[i].Action == "login.success" && ev[i].Detail == "google":
			ok = &ev[i]
		case ev[i].Action == "login.failure" && ev[i].Detail == "google":
			bad = &ev[i]
		}
	}
	if ok == nil || ok.Actor != "ana" {
		t.Fatalf("google success: %+v", ev)
	}
	if bad == nil || bad.Actor != "(desconocido)" || strings.Contains(bad.Actor+bad.Detail+bad.Target, "stranger") {
		t.Fatalf("google refusal must be logged without the email: %+v", ev)
	}
}

func TestReadingTheLog(t *testing.T) {
	f := newAuthFixture(t)
	adm := admin(t, f)
	for i := 0; i < 5; i++ {
		f.call(t, "POST", "/api/auth/login", `{"username":"nobody","password":"x"}`, "")
	}
	all := f.auditEvents(t, adm, "")
	if len(all) < 6 || all[0].ID <= all[1].ID {
		t.Fatalf("newest first: %+v", all)
	}
	first := f.auditEvents(t, adm, "?limit=2")
	rest := f.auditEvents(t, adm, "?limit=2&before="+itoa(int(first[1].ID)))
	if len(first) != 2 || len(rest) != 2 || rest[0].ID >= first[1].ID {
		t.Fatalf("paging: %+v then %+v", first, rest)
	}
	for _, q := range []string{"?limit=abc", "?before=abc", "?limit=-1", "?before=-3"} {
		if w := f.call(t, "GET", "/api/admin/audit"+q, "", adm); w.Code != 400 {
			t.Errorf("%s: %d, want 400", q, w.Code)
		}
	}
	if got := f.auditEvents(t, adm, "?before=1"); got == nil || len(got) != 0 {
		t.Fatalf("past the first event: %#v", got)
	}
}

func TestResettingAGoogleOnlyAccountIsRefused(t *testing.T) {
	f := newAuthFixture(t)
	adm := admin(t, f)
	w := f.call(t, "POST", "/api/admin/users", `{"username":"dani","email":"dani@example.com","role":"user","passwordless":true}`, adm)
	id := itoa(int(decodeBody[createdUser](t, w).User.ID))
	w = f.call(t, "POST", "/api/admin/users/"+id+"/password", `{}`, adm)
	if w.Code != http.StatusConflict || strings.Contains(w.Body.String(), "temporaryPassword") {
		t.Fatalf("reset of a Google-only account: %d %s", w.Code, w.Body)
	}
	if w := f.call(t, "POST", "/api/auth/login", `{"username":"dani","password":"anything-at-all-1"}`, ""); w.Code != 401 {
		t.Fatalf("the account must still have no password: %d", w.Code)
	}
}

func TestADeniedGoogleSignInIsLoggedUnderTheAccountItTried(t *testing.T) {
	f, g := newGoogleFixture(t)
	no := false
	if err := f.s.UpdateUser(t.Context(), 2, store.UserUpdate{Active: &no}); err != nil { // ana is deactivated
		t.Fatal(err)
	}
	flow := f.startGoogle(t)
	f.callback(t, okQuery(g), flow, "192.0.2.1:1") // Google vouches for ana@example.com, but the account is inactive
	g.identity = signin.Identity{EmailTrusted: true, Subject: "s", Email: "stranger@example.com"}
	flow = f.startGoogle(t)
	f.callback(t, okQuery(g), flow, "192.0.2.1:1")
	adm := admin(t, f)

	var actors []string
	for _, e := range f.auditEvents(t, adm, "") {
		if e.Action == "login.failure" && e.Detail == "google" {
			actors = append(actors, e.Actor)
		}
	}
	if strings.Join(actors, ",") != "(desconocido),ana" { // newest first
		t.Fatalf("failed Google sign-ins were logged as %v, want the stranger as (desconocido) and the deactivated account as ana", actors)
	}
}
