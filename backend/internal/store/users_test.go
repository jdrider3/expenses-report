package store

import (
	"errors"
	"testing"
	"time"

	"finanzas/internal/db"
)

func newUsersStore(t *testing.T) *Store {
	t.Helper()
	d, err := db.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.Close() })
	return New(d)
}

func mustCreate(t *testing.T, s *Store, in NewUser) *User {
	t.Helper()
	u, err := s.CreateUser(ctx, in)
	if err != nil {
		t.Fatalf("create %+v: %v", in, err)
	}
	return u
}

func TestCreateUserGivesARegularUserAnEmptyBoardAndTheGuideStillToDo(t *testing.T) {
	s := newUsersStore(t)
	u := mustCreate(t, s, NewUser{Username: "Ana", Email: "ana@example.com", Role: RoleUser, PasswordHash: "h", MustChangePassword: true})
	if u.ID == 0 || u.Username != "Ana" || u.Email != "ana@example.com" || u.Role != RoleUser || !u.Active || !u.MustChangePassword || !u.HasPassword {
		t.Fatalf("user = %+v", u)
	}
	if boards, err := s.As(u.ID).ListBoards(ctx); err != nil || len(boards) != 1 {
		t.Fatalf("a new user starts with one board: %v %v", boards, err)
	}
	if fts, _ := dataOf(s, u.ID).ListFixedTemplates(); len(fts) != 0 {
		t.Fatal("a new user starts with no fixed plantillas: the first-run guide has them add their own")
	}
	if its, _ := dataOf(s, u.ID).ListIncomeTemplates(); len(its) != 0 {
		t.Fatal("a new user starts with no income plantillas")
	}
	if u.TourDone {
		t.Fatal("the first-run guide is still to do")
	}
	admin := mustCreate(t, s, NewUser{Username: "root", Role: RoleAdmin, PasswordHash: "h"})
	if fts, _ := dataOf(s, admin.ID).ListFixedTemplates(); len(fts) != 0 {
		t.Fatal("the admin has no financial data")
	}
}

func TestCreateUserRules(t *testing.T) {
	s := newUsersStore(t)
	mustCreate(t, s, NewUser{Username: "ana", Email: "ana@example.com", Role: RoleUser, PasswordHash: "h"})
	tests := []struct {
		name string
		in   NewUser
		want error
	}{
		{"no username", NewUser{Role: RoleUser, PasswordHash: "h"}, ErrInvalid},
		{"blank username", NewUser{Username: "   ", Role: RoleUser, PasswordHash: "h"}, ErrInvalid},
		{"username with spaces inside", NewUser{Username: "a b", Role: RoleUser, PasswordHash: "h"}, ErrInvalid},
		{"unknown role", NewUser{Username: "x", Role: "root", PasswordHash: "h"}, ErrInvalid},
		{"malformed email", NewUser{Username: "x", Email: "nope", Role: RoleUser, PasswordHash: "h"}, ErrInvalid},
		{"admin with email", NewUser{Username: "x", Email: "x@example.com", Role: RoleAdmin, PasswordHash: "h"}, ErrInvalid},
		{"admin without password", NewUser{Username: "x", Role: RoleAdmin}, ErrInvalid},
		{"no way to log in", NewUser{Username: "x", Role: RoleUser}, ErrInvalid},
		{"duplicate username ignoring case", NewUser{Username: "ANA", Role: RoleUser, PasswordHash: "h"}, ErrConflict},
		{"duplicate email ignoring case", NewUser{Username: "x", Email: "ANA@example.com", Role: RoleUser, PasswordHash: "h"}, ErrConflict},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := s.CreateUser(ctx, tc.in); !errors.Is(err, tc.want) {
				t.Fatalf("err = %v, want %v", err, tc.want)
			}
		})
	}
	if _, err := s.CreateUser(ctx, NewUser{Username: "google-only", Email: "g@example.com", Role: RoleUser}); err != nil {
		t.Fatalf("a user with an email can have no password (Google only): %v", err)
	}
}

