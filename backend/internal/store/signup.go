package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

// ErrSignupFull means there is no room for another self-registered account.
var ErrSignupFull = errors.New("signup full")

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

// signUp creates the account a person gets by signing in with Google or Microsoft for the first time: a regular user with
// their trusted email and no password, recorded in the activity log. It runs inside the caller's transaction, and
// the database has one connection, so simultaneous sign-ins cannot overshoot the limit.
func (s *Store) signUp(ctx context.Context, tx *sql.Tx, provider Provider, email string, maxUsers int, ip string) (*User, error) {
	n, err := countRegularUsers(ctx, tx)
	if err != nil {
		return nil, err
	}
	if n >= maxUsers {
		return nil, ErrSignupFull
	}
	name, err := freeUsername(ctx, tx, email)
	if err != nil {
		return nil, err
	}
	u, err := createUser(ctx, tx, NewUser{Username: name, Email: email, Role: RoleUser})
	if err != nil {
		return nil, err
	}
	if err := s.audit(ctx, tx, Actor{ID: u.ID, Name: u.Username, IP: ip}, "user.signup", u.ID, u.Username, string(provider)); err != nil {
		return nil, err
	}
	return u, nil
}
