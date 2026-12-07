package store

import (
	"errors"
	"testing"
)

func TestExternalLoginLinksAnAllowedEmailOnce(t *testing.T) {
	s := newUsersStore(t)
	ana := mustCreate(t, s, NewUser{Username: "ana", Email: "ana@example.com", Role: RoleUser, PasswordHash: "h"})

	got, err := loginAs(s, Google, "google-sub-1", "ANA@Example.com")
	if err != nil || got.ID != ana.ID {
		t.Fatalf("first login: %+v %v", got, err)
	}
	// The account is now tied to that Google identity, whatever email Google reports later.
	got, err = loginAs(s, Google, "google-sub-1", "ana.renamed@example.com")
	if err != nil || got.ID != ana.ID {
		t.Fatalf("login by the linked identity after the email changed: %+v %v", got, err)
	}
	if _, err := loginAs(s, Google, "google-sub-2", "ana@example.com"); !errors.Is(err, ErrDenied) {
		t.Fatalf("another Google identity with the same email must not take the account over: %v", err)
	}
}

func TestExternalLoginWorksForAccountsWithoutAPassword(t *testing.T) {
	s := newUsersStore(t)
	g := mustCreate(t, s, NewUser{Username: "g", Email: "g@example.com", Role: RoleUser})
	got, err := loginAs(s, Google, "sub-g", "g@example.com")
	if err != nil || got.ID != g.ID || got.HasPassword {
		t.Fatalf("got %+v %v", got, err)
	}
}

func TestExternalLoginNeverCreatesOrAdmitsAnyoneElse(t *testing.T) {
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
			if _, err := loginAs(s, Google, tc.sub, tc.email); !errors.Is(err, ErrDenied) {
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
	if _, err := loginAs(s, Google, "off-sub", "off@example.com"); !errors.Is(err, ErrDenied) {
		t.Fatalf("inactive account through its linked identity: %v", err)
	}
}

// loginAs signs in with an identity whose email the provider vouches for, without signup.
func loginAs(s *Store, p Provider, sub, email string) (*User, error) {
	u, _, err := s.LoginExternal(ctx, ExternalIdentity{Provider: p, Subject: sub, Email: email, EmailTrusted: true}, 0, "")
	return u, err
}

func TestGoogleAndMicrosoftWithOneEmailShareTheAccount(t *testing.T) {
	for _, order := range [][]Provider{{Google, Microsoft}, {Microsoft, Google}} {
		t.Run(string(order[0])+" first", func(t *testing.T) {
			s := newUsersStore(t)
			first, created, err := s.LoginExternal(ctx, ExternalIdentity{order[0], "sub-0", "ana@outlook.com", true}, 5, "ip")
			if err != nil || !created {
				t.Fatalf("signup: %+v %v %v", first, created, err)
			}
			second, created, err := s.LoginExternal(ctx, ExternalIdentity{order[1], "sub-1", "ANA@outlook.com", true}, 5, "ip")
			if err != nil || created || second.ID != first.ID {
				t.Fatalf("the other provider: %+v %v %v", second, created, err)
			}
			// Each stays linked on its own, and another identity of either cannot take the account.
			for i, p := range order {
				if got, err := loginAs(s, p, []string{"sub-0", "sub-1"}[i], "changed@outlook.com"); err != nil || got.ID != first.ID {
					t.Fatalf("%s by subject: %+v %v", p, got, err)
				}
				if _, err := loginAs(s, p, "impostor", "ana@outlook.com"); !errors.Is(err, ErrDenied) {
					t.Fatalf("%s impostor: %v", p, err)
				}
			}
		})
	}
}

func TestAnUntrustedEmailNeitherLinksNorSignsUp(t *testing.T) {
	s := newUsersStore(t)
	ana := mustCreate(t, s, NewUser{Username: "ana", Email: "ana@gmail.com", Role: RoleUser})
	for _, email := range []string{"ana@gmail.com", "new@gmail.com"} {
		_, created, err := s.LoginExternal(ctx, ExternalIdentity{Microsoft, "ms", email, false}, 5, "ip")
		if !errors.Is(err, ErrDenied) || created {
			t.Fatalf("%s: created %v, err %v", email, created, err)
		}
	}
	if users, _ := s.ListUsers(ctx); len(users) != 1 {
		t.Fatalf("users = %+v", users)
	}
	// Once linked, the subject is enough, even with no email at all.
	if _, err := loginAs(s, Microsoft, "ms", "ana@gmail.com"); err != nil {
		t.Fatal(err)
	}
	got, _, err := s.LoginExternal(ctx, ExternalIdentity{Provider: Microsoft, Subject: "ms"}, 0, "")
	if err != nil || got.ID != ana.ID {
		t.Fatalf("by subject: %+v %v", got, err)
	}
}

func TestLoginExternalRefusesAnUnknownProvider(t *testing.T) {
	s := newUsersStore(t)
	if _, err := loginAs(s, "github", "x", "a@outlook.com"); !errors.Is(err, ErrDenied) {
		t.Fatalf("err = %v", err)
	}
}

func TestSignupFindsAFreeValidUsername(t *testing.T) {
	s := newUsersStore(t)
	mustCreate(t, s, NewUser{Username: "ana", Role: RoleUser, PasswordHash: "h", Email: "first@example.com"})
	for _, email := range []string{"ana@outlook.com", "!!!@outlook.com"} {
		u, _, err := s.LoginExternal(ctx, ExternalIdentity{Microsoft, email, email, true}, 10, "ip")
		if err != nil || u.Username == "ana" || !usernameRe.MatchString(u.Username) {
			t.Fatalf("%s: %+v %v", email, u, err)
		}
	}
}