func TestLookUpUsers(t *testing.T) {
	s := newUsersStore(t)
	ana := mustCreate(t, s, NewUser{Username: "Ana", Email: "ana@example.com", Role: RoleUser, PasswordHash: "secret-hash"})

	got, hash, err := s.UserByUsername(ctx, "aNa")
	if err != nil || got.ID != ana.ID || hash != "secret-hash" {
		t.Fatalf("by username: %+v %q %v", got, hash, err)
	}
	if _, _, err := s.UserByUsername(ctx, "nadie"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown username: %v", err)
	}
	if got, err := s.UserByEmail(ctx, "ANA@example.com"); err != nil || got.ID != ana.ID {
		t.Fatalf("by email: %+v %v", got, err)
	}
	if _, err := s.UserByEmail(ctx, "no@example.com"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown email: %v", err)
	}
	if got, err := s.GetUser(ctx, ana.ID); err != nil || got.Username != "Ana" {
		t.Fatalf("by id: %+v %v", got, err)
	}
	if _, err := s.GetUser(ctx, 999); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown id: %v", err)
	}
	mustCreate(t, s, NewUser{Username: "boris", Role: RoleAdmin, PasswordHash: "h"})
	if list, err := s.ListUsers(ctx); err != nil || len(list) != 2 {
		t.Fatalf("list: %+v %v", list, err)
	}
}

func TestTheLastActiveAdminCannotBeRemoved(t *testing.T) {
	s := newUsersStore(t)
	root := mustCreate(t, s, NewUser{Username: "root", Role: RoleAdmin, PasswordHash: "h"})
	no, yes := false, true
	user, admin := RoleUser, RoleAdmin

	attempts := map[string]func() error{
		"deactivate": func() error { return s.UpdateUser(ctx, root.ID, UserUpdate{Active: &no}) },
		"demote":     func() error { return s.UpdateUser(ctx, root.ID, UserUpdate{Role: &user}) },
		"delete":     func() error { return s.DeleteUser(ctx, root.ID) },
	}
	for name, fn := range attempts {
		if err := fn(); !errors.Is(err, ErrConflict) {
			t.Errorf("%s the last admin: err = %v, want ErrConflict", name, err)
		}
	}
	if u, _ := s.GetUser(ctx, root.ID); !u.Active || u.Role != RoleAdmin {
		t.Fatalf("the admin changed anyway: %+v", u)
	}

	// With a second active admin the first can go. An inactive admin does not count.
	second := mustCreate(t, s, NewUser{Username: "second", Role: RoleAdmin, PasswordHash: "h"})
	if err := s.UpdateUser(ctx, second.ID, UserUpdate{Active: &no}); err != nil {
		t.Fatalf("deactivating one of two admins: %v", err)
	}
	if err := s.UpdateUser(ctx, root.ID, UserUpdate{Role: &user}); !errors.Is(err, ErrConflict) {
		t.Fatalf("an inactive admin must not count: %v", err)
	}
	if err := s.UpdateUser(ctx, second.ID, UserUpdate{Active: &yes}); err != nil {
		t.Fatal(err)
	}
	if err := s.UpdateUser(ctx, root.ID, UserUpdate{Role: &user}); err != nil {
		t.Fatalf("demoting one of two active admins: %v", err)
	}
	// A user promoted to admin counts, and an admin cannot keep an email.
	ana := mustCreate(t, s, NewUser{Username: "ana", Email: "ana@example.com", Role: RoleUser, PasswordHash: "h"})
	if err := s.UpdateUser(ctx, ana.ID, UserUpdate{Role: &admin}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("promoting an account with an email: %v", err)
	}
}

func TestUpdateUserChangesRoleEmailAndActive(t *testing.T) {
	s := newUsersStore(t)
	mustCreate(t, s, NewUser{Username: "root", Role: RoleAdmin, PasswordHash: "h"})
	ana := mustCreate(t, s, NewUser{Username: "ana", Email: "ana@example.com", Role: RoleUser, PasswordHash: "h"})
	email, no := "ana2@example.com", false
	if err := s.UpdateUser(ctx, ana.ID, UserUpdate{Email: &email, Active: &no}); err != nil {
		t.Fatal(err)
	}
	got, _ := s.GetUser(ctx, ana.ID)
	if got.Email != email || got.Active {
		t.Fatalf("got %+v", got)
	}
	bad := "nope"
	if err := s.UpdateUser(ctx, ana.ID, UserUpdate{Email: &bad}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("bad email: %v", err)
	}
	other := mustCreate(t, s, NewUser{Username: "bea", Email: "bea@example.com", Role: RoleUser, PasswordHash: "h"})
	if err := s.UpdateUser(ctx, other.ID, UserUpdate{Email: &email}); !errors.Is(err, ErrConflict) {
		t.Fatalf("email already used: %v", err)
	}
	if err := s.UpdateUser(ctx, 999, UserUpdate{Active: &no}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown user: %v", err)
	}
	empty := ""
	if err := s.UpdateUser(ctx, ana.ID, UserUpdate{Email: &empty}); err != nil {
		t.Fatalf("clearing the email: %v", err)
	}
	if got, _ := s.GetUser(ctx, ana.ID); got.Email != "" {
		t.Fatalf("email not cleared: %+v", got)
	}
}

