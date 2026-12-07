package store

import (
	"context"
	"errors"
	"sync"
	"testing"
)

func TestSignUpCreatesARegularUserWithoutAnEmail(t *testing.T) {
	s := newUsersStore(t)
	u, err := s.SignUp(t.Context(), "  nuevo ", "hash", 5, "192.0.2.1")
	if err != nil {
		t.Fatal(err)
	}
	if u.Username != "nuevo" || u.Role != RoleUser || u.Email != "" || !u.HasPassword || u.MustChangePassword {
		t.Fatalf("account: %+v", u)
	}
	events, err := s.ListAudit(t.Context(), 10, 0)
	if err != nil {
		t.Fatal(err)
	}
	if len(events) != 1 || events[0].Action != "user.signup" || events[0].Actor != "nuevo" || events[0].IP != "192.0.2.1" {
		t.Fatalf("log: %+v", events)
	}
}

func TestSignUpRejectsBadAccounts(t *testing.T) {
	s := newUsersStore(t)
	if _, err := s.SignUp(t.Context(), "ana", "hash", 5, ""); err != nil {
		t.Fatal(err)
	}
	for name, tc := range map[string]struct {
		username, hash string
		want           error
	}{
		"taken, whatever the case": {"ANA", "hash", ErrConflict},
		"invalid username":         {"a b", "hash", ErrInvalid},
		"no password":              {"bea", "", ErrInvalid},
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := s.SignUp(t.Context(), tc.username, tc.hash, 5, ""); !errors.Is(err, tc.want) {
				t.Fatalf("got %v, want %v", err, tc.want)
			}
		})
	}
}

func TestSignUpStopsAtTheLimitCountingOnlyRegularUsers(t *testing.T) {
	s := newUsersStore(t)
	if _, err := s.CreateUser(t.Context(), NewUser{Username: "root", Role: RoleAdmin, PasswordHash: "h"}); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	results := make([]error, 6)
	for i := range results {
		wg.Go(func() {
			_, results[i] = s.SignUp(context.Background(), "u"+string(rune('a'+i)), "hash", 2, "")
		})
	}
	wg.Wait()
	made := 0
	for _, err := range results {
		switch {
		case err == nil:
			made++
		case !errors.Is(err, ErrSignupFull):
			t.Fatalf("unexpected error: %v", err)
		}
	}
	if made != 2 {
		t.Fatalf("created %d accounts with room for 2", made)
	}
	if room, err := s.SignupHasRoom(t.Context(), 2); err != nil || room {
		t.Fatalf("room=%v err=%v", room, err)
	}
	if room, err := s.SignupHasRoom(t.Context(), 3); err != nil || !room {
		t.Fatalf("room=%v err=%v", room, err)
	}
}

func TestGoogleSignUp(t *testing.T) {
	s := newUsersStore(t)
	u, created, err := s.LoginOrSignUpWithGoogle(t.Context(), "sub-1", "new.person@example.com", 2, "192.0.2.1")
	if err != nil || !created {
		t.Fatalf("created=%v err=%v", created, err)
	}
	if u.Username != "new.person" || u.Email != "new.person@example.com" || u.HasPassword || u.Role != RoleUser {
		t.Fatalf("account: %+v", u)
	}
	again, created, err := s.LoginOrSignUpWithGoogle(t.Context(), "sub-1", "new.person@example.com", 2, "")
	if err != nil || created || again.ID != u.ID {
		t.Fatalf("second sign-in: %+v created=%v err=%v", again, created, err)
	}
	if _, err := s.SignUp(t.Context(), "other", "hash", 2, ""); err != nil {
		t.Fatal(err)
	}
	if _, _, err := s.LoginOrSignUpWithGoogle(t.Context(), "sub-2", "late@example.com", 2, ""); !errors.Is(err, ErrSignupFull) {
		t.Fatalf("over the limit: %v", err)
	}
	if _, _, err := s.LoginOrSignUpWithGoogle(t.Context(), "sub-1", "new.person@example.com", 2, ""); err != nil {
		t.Fatalf("existing accounts still sign in when full: %v", err)
	}
	if _, _, err := s.LoginOrSignUpWithGoogle(t.Context(), "sub-3", "off@example.com", 0, ""); !errors.Is(err, ErrDenied) {
		t.Fatalf("signup off: %v", err)
	}
}

func TestGoogleSignUpDoesNotReplaceADeactivatedAccount(t *testing.T) {
	s := newUsersStore(t)
	u, _, err := s.LoginOrSignUpWithGoogle(t.Context(), "sub-1", "x@example.com", 5, "")
	if err != nil {
		t.Fatal(err)
	}
	off := false
	if err := s.UpdateUser(t.Context(), u.ID, UserUpdate{Active: &off}); err != nil {
		t.Fatal(err)
	}
	for _, sub := range []string{"sub-1", "sub-2"} {
		if _, created, err := s.LoginOrSignUpWithGoogle(t.Context(), sub, "x@example.com", 5, ""); !errors.Is(err, ErrDenied) || created {
			t.Fatalf("%s: created=%v err=%v", sub, created, err)
		}
	}
}
