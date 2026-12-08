package store

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"finanzas/internal/db"
)

var ctxS = context.Background()

func sharing(t *testing.T) (s *Store, alice, bob *Account, board int64) {
	t.Helper()
	d, err := db.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.Close() })
	s = New(d)
	alice, bob = s.As(newUser(t, s, "alice")), s.As(newUser(t, s, "bob"))
	boards, err := alice.ListBoards(ctxS)
	if err != nil {
		t.Fatal(err)
	}
	return s, alice, bob, boards[0].ID
}

func share(t *testing.T, a *Account, board int64, who, mode string) Share {
	t.Helper()
	out, err := a.ShareBoard(ctxS, board, who, mode)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func TestSharingGivesAccessInTheChosenMode(t *testing.T) {
	_, alice, bob, board := sharing(t)
	if _, err := bob.Board(ctxS, board); !errors.Is(err, ErrNotFound) {
		t.Fatalf("before sharing: %v", err)
	}
	first := share(t, alice, board, " BOB@example.com ", AccessView)
	sc, err := bob.Board(ctxS, board)
	if err != nil || !sc.ReadOnly {
		t.Fatalf("view: %+v, %v", sc, err)
	}
	list, err := bob.ListBoards(ctxS)
	if err != nil || len(list) != 2 || list[0].Access != AccessOwner || list[1].ID != board ||
		list[1].Access != AccessView || list[1].Owner != "alice@example.com" {
		t.Fatalf("bob's list: %+v, %v", list, err)
	}
	if again := share(t, alice, board, "bob@example.com", AccessEdit); again.ID != first.ID {
		t.Fatalf("changing the mode made another share: %+v", again)
	}
	if sc, err = bob.Board(ctxS, board); err != nil || sc.ReadOnly {
		t.Fatalf("edit: %+v, %v", sc, err)
	}
	if err := alice.Unshare(ctxS, board, first.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := bob.Board(ctxS, board); !errors.Is(err, ErrNotFound) {
		t.Fatalf("after removing: %v", err)
	}
}

func TestOnlyTheOwnerManagesABoard(t *testing.T) {
	_, alice, bob, board := sharing(t)
	s := share(t, alice, board, "bob@example.com", AccessEdit)
	for name, fn := range map[string]func() error{
		"list":         func() error { _, err := bob.ListShares(ctxS, board); return err },
		"share":        func() error { _, err := bob.ShareBoard(ctxS, board, "eve@example.com", AccessEdit); return err },
		"remove":       func() error { return bob.Unshare(ctxS, board, s.ID) },
		"rename":       func() error { _, err := bob.UpdateBoard(ctxS, board, "Mío", ""); return err },
		"delete":       func() error { return bob.DeleteBoard(ctxS, board) },
		"owner leaves": func() error { return alice.LeaveBoard(ctxS, board) },
	} {
		if err := fn(); !errors.Is(err, ErrNotFound) {
			t.Errorf("%s: %v", name, err)
		}
	}
	// A share id only works on its own board.
	other, err := bob.ListBoards(ctxS)
	if err != nil {
		t.Fatal(err)
	}
	if err := bob.Unshare(ctxS, other[0].ID, s.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("foreign share id: %v", err)
	}
	if err := bob.LeaveBoard(ctxS, board); err != nil {
		t.Fatal(err)
	}
	if got, _ := alice.ListShares(ctxS, board); len(got) != 0 {
		t.Fatalf("after leaving: %+v", got)
	}
}

func TestSharingNeverTellsWhetherAnAccountExists(t *testing.T) {
	s, alice, _, board := sharing(t)
	share(t, alice, board, "bob@example.com", AccessView)
	share(t, alice, board, "carol@example.com", AccessView)
	got, err := alice.ListShares(ctxS, board)
	if err != nil || len(got) != 2 || got[0].Mode != got[1].Mode {
		t.Fatalf("%+v, %v", got, err)
	}
	// The share waits for the account.
	carol := s.As(newUser(t, s, "carol"))
	if _, err := carol.Board(ctxS, board); err != nil {
		t.Fatalf("an account created later: %v", err)
	}
}

func TestShareValidationAndLimit(t *testing.T) {
	_, alice, _, board := sharing(t)
	for _, c := range []struct {
		who, mode  string
		byUsername bool
	}{
		{"nope", AccessView, false},
		{"a@example.com", "owner", false},
		{"a@example.com", AccessView, true},
		{"alice@example.com", AccessView, false},
		{"Alice", AccessView, true},
	} {
		if _, err := (&Account{DB: alice.DB, uid: alice.uid, ByUsername: c.byUsername}).ShareBoard(ctxS, board, c.who, c.mode); !errors.Is(err, ErrInvalid) {
			t.Errorf("%+v: %v", c, err)
		}
	}
	for i := range maxShares {
		share(t, alice, board, fmt.Sprintf("p%d@example.com", i), AccessView)
	}
	if _, err := alice.ShareBoard(ctxS, board, "extra@example.com", AccessView); !errors.Is(err, ErrConflict) {
		t.Errorf("over the limit: %v", err)
	}
	share(t, alice, board, "p0@example.com", AccessEdit)
}

func TestSharingByUsername(t *testing.T) {
	_, alice, bob, board := sharing(t)
	alice.ByUsername, bob.ByUsername = true, true
	if _, err := alice.ShareBoard(ctxS, board, "Bob", AccessEdit); err != nil {
		t.Fatal(err)
	}
	if _, err := bob.Board(ctxS, board); err != nil {
		t.Fatal(err)
	}
}

func TestAccountChangesAndShares(t *testing.T) {
	s, alice, bob, board := sharing(t)
	share(t, alice, board, "bob@example.com", AccessView)

	no, yes, admin, user := false, true, RoleAdmin, RoleUser
	if err := s.UpdateUser(ctxS, alice.uid, UserUpdate{Active: &no}); err != nil {
		t.Fatal(err)
	}
	if _, err := bob.Board(ctxS, board); err != nil {
		t.Fatalf("a deactivated owner: %v", err)
	}
	if err := s.UpdateUser(ctxS, alice.uid, UserUpdate{Active: &yes}); err != nil {
		t.Fatal(err)
	}

	// Another admin, so bob can stop being one.
	if _, err := s.DB.Exec(`INSERT INTO users(username,password_hash,role) VALUES('root','h','admin')`); err != nil {
		t.Fatal(err)
	}
	none := ""
	if err := s.UpdateUser(ctxS, bob.uid, UserUpdate{Role: &admin, Email: &none}); err != nil {
		t.Fatal(err)
	}
	mail := "bob@example.com"
	if err := s.UpdateUser(ctxS, bob.uid, UserUpdate{Role: &user, Email: &mail}); err != nil {
		t.Fatal(err)
	}
	if _, err := bob.Board(ctxS, board); !errors.Is(err, ErrNotFound) {
		t.Fatalf("after having been an admin: %v", err)
	}

	share(t, alice, board, "bob@example.com", AccessView)
	if err := s.DeleteUser(ctxS, alice.uid); err != nil {
		t.Fatal(err)
	}
	if list, _ := bob.ListBoards(ctxS); len(list) != 1 {
		t.Fatalf("boards of a deleted owner must be gone: %+v", list)
	}
}

func TestSharesMatchOnlyTheCurrentSignInMode(t *testing.T) {
	_, alice, bob, board := sharing(t)
	alice.ByUsername = true
	share(t, alice, board, "bob", AccessEdit)
	// A provider is configured later: the username must not reach whoever holds it now.
	if _, err := bob.Board(ctxS, board); !errors.Is(err, ErrNotFound) {
		t.Fatalf("username share with a provider: %v", err)
	}
	if list, err := bob.ListBoards(ctxS); err != nil || len(list) != 1 {
		t.Fatalf("listed: %+v, %v", list, err)
	}
	if err := bob.LeaveBoard(ctxS, board); !errors.Is(err, ErrNotFound) {
		t.Fatalf("leave: %v", err)
	}
}

func TestAShareForAnAdminDoesNotStartWorkingLater(t *testing.T) {
	s, alice, bob, board := sharing(t)
	if _, err := s.DB.Exec(`UPDATE users SET role='admin' WHERE id=?`, bob.uid); err != nil {
		t.Fatal(err)
	}
	if _, err := s.DB.Exec(`INSERT INTO users(username,password_hash,role) VALUES('root','h','admin')`); err != nil {
		t.Fatal(err)
	}
	share(t, alice, board, "bob@example.com", AccessView)
	user := RoleUser
	if err := s.UpdateUser(ctxS, bob.uid, UserUpdate{Role: &user}); err != nil {
		t.Fatal(err)
	}
	if _, err := bob.Board(ctxS, board); !errors.Is(err, ErrNotFound) {
		t.Fatalf("after demotion: %v", err)
	}
}
