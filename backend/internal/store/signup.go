package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
)

// ErrSignupFull means there is no room for another self-registered account.
var ErrSignupFull = errors.New("signup full")

// ValidUsername reports whether name (ignoring surrounding spaces) can be used for an account.
func ValidUsername(name string) bool { return usernameRe.MatchString(strings.TrimSpace(name)) }

// countRegularUsers is how many accounts count toward the signup limit: every regular user, active or not.
func countRegularUsers(ctx context.Context, q interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}) (int, error) {
	var n int
	if err := q.QueryRowContext(ctx, `SELECT COUNT(*) FROM users WHERE role=?`, RoleUser).Scan(&n); err != nil {
		return 0, fmt.Errorf("count users: %w", err)
	}
	return n, nil
}

// SignupHasRoom reports whether another account fits under maxUsers.
func (s *Store) SignupHasRoom(ctx context.Context, maxUsers int) (bool, error) {
	n, err := countRegularUsers(ctx, s.DB)
	return err == nil && n < maxUsers, err
}

// SignUp creates the account a person registers for themselves: a regular user with a password of their own
// choosing. It never stores an email: nothing has verified it, and Google sign-in trusts account emails. The
// count and the insert share a transaction (and the database has one connection), so the limit cannot be
// overshot by simultaneous requests.
func (s *Store) SignUp(ctx context.Context, username, passwordHash string, maxUsers int, ip string) (*User, error) {
	if passwordHash == "" {
		return nil, fmt.Errorf("%w: la cuenta necesita contraseña", ErrInvalid)
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	u, err := s.signUp(ctx, tx, NewUser{Username: username, Role: RoleUser, PasswordHash: passwordHash}, maxUsers, ip, "password")
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return u, nil
}

// signUpGoogle creates a Google-only account for a verified email, inside the caller's transaction.
func (s *Store) signUpGoogle(ctx context.Context, tx *sql.Tx, email string, maxUsers int, ip string) (*User, error) {
	name, err := freeUsername(ctx, tx, email)
	if err != nil {
		return nil, err
	}
	return s.signUp(ctx, tx, NewUser{Username: name, Email: email, Role: RoleUser}, maxUsers, ip, "google")
}

// signUp checks the limit, creates the account and records it in the activity log.
func (s *Store) signUp(ctx context.Context, tx *sql.Tx, in NewUser, maxUsers int, ip, method string) (*User, error) {
	n, err := countRegularUsers(ctx, tx)
	if err != nil {
		return nil, err
	}
	if n >= maxUsers {
		return nil, ErrSignupFull
	}
	u, err := createUser(ctx, tx, in)
	if err != nil {
		return nil, err
	}
	if err := s.audit(ctx, tx, Actor{ID: u.ID, Name: u.Username, IP: ip}, "user.signup", u.ID, u.Username, method); err != nil {
		return nil, err
	}
	return u, nil
}
