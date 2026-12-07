package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"strings"
)

// ErrDenied means a Google identity may not sign in. The wrapped text says why, for the log only: callers show
// the same generic message for every reason, so the answer does not reveal which emails have accounts.
var ErrDenied = errors.New("access denied")

func denied(reason string) error { return fmt.Errorf("%w: %s", ErrDenied, reason) }

// LoginWithGoogle returns the account a verified Google identity may use, without ever creating one.
//
// An identity already linked to an account (by Google's stable subject, sub) signs in to it, whatever email
// Google reports now. Otherwise the verified email must belong to an active regular user that is not yet linked
// to another identity; that first login links it. Admins, inactive accounts and unknown emails are refused.
func (s *Store) LoginWithGoogle(ctx context.Context, sub, email string) (*User, error) {
	u, _, err := s.LoginOrSignUpWithGoogle(ctx, sub, email, 0, "")
	return u, err
}

// LoginOrSignUpWithGoogle is LoginWithGoogle with self-service signup: when maxUsers is above zero, a verified email
// that no account has gets a new Google-only account (created reports that), unless there are already maxUsers
// regular accounts, which is ErrSignupFull. ip is only for the activity log.
func (s *Store) LoginOrSignUpWithGoogle(ctx context.Context, sub, email string, maxUsers int, ip string) (u *User, created bool, err error) {
	if sub == "" {
		return nil, false, denied("no subject")
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, false, err
	}
	defer tx.Rollback()

	u, err = scanUser(tx.QueryRowContext(ctx, `SELECT `+userColumns+` FROM users WHERE google_sub=?`, sub))
	switch {
	case err == nil:
		if err := mayUseGoogle(u); err != nil {
			return nil, false, err
		}
		return u, false, tx.Commit()
	case !errors.Is(err, ErrNotFound):
		return nil, false, err
	}

	email = strings.TrimSpace(email)
	if email == "" {
		return nil, false, denied("no email")
	}
	var linked sql.NullString
	u, err = scanUserWith(tx.QueryRowContext(ctx, `SELECT `+userColumns+`,google_sub FROM users WHERE email=?`, email), &linked)
	switch {
	case errors.Is(err, ErrNotFound):
		if maxUsers <= 0 {
			return nil, false, denied("email not on the allowlist")
		}
		if u, err = s.signUpGoogle(ctx, tx, email, maxUsers, ip); err != nil {
			return nil, false, err
		}
		created = true
	case err != nil:
		return nil, false, err
	default:
		if err := mayUseGoogle(u); err != nil {
			return nil, false, err
		}
		if linked.Valid {
			return nil, false, denied("account already linked to another Google identity")
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE users SET google_sub=? WHERE id=? AND google_sub IS NULL`, sub, u.ID); err != nil {
		return nil, false, fmt.Errorf("link google identity: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return nil, false, err
	}
	return u, created, nil
}

func mayUseGoogle(u *User) error {
	if u.Role != RoleUser {
		return denied("only regular users sign in with Google")
	}
	if !u.Active {
		return denied("account is inactive")
	}
	return nil
}

// scanUserWith is scanUser for a query that selects one more column after the user columns.
func scanUserWith(r rowScanner, extra any) (*User, error) {
	var u User
	if err := r.Scan(&u.ID, &u.Username, &u.Email, &u.Role, &u.Active, &u.MustChangePassword, &u.HasPassword, &u.CreatedAt, extra); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return &u, nil
}

var notUsernameChars = regexp.MustCompile(`[^A-Za-z0-9._-]+`)

// usernameFromEmail turns the part before the @ into a valid username (possibly suffixed to be unique).
func usernameFromEmail(email string, taken func(string) bool) string {
	local, _, _ := strings.Cut(email, "@")
	base := notUsernameChars.ReplaceAllString(local, "")
	if base == "" {
		base = "usuario"
	}
	if len(base) > 60 {
		base = base[:60]
	}
	name := base
	for n := 2; taken(name); n++ {
		name = fmt.Sprintf("%s-%d", base, n)
	}
	return name
}

// freeUsername is usernameFromEmail checked against the accounts that exist.
func freeUsername(ctx context.Context, tx *sql.Tx, email string) (string, error) {
	var lookupErr error
	name := usernameFromEmail(email, func(candidate string) bool {
		var taken bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE username=?)`, candidate).Scan(&taken); err != nil {
			lookupErr = err
			return false
		}
		return taken
	})
	return name, lookupErr
}

// EnsureGoogleUsers makes sure every email on the list has an account, creating a regular Google-only user for
// each one that does not (they get the example plantillas, and no password). Emails that already belong to an
// account, blank entries and case-insensitive duplicates are skipped. It returns the usernames it created. The
// list is checked first, so an invalid email creates nothing.
func (s *Store) EnsureGoogleUsers(ctx context.Context, emails []string) ([]string, error) {
	var list []string
	seen := map[string]bool{}
	for _, e := range emails {
		e = strings.TrimSpace(e)
		if e == "" || seen[strings.ToLower(e)] {
			continue
		}
		if !validEmail(e) {
			return nil, fmt.Errorf("%w: correo inválido %q", ErrInvalid, e)
		}
		seen[strings.ToLower(e)] = true
		list = append(list, e)
	}

	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	created := []string{}
	for _, email := range list {
		var exists bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE email=?)`, email).Scan(&exists); err != nil {
			return nil, err
		}
		if exists {
			continue
		}
		name, err := freeUsername(ctx, tx, email)
		if err != nil {
			return nil, err
		}
		if _, err := createUser(ctx, tx, NewUser{Username: name, Email: email, Role: RoleUser}); err != nil {
			return nil, err
		}
		created = append(created, name)
	}
	return created, tx.Commit()
}
