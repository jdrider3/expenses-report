package store

import (
	"errors"
	"testing"
)

func TestLoginWithGoogleLinksAnAllowedEmailOnce(t *testing.T) {
	s := newUsersStore(t)
	ana := mustCreate(t, s, NewUser{Username: "ana", Email: "ana@example.com", Role: RoleUser, PasswordHash: "h"})

	got, err := s.LoginWithGoogle(ctx, "google-sub-1", "ANA@Example.com")
	if err != nil || got.ID != ana.ID {
		t.Fatalf("first login: %+v %v", got, err)
	}
	// The account is now tied to that Google identity, whatever email Google reports later.
	got, err = s.LoginWithGoogle(ctx, "google-sub-1", "ana.renamed@example.com")
	if err != nil || got.ID != ana.ID {
		t.Fatalf("login by the linked identity after the email changed: %+v %v", got, err)
	}
	if _, err := s.LoginWithGoogle(ctx, "google-sub-2", "ana@example.com"); !errors.Is(err, ErrDenied) {
		t.Fatalf("another Google identity with the same email must not take the account over: %v", err)
	}
}

func TestLoginWithGoogleWorksForAccountsWithoutAPassword(t *testing.T) {
	s := newUsersStore(t)
	g := mustCreate(t, s, NewUser{Username: "g", Email: "g@example.com", Role: RoleUser})
	got, err := s.LoginWithGoogle(ctx, "sub-g", "g@example.com")
	if err != nil || got.ID != g.ID || got.HasPassword {
		t.Fatalf("got %+v %v", got, err)
	}
}

func TestLoginWithGoogleNeverCreatesOrAdmitsAnyoneElse(t *testing.T) {
	s := newUsersStore(t)
	root := mustCreate(t, s, NewUser{Username: "root", Role: RoleAdmin, PasswordHash: "h"})
	inactive := mustCreate(t, s, NewUser{Username: "off", Email: "off@example.com", Role: RoleUser, PasswordHash: "h"})
	mustCreate(t, s, NewUser{Username: "other", Email: "other@example.com", Role: RoleUser, PasswordHash: "h"})
	no := false
	if err := s.UpdateUser(ctx, inactive.ID, UserUpdate{Active: &no}); err != nil {
		t.Fatal(err)
	}
	// Defence in depth: even if an admin somehow had a Google identity, Google login is for regular users only.
	if _, err := s.DB.Exec(`UPDATE users SET google_sub='admin-sub' WHERE id=?`, root.ID); err != nil {
		t.Fatal(err)
	}
	before, _ := s.ListUsers(ctx)

	tests := []struct {
		name, sub, email string
	}{
		{"unknown email", "s1", "stranger@example.com"},
		{"inactive account", "s2", "off@example.com"},
		{"admin identity", "admin-sub", "root@example.com"},
		{"no subject", "", "other@example.com"},
		{"no email and not linked", "s3", ""},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := s.LoginWithGoogle(ctx, tc.sub, tc.email); !errors.Is(err, ErrDenied) {
				t.Fatalf("err = %v, want ErrDenied", err)
			}
		})
	}
	after, _ := s.ListUsers(ctx)
	if len(after) != len(before) {
		t.Fatalf("a refused login created an account: %d -> %d", len(before), len(after))
	}
	// An inactive account stays refused even through a linked identity.
	if _, err := s.DB.Exec(`UPDATE users SET google_sub='off-sub' WHERE id=?`, inactive.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.LoginWithGoogle(ctx, "off-sub", "off@example.com"); !errors.Is(err, ErrDenied) {
		t.Fatalf("inactive account through its linked identity: %v", err)
	}
}

func TestEnsureGoogleUsersProvisionsTheAllowlistOnce(t *testing.T) {
	s := newUsersStore(t)
	mustCreate(t, s, NewUser{Username: "juan", Email: "juan@example.com", Role: RoleUser, PasswordHash: "h"})

	created, err := s.EnsureGoogleUsers(ctx, []string{"juan@example.com", "Ana.Perez+x@Example.com", "ana.perez@other.org", " ", "ana.perez+x@example.com"})
	if err != nil {
		t.Fatal(err)
	}
	if len(created) != 2 {
		t.Fatalf("created %v, want two new accounts (the existing email and the duplicates are skipped)", created)
	}
	users, _ := s.ListUsers(ctx)
	if len(users) != 3 {
		t.Fatalf("users = %+v", users)
	}
	for _, u := range users {
		if u.Username == "juan" {
			continue
		}
		if u.Role != RoleUser || !u.Active || u.HasPassword || u.MustChangePassword || u.Email == "" {
			t.Errorf("provisioned account %+v: must be an active regular Google-only user", u)
		}
		if fts, _ := s.As(u.ID).ListFixedTemplates(); len(fts) == 0 {
			t.Errorf("%s has no example plantillas", u.Username)
		}
	}
	// Usernames come from the part before the @, cleaned to the allowed characters, and never collide.
	if users[0].Username == users[1].Username || users[1].Username == users[2].Username {
		t.Fatalf("usernames collide: %+v", users)
	}

	again, err := s.EnsureGoogleUsers(ctx, []string{"juan@example.com", "ana.perez@other.org"})
	if err != nil || len(again) != 0 {
		t.Fatalf("running again must change nothing: %v %v", again, err)
	}
	// They can sign in with Google straight away.
	if _, err := s.LoginWithGoogle(ctx, "sub-ana", "ana.perez@other.org"); err != nil {
		t.Fatalf("provisioned account cannot sign in: %v", err)
	}
}

func TestEnsureGoogleUsersRejectsABadEmail(t *testing.T) {
	s := newUsersStore(t)
	if _, err := s.EnsureGoogleUsers(ctx, []string{"not-an-email"}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("err = %v, want ErrInvalid", err)
	}
	if users, _ := s.ListUsers(ctx); len(users) != 0 {
		t.Fatalf("a bad list must create nothing: %+v", users)
	}
}

func TestEnsureGoogleUsersFindsAFreeUsername(t *testing.T) {
	s := newUsersStore(t)
	mustCreate(t, s, NewUser{Username: "ana", Role: RoleUser, PasswordHash: "h", Email: "first@example.com"})
	created, err := s.EnsureGoogleUsers(ctx, []string{"ana@example.com", "!!!@example.com"})
	if err != nil || len(created) != 2 {
		t.Fatalf("created %v, %v", created, err)
	}
	for _, name := range created {
		if name == "ana" || !usernameRe.MatchString(name) {
			t.Errorf("bad generated username %q", name)
		}
	}
}
