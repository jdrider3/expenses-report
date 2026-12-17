package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"strings"
)

// ErrDenied means an external identity may not sign in. The wrapped text says why, for the log only: callers show
// the same generic message for every reason, so the answer does not reveal which emails have accounts.
var ErrDenied = errors.New("access denied")

func denied(reason string) error { return fmt.Errorf("%w: %s", ErrDenied, reason) }

// Provider is who vouches for an external identity.
type Provider string

const (
	Google    Provider = "google"
	Microsoft Provider = "microsoft"
)

// subColumns is where each provider's stable subject is kept. Only these constants ever reach the SQL.
var subColumns = map[Provider]string{Google: "google_sub", Microsoft: "microsoft_sub"}

// ExternalIdentity is a sign-in the provider has verified. EmailTrusted says the provider vouches for the address.
type ExternalIdentity struct {
	Provider     Provider
	Subject      string
	Email        string
	EmailTrusted bool
}

// LoginExternal returns the account an external identity may use.
//
// An identity already linked to an account (by the provider's stable subject) signs in to it, whatever email the
// provider reports now. Otherwise the email must be trusted and belong to an active regular user that is not yet linked
// to another identity of that provider; that first login links it, so Google and Microsoft with one address share the
// account. When maxUsers is above zero, a trusted email that no account has gets a new account without password (created
// reports that), unless there are already maxUsers regular accounts, which is ErrSignupFull. Admins and inactive
// accounts are refused. ip is only for the activity log.
func (s *Store) LoginExternal(ctx context.Context, id ExternalIdentity, maxUsers int, ip string) (u *User, created bool, err error) {
	column, ok := subColumns[id.Provider]
	if !ok {
		return nil, false, denied("unknown provider")
	}
	if id.Subject == "" {
		return nil, false, denied("no subject")
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, false, err
	}
	defer tx.Rollback()

	u, err = scanUser(tx.QueryRowContext(ctx, `SELECT `+userColumns+` FROM users WHERE `+column+`=?`, id.Subject))
	switch {
	case err == nil:
		if err := mayUseExternal(u); err != nil {
			return nil, false, err
		}
		return u, false, tx.Commit()
	case !errors.Is(err, ErrNotFound):
		return nil, false, err
	}

	email := strings.TrimSpace(id.Email)
	if email == "" {
		return nil, false, denied("no email")
	}
	if !id.EmailTrusted {
		return nil, false, denied("the provider does not vouch for this email address")
	}
	var linked sql.NullString
	u, err = scanUserWith(tx.QueryRowContext(ctx, `SELECT `+userColumns+`,`+column+` FROM users WHERE email=?`, email), &linked)
	switch {
	case errors.Is(err, ErrNotFound):
		if maxUsers <= 0 {
			return nil, false, denied("no account has this email")
		}
		if u, err = s.signUp(ctx, tx, id.Provider, email, maxUsers, ip); err != nil {
			return nil, false, err
		}
		created = true
	case err != nil:
		return nil, false, err
	default:
		if err := mayUseExternal(u); err != nil {
			return nil, false, err
		}
		if linked.Valid {
			return nil, false, denied("account already linked to another identity of this provider")
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE users SET `+column+`=? WHERE id=? AND `+column+` IS NULL`, id.Subject, u.ID); err != nil {
		return nil, false, fmt.Errorf("link %s identity: %w", id.Provider, err)
	}
	if err := tx.Commit(); err != nil {
		return nil, false, err
	}
	return u, created, nil
}

func mayUseExternal(u *User) error {
	if u.Role != RoleUser {
		return denied("only regular users sign in this way")
	}
	if !u.Active {
		return denied("account is inactive")
	}
	return nil
}

// scanUserWith is scanUser for a query that selects one more column after the user columns.
func scanUserWith(r rowScanner, extra any) (*User, error) {
	var u User
	if err := r.Scan(&u.ID, &u.Username, &u.Email, &u.Role, &u.Active, &u.MustChangePassword, &u.HasPassword, &u.CreatedAt, &u.TourDone, extra); err != nil {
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
