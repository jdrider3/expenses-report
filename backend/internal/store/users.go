package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"finanzas/internal/db"
)

// Account roles. The admin only manages accounts and never holds financial data.
const (
	RoleAdmin = "admin"
	RoleUser  = "user"
)

// Session limits: a session ends after a week without use, and never lasts more than 30 days.
const (
	sessionIdle     = 7 * 24 * time.Hour
	sessionAbsolute = 30 * 24 * time.Hour
)

var (
	usernameRe = regexp.MustCompile(`^[A-Za-z0-9._-]{1,64}$`)
	emailRe    = regexp.MustCompile(`^[^@\s]+@[^@\s]+\.[^@\s]+$`)
)

// User is an account. The password hash never leaves the store except through UserByUsername.
type User struct {
	ID                 int64  `json:"id"`
	Username           string `json:"username"`
	Email              string `json:"email,omitempty"`
	Role               string `json:"role"`
	Active             bool   `json:"active"`
	MustChangePassword bool   `json:"mustChangePassword"`
	// HasPassword is false for accounts that can only sign in with Google or Microsoft.
	HasPassword bool   `json:"hasPassword"`
	CreatedAt   string `json:"createdAt"`
	// TourDone is true once the person has finished or skipped the first-run guide.
	TourDone bool `json:"tourDone"`
}

// NewUser describes an account to create. PasswordHash is already hashed; empty means no password.
type NewUser struct {
	Username, Email, Role, PasswordHash string
	MustChangePassword                  bool
}

// UserUpdate changes the fields that are set. An empty Email clears it.
type UserUpdate struct {
	Role   *string
	Email  *string
	Active *bool
}

func (s *Store) now() time.Time { return nowFrom(s.Now) }

func validEmail(e string) bool { return len(e) <= 254 && emailRe.MatchString(e) }

func isUnique(err error) bool {
	return err != nil && strings.Contains(err.Error(), "UNIQUE constraint failed")
}

// checkAccount enforces what makes an account usable: the admin is password-only, and every account
// needs some way to sign in.
func checkAccount(role, email string, hasPassword bool) error {
	switch role {
	case RoleAdmin:
		if email != "" {
			return fmt.Errorf("%w: el administrador no tiene correo", ErrInvalid)
		}
		if !hasPassword {
			return fmt.Errorf("%w: el administrador necesita contraseña", ErrInvalid)
		}
	case RoleUser:
		if email == "" && !hasPassword {
			return fmt.Errorf("%w: la cuenta necesita contraseña o correo", ErrInvalid)
		}
	default:
		return fmt.Errorf("%w: rol desconocido %q", ErrInvalid, role)
	}
	if email != "" && !validEmail(email) {
		return fmt.Errorf("%w: correo inválido", ErrInvalid)
	}
	return nil
}

const userColumns = `id,username,COALESCE(email,''),role,active,must_change_password,password_hash<>'',created_at,tour_done`

type rowScanner interface{ Scan(dest ...any) error }

func scanUser(r rowScanner) (*User, error) {
	var u User
	if err := r.Scan(&u.ID, &u.Username, &u.Email, &u.Role, &u.Active, &u.MustChangePassword, &u.HasPassword, &u.CreatedAt, &u.TourDone); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return &u, nil
}

// CreateUser adds an account. A regular user also gets the example plantillas.
func (s *Store) CreateUser(ctx context.Context, in NewUser) (*User, error) {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	u, err := createUser(ctx, tx, in)
	if err != nil {
		return nil, err
	}
	return u, tx.Commit()
}

