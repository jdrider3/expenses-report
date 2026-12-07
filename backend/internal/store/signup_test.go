package store

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"testing"
)

func TestGoogleSignUp(t *testing.T) {
	s := newUsersStore(t)
	u, created, err := s.LoginExternal(t.Context(), ExternalIdentity{Google, "sub-1", "new.person@example.com", true}, 2, "192.0.2.1")
	if err != nil || !created {
		t.Fatalf("created=%v err=%v", created, err)
	}
	if u.Username != "new.person" || u.Email != "new.person@example.com" || u.HasPassword || u.Role != RoleUser {
		t.Fatalf("account: %+v", u)
	}
	events, err := s.ListAudit(t.Context(), 10, 0)
	if err != nil {
		t.Fatal(err)
	}
	if len(events) != 1 || events[0].Action != "user.signup" || events[0].Actor != "new.person" || events[0].IP != "192.0.2.1" {
		t.Fatalf("log: %+v", events)
	}
	again, created, err := s.LoginExternal(t.Context(), ExternalIdentity{Google, "sub-1", "new.person@example.com", true}, 2, "")
	if err != nil || created || again.ID != u.ID {
		t.Fatalf("second sign-in: %+v created=%v err=%v", again, created, err)
	}
	if _, _, err := s.LoginExternal(t.Context(), ExternalIdentity{Google, "sub-3", "off@example.com", true}, 0, ""); !errors.Is(err, ErrDenied) {
		t.Fatalf("signup off: %v", err)
	}
}

func TestSignUpStopsAtTheLimitCountingOnlyRegularUsers(t *testing.T) {
	s := newUsersStore(t)
	if _, err := s.CreateUser(t.Context(), NewUser{Username: "root", Role: RoleAdmin, PasswordHash: "h"}); err != nil {
		t.Fatal(err)
	}
	signUp := func(i int) error {
		_, _, err := s.LoginExternal(context.Background(), ExternalIdentity{Google, fmt.Sprintf("sub-%d", i), fmt.Sprintf("u%d@example.com", i), true}, 2, "")
		return err
	}
	var wg sync.WaitGroup
	results := make([]error, 6)
	for i := range results {
		wg.Go(func() { results[i] = signUp(i) })
	}
	wg.Wait()
	made := -1
	for i, err := range results {
		switch {
		case err == nil:
			made = i
		case !errors.Is(err, ErrSignupFull):
			t.Fatalf("unexpected error: %v", err)
		}
	}
	var accounts int
	if err := s.DB.QueryRowContext(t.Context(), `SELECT COUNT(*) FROM users WHERE role=?`, RoleUser).Scan(&accounts); err != nil {
		t.Fatal(err)
	}
	if accounts != 2 {
		t.Fatalf("created %d accounts with room for 2", accounts)
	}
	if err := signUp(made); err != nil {
		t.Fatalf("existing accounts still sign in when full: %v", err)
	}
	if room, err := s.SignupHasRoom(t.Context(), 2); err != nil || room {
		t.Fatalf("room=%v err=%v", room, err)
	}
	if room, err := s.SignupHasRoom(t.Context(), 3); err != nil || !room {
		t.Fatalf("room=%v err=%v", room, err)
	}
}

func TestGoogleSignUpDoesNotReplaceADeactivatedAccount(t *testing.T) {
	s := newUsersStore(t)
	u, _, err := s.LoginExternal(t.Context(), ExternalIdentity{Google, "sub-1", "x@example.com", true}, 5, "")
	if err != nil {
		t.Fatal(err)
	}
	off := false
	if err := s.UpdateUser(t.Context(), u.ID, UserUpdate{Active: &off}); err != nil {
		t.Fatal(err)
	}
	for _, sub := range []string{"sub-1", "sub-2"} {
		if _, created, err := s.LoginExternal(t.Context(), ExternalIdentity{Google, sub, "x@example.com", true}, 5, ""); !errors.Is(err, ErrDenied) || created {
			t.Fatalf("%s: created=%v err=%v", sub, created, err)
		}
	}
}
