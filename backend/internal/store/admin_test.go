package store

import (
	"errors"
	"strings"
	"testing"
	"time"
)

// adminFixture has an admin ("root", the actor), a second admin and two regular users.
type adminFixture struct {
	s                     *Store
	root, other, ana, bea *User
	actor                 Actor
}

func newAdminFixture(t *testing.T) *adminFixture {
	t.Helper()
	s := newUsersStore(t)
	f := &adminFixture{s: s}
	f.root = mustCreate(t, s, NewUser{Username: "root", Role: RoleAdmin, PasswordHash: "h"})
	f.other = mustCreate(t, s, NewUser{Username: "second", Role: RoleAdmin, PasswordHash: "h"})
	f.ana = mustCreate(t, s, NewUser{Username: "ana", Email: "ana@example.com", Role: RoleUser, PasswordHash: "h"})
	f.bea = mustCreate(t, s, NewUser{Username: "bea", Email: "bea@example.com", Role: RoleUser, PasswordHash: "h"})
	f.actor = Actor{ID: f.root.ID, Name: "root", IP: "192.0.2.9"}
	return f
}

func (f *adminFixture) audit(t *testing.T) []AuditEvent {
	t.Helper()
	ev, err := f.s.ListAudit(ctx, 200, 0)
	if err != nil {
		t.Fatal(err)
	}
	return ev
}

func TestAdminCreateUserRecordsWhoDidWhat(t *testing.T) {
	f := newAdminFixture(t)
	u, err := f.s.AdminCreateUser(ctx, f.actor, NewUser{Username: "cris", Email: "cris@example.com", Role: RoleUser, PasswordHash: "temp-hash", MustChangePassword: true})
	if err != nil || u.Username != "cris" || !u.MustChangePassword {
		t.Fatalf("create: %+v %v", u, err)
	}
	ev := f.audit(t)
	if len(ev) != 1 {
		t.Fatalf("audit = %+v", ev)
	}
	e := ev[0]
	if e.Action != "user.create" || e.Actor != "root" || e.Target != "cris" || e.IP != "192.0.2.9" || e.ID == 0 || e.At == "" {
		t.Fatalf("event = %+v", e)
	}
	if !strings.Contains(e.Detail, "user") || !strings.Contains(e.Detail, "cris@example.com") {
		t.Fatalf("the detail should say the role and email: %q", e.Detail)
	}
}

func TestAFailedAdminActionLeavesNoTraceInTheLog(t *testing.T) {
	f := newAdminFixture(t)
	if _, err := f.s.AdminCreateUser(ctx, f.actor, NewUser{Username: "ANA", Role: RoleUser, PasswordHash: "h"}); !errors.Is(err, ErrConflict) {
		t.Fatalf("duplicate: %v", err)
	}
	if err := f.s.AdminSetPassword(ctx, f.actor, 999, "h"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown user: %v", err)
	}
	if _, err := f.s.AdminUpdateUser(ctx, f.actor, 999, UserUpdate{}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown user: %v", err)
	}
	if err := f.s.AdminDeleteUser(ctx, f.actor, 999); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown user: %v", err)
	}
	if ev := f.audit(t); len(ev) != 0 {
		t.Fatalf("refused actions were logged: %+v", ev)
	}
}

func TestTheChangeAndItsRecordHappenTogether(t *testing.T) {
	f := newAdminFixture(t)
	if _, err := f.s.DB.Exec(`DROP TABLE audit_log`); err != nil {
		t.Fatal(err)
	}
	if _, err := f.s.AdminCreateUser(ctx, f.actor, NewUser{Username: "cris", Email: "c@example.com", Role: RoleUser, PasswordHash: "h"}); err == nil {
		t.Fatal("without a way to record it, the action must fail")
	}
	if _, err := f.s.UserByEmail(ctx, "c@example.com"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("the account was created even though it could not be logged: %v", err)
	}
	no := false
	if _, err := f.s.AdminUpdateUser(ctx, f.actor, f.ana.ID, UserUpdate{Active: &no}); err == nil {
		t.Fatal("update must fail too")
	}
	if got, _ := f.s.GetUser(ctx, f.ana.ID); !got.Active {
		t.Fatal("ana was deactivated without a record")
	}
	if err := f.s.AdminDeleteUser(ctx, f.actor, f.bea.ID); err == nil {
		t.Fatal("delete must fail too")
	}
	if _, err := f.s.GetUser(ctx, f.bea.ID); err != nil {
		t.Fatalf("bea was deleted without a record: %v", err)
	}
}