// createUser is CreateUser inside a transaction the caller owns.
func createUser(ctx context.Context, tx *sql.Tx, in NewUser) (*User, error) {
	in.Username = strings.TrimSpace(in.Username)
	in.Email = strings.TrimSpace(in.Email)
	if !usernameRe.MatchString(in.Username) {
		return nil, fmt.Errorf("%w: el usuario debe tener 1 a 64 letras, números, punto, guion o guion bajo", ErrInvalid)
	}
	if err := checkAccount(in.Role, in.Email, in.PasswordHash != ""); err != nil {
		return nil, err
	}
	res, err := tx.ExecContext(ctx, `INSERT INTO users(username,email,password_hash,role,must_change_password) VALUES(?,NULLIF(?,''),?,?,?)`,
		in.Username, in.Email, in.PasswordHash, in.Role, in.MustChangePassword)
	if isUnique(err) {
		return nil, fmt.Errorf("%w: el usuario o el correo ya existe", ErrConflict)
	}
	if err != nil {
		return nil, fmt.Errorf("create user: %w", err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return nil, fmt.Errorf("create user: %w", err)
	}
	if in.Role == RoleUser {
		if err := db.StartBoard(ctx, tx, id); err != nil {
			return nil, fmt.Errorf("seed user: %w", err)
		}
	}
	return scanUser(tx.QueryRowContext(ctx, `SELECT `+userColumns+` FROM users WHERE id=?`, id))
}

// SetTourDone records that the person finished or skipped the first-run guide (false brings it back).
func (s *Store) SetTourDone(ctx context.Context, userID int64, done bool) error {
	res, err := s.DB.ExecContext(ctx, `UPDATE users SET tour_done=? WHERE id=?`, done, userID)
	if err != nil {
		return fmt.Errorf("set tour done: %w", err)
	}
	if n, err := res.RowsAffected(); err != nil || n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) GetUser(ctx context.Context, id int64) (*User, error) {
	return scanUser(s.DB.QueryRowContext(ctx, `SELECT `+userColumns+` FROM users WHERE id=?`, id))
}

// UserByUsername returns the account and its password hash for logging in (case-insensitive).
func (s *Store) UserByUsername(ctx context.Context, username string) (*User, string, error) {
	var hash string
	var u User
	err := s.DB.QueryRowContext(ctx, `SELECT `+userColumns+`,password_hash FROM users WHERE username=?`, username).
		Scan(&u.ID, &u.Username, &u.Email, &u.Role, &u.Active, &u.MustChangePassword, &u.HasPassword, &u.CreatedAt, &u.TourDone, &hash)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, "", ErrNotFound
	}
	if err != nil {
		return nil, "", err
	}
	return &u, hash, nil
}

func (s *Store) UserByEmail(ctx context.Context, email string) (*User, error) {
	return scanUser(s.DB.QueryRowContext(ctx, `SELECT `+userColumns+` FROM users WHERE email=?`, email))
}

func (s *Store) ListUsers(ctx context.Context) ([]User, error) {
	rows, err := s.DB.QueryContext(ctx, `SELECT `+userColumns+` FROM users ORDER BY username`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []User{}
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *u)
	}
	return out, rows.Err()
}

// otherActiveAdmins counts the active admins besides id.
func otherActiveAdmins(ctx context.Context, tx *sql.Tx, id int64) (int, error) {
	var n int
	err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM users WHERE role=? AND active=1 AND id<>?`, RoleAdmin, id).Scan(&n)
	return n, err
}

var errLastAdmin = fmt.Errorf("%w: debe quedar al menos un administrador activo", ErrConflict)

// UpdateUser changes the role, email or active flag. Deactivating ends the account's sessions. The last
// active admin cannot be deactivated or demoted.
func (s *Store) UpdateUser(ctx context.Context, id int64, in UserUpdate) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, _, err := updateUser(ctx, tx, id, in); err != nil {
		return err
	}
	return tx.Commit()
}

// updateUser is UpdateUser inside a transaction the caller owns; it returns the account before and after.
func updateUser(ctx context.Context, tx *sql.Tx, id int64, in UserUpdate) (before, after *User, err error) {
	cur, err := scanUser(tx.QueryRowContext(ctx, `SELECT `+userColumns+` FROM users WHERE id=?`, id))
	if err != nil {
		return nil, nil, err
	}
	next := *cur
	if in.Role != nil {
		next.Role = *in.Role
	}
	if in.Email != nil {
		next.Email = strings.TrimSpace(*in.Email)
	}
	if in.Active != nil {
		next.Active = *in.Active
	}
	if err := checkAccount(next.Role, next.Email, cur.HasPassword); err != nil {
		return nil, nil, err
	}
	if cur.Role == RoleAdmin && cur.Active && (next.Role != RoleAdmin || !next.Active) {
		n, err := otherActiveAdmins(ctx, tx, id)
		if err != nil {
			return nil, nil, err
		}
		if n == 0 {
			return nil, nil, errLastAdmin
		}
	}
	_, err = tx.ExecContext(ctx, `UPDATE users SET role=?,email=NULLIF(?,''),active=? WHERE id=?`, next.Role, next.Email, next.Active, id)
	if isUnique(err) {
		return nil, nil, fmt.Errorf("%w: el correo ya está en uso", ErrConflict)
	}
	if err != nil {
		return nil, nil, fmt.Errorf("update user: %w", err)
	}
	// An admin never sees financial data, so what was shared with this person is gone for good, also what was added
	// while they were one: it must not start working when the role changes back.
	if cur.Role != next.Role {
		if _, err := tx.ExecContext(ctx, `DELETE FROM board_shares WHERE grantee=? OR grantee=?`, cur.Email, cur.Username); err != nil {
			return nil, nil, fmt.Errorf("remove shares: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM notifications WHERE user_id=?`, id); err != nil {
			return nil, nil, fmt.Errorf("remove notifications: %w", err)
		}
	}
	if cur.Active && !next.Active {
		if _, err := tx.ExecContext(ctx, `DELETE FROM sessions WHERE user_id=?`, id); err != nil {
			return nil, nil, err
		}
	}
	return cur, &next, nil
}