func TestDeleteUserRemovesTheirAccountSessionsAndData(t *testing.T) {
	s := newUsersStore(t)
	mustCreate(t, s, NewUser{Username: "root", Role: RoleAdmin, PasswordHash: "h"})
	ana := mustCreate(t, s, NewUser{Username: "ana", Email: "ana@example.com", Role: RoleUser, PasswordHash: "h"})
	bea := mustCreate(t, s, NewUser{Username: "bea", Email: "bea@example.com", Role: RoleUser, PasswordHash: "h"})
	for _, u := range []*User{ana, bea} {
		if _, err := dataOf(s, u.ID).CreateMonth(2026, 1, false, FundSettings{}); err != nil {
			t.Fatal(err)
		}
		if err := dataOf(s, u.ID).SaveFundSettings(ctx, FundSettings{Frequency: Mensual, Aporte1: 1}); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.CreateSession(ctx, ana.ID, "tok-ana"); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteUser(ctx, ana.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.GetUser(ctx, ana.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("account still there: %v", err)
	}
	if _, err := s.SessionUser(ctx, "tok-ana"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("session survived: %v", err)
	}
	for _, table := range []string{"months", "fixed_templates", "income_templates", "fund_settings"} {
		var n int
		if err := s.DB.QueryRow(`SELECT COUNT(*) FROM `+table+` WHERE `+ownedBy(table), ana.ID).Scan(&n); err != nil {
			t.Fatal(err)
		}
		if n != 0 {
			t.Errorf("%s keeps %d rows of the deleted user", table, n)
		}
	}
	var orphans int
	if err := s.DB.QueryRow(`SELECT COUNT(*) FROM fixed_expenses WHERE month_id NOT IN (SELECT id FROM months)`).Scan(&orphans); err != nil || orphans != 0 {
		t.Errorf("entries of the deleted months remain: %d, %v", orphans, err)
	}
	if ms, _ := dataOf(s, bea.ID).ListMonths(); len(ms) != 1 {
		t.Fatalf("bea lost her data: %+v", ms)
	}
	if err := s.DeleteUser(ctx, 999); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown user: %v", err)
	}
}

func TestSetPasswordReplacesTheHashAndEndsEverySession(t *testing.T) {
	s := newUsersStore(t)
	ana := mustCreate(t, s, NewUser{Username: "ana", Email: "ana@example.com", Role: RoleUser, PasswordHash: "old", MustChangePassword: true})
	if err := s.CreateSession(ctx, ana.ID, "tok1"); err != nil {
		t.Fatal(err)
	}
	if err := s.CreateSession(ctx, ana.ID, "tok2"); err != nil {
		t.Fatal(err)
	}
	if err := s.SetPassword(ctx, ana.ID, "new", false); err != nil {
		t.Fatal(err)
	}
	u, hash, _ := s.UserByUsername(ctx, "ana")
	if hash != "new" || u.MustChangePassword {
		t.Fatalf("hash %q, must change %v", hash, u.MustChangePassword)
	}
	for _, tok := range []string{"tok1", "tok2"} {
		if _, err := s.SessionUser(ctx, tok); !errors.Is(err, ErrNotFound) {
			t.Errorf("%s still valid after a password change: %v", tok, err)
		}
	}
	if err := s.SetPassword(ctx, ana.ID, "admin-set", true); err != nil {
		t.Fatal(err)
	}
	if u, _ := s.GetUser(ctx, ana.ID); !u.MustChangePassword {
		t.Fatal("a password set by the admin must be changed at the next login")
	}
	if err := s.SetPassword(ctx, 999, "x", false); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown user: %v", err)
	}
}