func TestAdminUpdateUserLogsEachKindOfChange(t *testing.T) {
	f := newAdminFixture(t)
	email, no, yes, admin := "ana.new@example.com", false, true, RoleAdmin

	if _, err := f.s.AdminUpdateUser(ctx, f.actor, f.ana.ID, UserUpdate{Email: &email}); err != nil {
		t.Fatal(err)
	}
	if _, err := f.s.AdminUpdateUser(ctx, f.actor, f.ana.ID, UserUpdate{Active: &no}); err != nil {
		t.Fatal(err)
	}
	if _, err := f.s.AdminUpdateUser(ctx, f.actor, f.ana.ID, UserUpdate{Active: &yes}); err != nil {
		t.Fatal(err)
	}
	empty := ""
	if _, err := f.s.AdminUpdateUser(ctx, f.actor, f.ana.ID, UserUpdate{Email: &empty}); err != nil { // clear the email so the account can be admin
		t.Fatal(err)
	}
	if _, err := f.s.AdminUpdateUser(ctx, f.actor, f.ana.ID, UserUpdate{Role: &admin}); err != nil {
		t.Fatal(err)
	}

	var got []string
	for i := len(f.audit(t)) - 1; i >= 0; i-- { // oldest first
		e := f.audit(t)[i]
		if e.Target != "ana" || e.Actor != "root" {
			t.Fatalf("event %+v", e)
		}
		got = append(got, e.Action)
	}
	want := []string{"user.update", "user.deactivate", "user.activate", "user.update", "user.update"}
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("actions = %v, want %v", got, want)
	}
	ev := f.audit(t)
	if !strings.Contains(ev[4].Detail, "ana@example.com") || !strings.Contains(ev[4].Detail, "ana.new@example.com") {
		t.Errorf("an email change should show before and after: %q", ev[4].Detail)
	}
	if !strings.Contains(ev[0].Detail, "user") || !strings.Contains(ev[0].Detail, "admin") {
		t.Errorf("a role change should show before and after: %q", ev[0].Detail)
	}
}

func TestAnUpdateThatChangesNothingIsNotLogged(t *testing.T) {
	f := newAdminFixture(t)
	same, yes := f.ana.Email, true
	if _, err := f.s.AdminUpdateUser(ctx, f.actor, f.ana.ID, UserUpdate{Email: &same, Active: &yes}); err != nil {
		t.Fatal(err)
	}
	if ev := f.audit(t); len(ev) != 0 {
		t.Fatalf("a no-op was logged: %+v", ev)
	}
}

func TestAnAdminCannotLockThemselvesOut(t *testing.T) {
	f := newAdminFixture(t) // a second admin exists, so the last-admin guard would allow all of this
	no, user := false, RoleUser
	attempts := map[string]func() error{
		"deactivate": func() error {
			_, err := f.s.AdminUpdateUser(ctx, f.actor, f.root.ID, UserUpdate{Active: &no})
			return err
		},
		"demote": func() error {
			_, err := f.s.AdminUpdateUser(ctx, f.actor, f.root.ID, UserUpdate{Role: &user})
			return err
		},
		"delete": func() error { return f.s.AdminDeleteUser(ctx, f.actor, f.root.ID) },
		"reset own password through the admin screen": func() error { return f.s.AdminSetPassword(ctx, f.actor, f.root.ID, "h") },
	}
	for name, fn := range attempts {
		if err := fn(); !errors.Is(err, ErrConflict) {
			t.Errorf("%s: err = %v, want ErrConflict", name, err)
		}
	}
	if got, _ := f.s.GetUser(ctx, f.root.ID); !got.Active || got.Role != RoleAdmin {
		t.Fatalf("the admin changed anyway: %+v", got)
	}
	if ev := f.audit(t); len(ev) != 0 {
		t.Fatalf("refused actions were logged: %+v", ev)
	}
	// Changing someone else, including another admin, is fine.
	if _, err := f.s.AdminUpdateUser(ctx, f.actor, f.other.ID, UserUpdate{Active: &no}); err != nil {
		t.Fatalf("deactivating another admin: %v", err)
	}
}

func TestTheLastAdminGuardStillAppliesToOtherAdmins(t *testing.T) {
	f := newAdminFixture(t)
	no := false
	if _, err := f.s.AdminUpdateUser(ctx, f.actor, f.other.ID, UserUpdate{Active: &no}); err != nil {
		t.Fatal(err)
	}
	// "second" is now inactive, so root is the only active admin; a different actor cannot remove root.
	third := mustCreate(t, f.s, NewUser{Username: "third", Role: RoleAdmin, PasswordHash: "h"})
	if err := f.s.SetPassword(ctx, third.ID, "h", false); err != nil {
		t.Fatal(err)
	}
	if _, err := f.s.AdminUpdateUser(ctx, f.actor, third.ID, UserUpdate{Active: &no}); err != nil {
		t.Fatalf("third is not the last admin: %v", err)
	}
	if err := f.s.AdminDeleteUser(ctx, Actor{ID: f.other.ID, Name: "second"}, f.root.ID); !errors.Is(err, ErrConflict) {
		t.Fatalf("deleting the last active admin: %v", err)
	}
}