// DeleteUser removes the account with its sessions and all its financial data. The last active admin
// cannot be deleted.
func (s *Store) DeleteUser(ctx context.Context, id int64) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := deleteUser(ctx, tx, id); err != nil {
		return err
	}
	return tx.Commit()
}

// deleteUser is DeleteUser inside a transaction the caller owns; it returns the account that was removed.
func deleteUser(ctx context.Context, tx *sql.Tx, id int64) (*User, error) {
	cur, err := scanUser(tx.QueryRowContext(ctx, `SELECT `+userColumns+` FROM users WHERE id=?`, id))
	if err != nil {
		return nil, err
	}
	if cur.Role == RoleAdmin && cur.Active {
		n, err := otherActiveAdmins(ctx, tx, id)
		if err != nil {
			return nil, err
		}
		if n == 0 {
			return nil, errLastAdmin
		}
	}
	if err := checkRows(tx.ExecContext(ctx, `DELETE FROM users WHERE id=?`, id)); err != nil {
		return nil, err
	}
	return cur, nil
}

// SetPassword stores a new hash and ends every session of the account. mustChange forces the user to pick
// their own password at the next login (used when an admin sets it).
func (s *Store) SetPassword(ctx context.Context, id int64, hash string, mustChange bool) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := setPassword(ctx, tx, id, hash, mustChange); err != nil {
		return err
	}
	return tx.Commit()
}

func setPassword(ctx context.Context, tx *sql.Tx, id int64, hash string, mustChange bool) error {
	if err := checkRows(tx.ExecContext(ctx, `UPDATE users SET password_hash=?, must_change_password=? WHERE id=?`, hash, mustChange, id)); err != nil {
		return err
	}
	_, err := tx.ExecContext(ctx, `DELETE FROM sessions WHERE user_id=?`, id)
	return err
}

// ---------- Sessions ----------
// Tokens are stored hashed by the caller, so a leaked database cannot be replayed.

func (s *Store) CreateSession(ctx context.Context, userID int64, tokenHash string) error {
	now := s.now().Unix()
	_, err := s.DB.ExecContext(ctx, `INSERT INTO sessions(token_hash,user_id,created_at,last_seen) VALUES(?,?,?,?)`, tokenHash, userID, now, now)
	return err
}

// SessionUser returns the active account behind a session and renews its idle window. Expired sessions,
// and sessions of deactivated accounts, are ErrNotFound.
func (s *Store) SessionUser(ctx context.Context, tokenHash string) (*User, error) {
	now := s.now()
	var created, seen int64
	var uid int64
	err := s.DB.QueryRowContext(ctx, `SELECT s.user_id,s.created_at,s.last_seen FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND u.active=1`, tokenHash).
		Scan(&uid, &created, &seen)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if now.Sub(time.Unix(created, 0)) >= sessionAbsolute || now.Sub(time.Unix(seen, 0)) > sessionIdle {
		if _, err := s.DB.ExecContext(ctx, `DELETE FROM sessions WHERE token_hash=?`, tokenHash); err != nil {
			return nil, fmt.Errorf("remove expired session: %w", err)
		}
		return nil, ErrNotFound
	}
	if _, err := s.DB.ExecContext(ctx, `UPDATE sessions SET last_seen=? WHERE token_hash=?`, now.Unix(), tokenHash); err != nil {
		return nil, err
	}
	return s.GetUser(ctx, uid)
}

func (s *Store) DeleteSession(ctx context.Context, tokenHash string) error {
	_, err := s.DB.ExecContext(ctx, `DELETE FROM sessions WHERE token_hash=?`, tokenHash)
	return err
}

// PurgeSessions removes the sessions that have expired.
func (s *Store) PurgeSessions(ctx context.Context) error {
	now := s.now()
	_, err := s.DB.ExecContext(ctx, `DELETE FROM sessions WHERE created_at<? OR last_seen<?`,
		now.Add(-sessionAbsolute).Unix(), now.Add(-sessionIdle).Unix())
	return err
}