func TestSessions(t *testing.T) {
	s := newUsersStore(t)
	now := time.Date(2026, 3, 1, 9, 0, 0, 0, time.UTC)
	s.Now = func() time.Time { return now }
	ana := mustCreate(t, s, NewUser{Username: "ana", Email: "ana@example.com", Role: RoleUser, PasswordHash: "h"})

	if err := s.CreateSession(ctx, ana.ID, "tok"); err != nil {
		t.Fatal(err)
	}
	if u, err := s.SessionUser(ctx, "tok"); err != nil || u.ID != ana.ID {
		t.Fatalf("fresh session: %+v %v", u, err)
	}
	if _, err := s.SessionUser(ctx, "other"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown token: %v", err)
	}

	// Each use renews the idle window (7 days) but never the absolute limit (30 days).
	for day := 6; day <= 36; day += 6 {
		now = time.Date(2026, 3, 1+day, 9, 0, 0, 0, time.UTC)
		_, err := s.SessionUser(ctx, "tok")
		if day < 30 && err != nil {
			t.Fatalf("day %d: %v", day, err)
		}
		if day >= 30 && !errors.Is(err, ErrNotFound) {
			t.Fatalf("day %d: the 30 day limit must end the session, got %v", day, err)
		}
	}

	now = time.Date(2026, 5, 1, 9, 0, 0, 0, time.UTC)
	if err := s.CreateSession(ctx, ana.ID, "idle"); err != nil {
		t.Fatal(err)
	}
	now = now.Add(7*24*time.Hour + time.Minute)
	if _, err := s.SessionUser(ctx, "idle"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("a week without use must end the session: %v", err)
	}
}

func TestLogoutAndDeactivationEndSessions(t *testing.T) {
	s := newUsersStore(t)
	mustCreate(t, s, NewUser{Username: "root", Role: RoleAdmin, PasswordHash: "h"})
	ana := mustCreate(t, s, NewUser{Username: "ana", Email: "ana@example.com", Role: RoleUser, PasswordHash: "h"})
	for _, tok := range []string{"a", "b"} {
		if err := s.CreateSession(ctx, ana.ID, tok); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.DeleteSession(ctx, "a"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.SessionUser(ctx, "a"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("logged out session: %v", err)
	}
	if _, err := s.SessionUser(ctx, "b"); err != nil {
		t.Fatalf("the other session must stay: %v", err)
	}
	no, yes := false, true
	if err := s.UpdateUser(ctx, ana.ID, UserUpdate{Active: &no}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.SessionUser(ctx, "b"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("deactivation must end sessions: %v", err)
	}
	if err := s.UpdateUser(ctx, ana.ID, UserUpdate{Active: &yes}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.SessionUser(ctx, "b"); !errors.Is(err, ErrNotFound) {
		t.Fatal("reactivating must not resurrect old sessions")
	}
}

func TestExpiredSessionsAreRemoved(t *testing.T) {
	s := newUsersStore(t)
	now := time.Date(2026, 3, 1, 9, 0, 0, 0, time.UTC)
	s.Now = func() time.Time { return now }
	ana := mustCreate(t, s, NewUser{Username: "ana", Email: "ana@example.com", Role: RoleUser, PasswordHash: "h"})
	if err := s.CreateSession(ctx, ana.ID, "old"); err != nil {
		t.Fatal(err)
	}
	now = now.Add(40 * 24 * time.Hour)
	if err := s.CreateSession(ctx, ana.ID, "new"); err != nil {
		t.Fatal(err)
	}
	if err := s.PurgeSessions(ctx); err != nil {
		t.Fatal(err)
	}
	var n int
	_ = s.DB.QueryRow(`SELECT COUNT(*) FROM sessions`).Scan(&n)
	if n != 1 {
		t.Fatalf("sessions left = %d, want 1", n)
	}
}

func TestSetTourDoneRecordsAndUndoesIt(t *testing.T) {
	s := newUsersStore(t)
	u := mustCreate(t, s, NewUser{Username: "ana", Email: "ana@example.com", Role: RoleUser, PasswordHash: "h"})
	other := mustCreate(t, s, NewUser{Username: "bea", Email: "bea@example.com", Role: RoleUser, PasswordHash: "h"})
	for _, done := range []bool{true, false} {
		if err := s.SetTourDone(ctx, u.ID, done); err != nil {
			t.Fatal(err)
		}
		got, err := s.GetUser(ctx, u.ID)
		if err != nil || got.TourDone != done {
			t.Fatalf("after SetTourDone(%v): %+v %v", done, got, err)
		}
	}
	if err := s.SetTourDone(ctx, u.ID, true); err != nil {
		t.Fatal(err)
	}
	if o, _ := s.GetUser(ctx, other.ID); o.TourDone {
		t.Fatal("closing the guide of one account must not close it for another")
	}
	if err := s.SetTourDone(ctx, 9999, true); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown account: %v", err)
	}
}