func TestAdminSetPasswordForcesAChangeAndEndsSessions(t *testing.T) {
	f := newAdminFixture(t)
	if err := f.s.CreateSession(ctx, f.ana.ID, "tok"); err != nil {
		t.Fatal(err)
	}
	if err := f.s.AdminSetPassword(ctx, f.actor, f.ana.ID, "brand-new-hash"); err != nil {
		t.Fatal(err)
	}
	u, hash, _ := f.s.UserByUsername(ctx, "ana")
	if hash != "brand-new-hash" || !u.MustChangePassword {
		t.Fatalf("hash %q must change %v", hash, u.MustChangePassword)
	}
	if _, err := f.s.SessionUser(ctx, "tok"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("the old session survived a reset: %v", err)
	}
	ev := f.audit(t)
	if len(ev) != 1 || ev[0].Action != "user.password_reset" || ev[0].Target != "ana" {
		t.Fatalf("audit = %+v", ev)
	}
}

func TestAdminDeleteUserKeepsTheRecordOfWhatHappened(t *testing.T) {
	f := newAdminFixture(t)
	if _, err := dataOf(f.s, f.bea.ID).CreateMonth(2026, 1, false, FundSettings{}); err != nil {
		t.Fatal(err)
	}
	if err := f.s.AdminDeleteUser(ctx, f.actor, f.bea.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := f.s.GetUser(ctx, f.bea.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("account still there: %v", err)
	}
	var months int
	_ = f.s.DB.QueryRow(`SELECT COUNT(*) FROM months WHERE board_id IN (SELECT id FROM boards WHERE user_id=?)`, f.bea.ID).Scan(&months)
	if months != 0 {
		t.Fatalf("their data survived: %d months", months)
	}
	ev := f.audit(t)
	if len(ev) != 1 || ev[0].Action != "user.delete" || ev[0].Target != "bea" || ev[0].Actor != "root" {
		t.Fatalf("audit = %+v", ev)
	}

	// Deleting the actor later keeps what they did, under the name they had.
	if err := f.s.AdminDeleteUser(ctx, Actor{ID: f.other.ID, Name: "second"}, f.root.ID); err != nil {
		t.Fatal(err)
	}
	for _, e := range f.audit(t) {
		if e.Action == "user.delete" && e.Target == "bea" && e.Actor != "root" {
			t.Fatalf("the actor's name was lost: %+v", e)
		}
	}
}

func TestTheLogNeverHoldsSecrets(t *testing.T) {
	f := newAdminFixture(t)
	if _, err := f.s.AdminCreateUser(ctx, f.actor, NewUser{Username: "cris", Email: "c@example.com", Role: RoleUser, PasswordHash: "SECRET-HASH-1", MustChangePassword: true}); err != nil {
		t.Fatal(err)
	}
	if err := f.s.AdminSetPassword(ctx, f.actor, f.ana.ID, "SECRET-HASH-2"); err != nil {
		t.Fatal(err)
	}
	if err := f.s.CreateSession(ctx, f.ana.ID, "SECRET-TOKEN"); err != nil {
		t.Fatal(err)
	}
	if err := f.s.RecordLogin(ctx, "192.0.2.1", "ana", true, "password"); err != nil {
		t.Fatal(err)
	}
	for _, e := range f.audit(t) {
		all := e.Actor + e.Action + e.Target + e.Detail + e.IP
		for _, secret := range []string{"SECRET-HASH-1", "SECRET-HASH-2", "SECRET-TOKEN"} {
			if strings.Contains(all, secret) {
				t.Fatalf("%q leaked into %+v", secret, e)
			}
		}
	}
}

func TestRecordLoginKeepsTheUsernameOnlyWhenItIsARealAccount(t *testing.T) {
	f := newAdminFixture(t)
	for _, c := range []struct {
		ip, user string
		ok       bool
		method   string
	}{
		{"192.0.2.1", "ana", true, "password"},
		{"192.0.2.2", "ANA", false, "password"},
		{"192.0.2.3", "my-actual-password-typed-by-mistake", false, "password"},
		{"192.0.2.4", "bea", true, "google"},
		{"192.0.2.5", "", false, "google"},
	} {
		if err := f.s.RecordLogin(ctx, c.ip, c.user, c.ok, c.method); err != nil {
			t.Fatal(err)
		}
	}
	ev := f.audit(t) // newest first
	want := []struct{ action, actor, detail, ip string }{
		{"login.failure", unknownActor, "google", "192.0.2.5"},
		{"login.success", "bea", "google", "192.0.2.4"},
		{"login.failure", unknownActor, "password", "192.0.2.3"},
		{"login.failure", "ana", "password", "192.0.2.2"},
		{"login.success", "ana", "password", "192.0.2.1"},
	}
	if len(ev) != len(want) {
		t.Fatalf("audit = %+v", ev)
	}
	for i, w := range want {
		if ev[i].Action != w.action || ev[i].Actor != w.actor || ev[i].Detail != w.detail || ev[i].IP != w.ip {
			t.Errorf("event %d = %+v, want %+v", i, ev[i], w)
		}
		if strings.Contains(ev[i].Actor+ev[i].Detail, "actual-password") {
			t.Errorf("a mistyped password reached the log: %+v", ev[i])
		}
	}
}

func TestListAuditPagesNewestFirst(t *testing.T) {
	f := newAdminFixture(t)
	for i := 0; i < 7; i++ {
		if err := f.s.RecordLogin(ctx, "192.0.2.1", "ana", true, "password"); err != nil {
			t.Fatal(err)
		}
	}
	first, err := f.s.ListAudit(ctx, 3, 0)
	if err != nil || len(first) != 3 || first[0].ID <= first[1].ID || first[1].ID <= first[2].ID {
		t.Fatalf("first page %+v %v", first, err)
	}
	second, _ := f.s.ListAudit(ctx, 3, first[2].ID)
	if len(second) != 3 || second[0].ID >= first[2].ID {
		t.Fatalf("second page %+v must continue after %d", second, first[2].ID)
	}
	last, _ := f.s.ListAudit(ctx, 3, second[2].ID)
	if len(last) != 1 {
		t.Fatalf("last page %+v", last)
	}
	if rest, err := f.s.ListAudit(ctx, 3, last[0].ID); err != nil || rest == nil || len(rest) != 0 {
		t.Fatalf("past the end must be an empty list, not null: %#v %v", rest, err)
	}
	for _, tc := range []struct{ limit, want int }{{0, 7}, {-5, 7}, {1, 1}, {100000, 7}} {
		if got, _ := f.s.ListAudit(ctx, tc.limit, 0); len(got) != tc.want {
			t.Errorf("limit %d returned %d, want %d (default 50, max 200)", tc.limit, len(got), tc.want)
		}
	}
}

func TestOldAuditEntriesArePurged(t *testing.T) {
	f := newAdminFixture(t)
	now := time.Date(2026, 3, 1, 9, 0, 0, 0, time.UTC)
	f.s.Now = func() time.Time { return now }
	if err := f.s.RecordLogin(ctx, "192.0.2.1", "ana", true, "password"); err != nil {
		t.Fatal(err)
	}
	now = now.Add(60 * 24 * time.Hour)
	if err := f.s.RecordLogin(ctx, "192.0.2.2", "bea", true, "password"); err != nil {
		t.Fatal(err)
	}
	now = now.Add(31 * 24 * time.Hour) // the first entry is now 91 days old, the second 31
	if err := f.s.PurgeAudit(ctx); err != nil {
		t.Fatal(err)
	}
	ev := f.audit(t)
	if len(ev) != 1 || ev[0].Actor != "bea" {
		t.Fatalf("after the purge: %+v", ev)
	}
}

func TestAGoogleOnlyAccountIsNotGivenAPasswordByAReset(t *testing.T) {
	f := newAdminFixture(t)
	g, err := f.s.AdminCreateUser(ctx, f.actor, NewUser{Username: "gonly", Email: "g@example.com", Role: RoleUser})
	if err != nil || g.HasPassword {
		t.Fatalf("create: %+v %v", g, err)
	}
	before := len(f.audit(t))
	if err := f.s.AdminSetPassword(ctx, f.actor, g.ID, "a-hash"); !errors.Is(err, ErrConflict) {
		t.Fatalf("err = %v, want ErrConflict: a Google-only account must stay Google-only", err)
	}
	if got, _ := f.s.GetUser(ctx, g.ID); got.HasPassword || got.MustChangePassword {
		t.Fatalf("the account was changed anyway: %+v", got)
	}
	if after := len(f.audit(t)); after != before {
		t.Fatalf("a refused reset was logged")
	}
	// Accounts that do have a password are unaffected.
	if err := f.s.AdminSetPassword(ctx, f.actor, f.ana.ID, "a-hash"); err != nil {
		t.Fatalf("reset of a password account: %v", err)
	}
}
