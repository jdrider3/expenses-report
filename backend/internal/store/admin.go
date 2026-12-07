package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
)

// unknownActor stands in for a sign-in attempt whose username is not an account. The attempted name is never
// stored: people sometimes type their password into the username field.
const unknownActor = "(desconocido)"

const (
	auditRetention   = 90 * 24 * time.Hour
	auditDefaultPage = 50
	auditMaxPage     = 200
)

// Actor is who is performing an admin action: the admin's account and where the request came from.
type Actor struct {
	ID   int64
	Name string
	IP   string
}

// AuditEvent is one line of the activity log.
type AuditEvent struct {
	ID     int64  `json:"id"`
	At     string `json:"at"`
	Actor  string `json:"actor"`
	Action string `json:"action"`
	Target string `json:"target,omitempty"`
	Detail string `json:"detail,omitempty"`
	IP     string `json:"ip,omitempty"`
}

var errSelf = fmt.Errorf("%w: no puedes hacer esto con tu propia cuenta", ErrConflict)

// audit records an event inside the transaction of the change it describes, so neither exists without the other.
func (s *Store) audit(ctx context.Context, tx *sql.Tx, a Actor, action string, targetID int64, target, detail string) error {
	_, err := tx.ExecContext(ctx,
		`INSERT INTO audit_log(at,actor_id,actor,action,target_id,target,detail,ip) VALUES(?,NULLIF(?,0),?,?,NULLIF(?,0),?,?,?)`,
		s.now().Unix(), a.ID, a.Name, action, targetID, target, detail, a.IP)
	if err != nil {
		return fmt.Errorf("record audit event: %w", err)
	}
	return nil
}

func describeAccount(u *User, loginWithPassword bool) string {
	login := "external"
	if loginWithPassword {
		login = "password"
	}
	return fmt.Sprintf("role=%s email=%s login=%s", u.Role, orNone(u.Email), login)
}

func orNone(v string) string {
	if v == "" {
		return "(none)"
	}
	return v
}

// AdminCreateUser creates an account on behalf of an admin and records it.
func (s *Store) AdminCreateUser(ctx context.Context, actor Actor, in NewUser) (*User, error) {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	u, err := createUser(ctx, tx, in)
	if err != nil {
		return nil, err
	}
	if err := s.audit(ctx, tx, actor, "user.create", u.ID, u.Username, describeAccount(u, u.HasPassword)); err != nil {
		return nil, err
	}
	return u, tx.Commit()
}

// AdminUpdateUser changes an account's role, email or active flag on behalf of an admin and records each kind of
// change. An admin cannot demote or deactivate their own account.
func (s *Store) AdminUpdateUser(ctx context.Context, actor Actor, id int64, in UserUpdate) (*User, error) {
	if actor.ID == id && ((in.Role != nil && *in.Role != RoleAdmin) || (in.Active != nil && !*in.Active)) {
		return nil, errSelf
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	before, after, err := updateUser(ctx, tx, id, in)
	if err != nil {
		return nil, err
	}
	var changes []string
	if before.Role != after.Role {
		changes = append(changes, fmt.Sprintf("role: %s -> %s", before.Role, after.Role))
	}
	if before.Email != after.Email {
		changes = append(changes, fmt.Sprintf("email: %s -> %s", orNone(before.Email), orNone(after.Email)))
	}
	if len(changes) > 0 {
		if err := s.audit(ctx, tx, actor, "user.update", id, after.Username, strings.Join(changes, "; ")); err != nil {
			return nil, err
		}
	}
	if before.Active != after.Active {
		action := "user.activate"
		if !after.Active {
			action = "user.deactivate"
		}
		if err := s.audit(ctx, tx, actor, action, id, after.Username, ""); err != nil {
			return nil, err
		}
	}
	return after, tx.Commit()
}

// AdminSetPassword replaces an account's password on behalf of an admin. The user must choose their own at the
// next login and every session of the account ends. An admin changes their own password from the account menu,
// not here, and an account created without a password is not given a password (that would change how it signs in).
func (s *Store) AdminSetPassword(ctx context.Context, actor Actor, id int64, hash string) error {
	if actor.ID == id {
		return errSelf
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	u, err := scanUser(tx.QueryRowContext(ctx, `SELECT `+userColumns+` FROM users WHERE id=?`, id))
	if err != nil {
		return err
	}
	if !u.HasPassword {
		return fmt.Errorf("%w: esta cuenta no usa contraseña", ErrConflict)
	}
	if err := setPassword(ctx, tx, id, hash, true); err != nil {
		return err
	}
	name := u.Username
	if err := s.audit(ctx, tx, actor, "user.password_reset", id, name, ""); err != nil {
		return err
	}
	return tx.Commit()
}

// AdminDeleteUser removes an account and all its data on behalf of an admin and records it. An admin cannot
// delete their own account.
func (s *Store) AdminDeleteUser(ctx context.Context, actor Actor, id int64) error {
	if actor.ID == id {
		return errSelf
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	u, err := deleteUser(ctx, tx, id)
	if err != nil {
		return err
	}
	if err := s.audit(ctx, tx, actor, "user.delete", id, u.Username, describeAccount(u, u.HasPassword)); err != nil {
		return err
	}
	return tx.Commit()
}

// RecordLogin logs a sign-in attempt (method is "password", "google" or "microsoft"). The username is kept only when it
// belongs to an account.
func (s *Store) RecordLogin(ctx context.Context, ip, username string, ok bool, method string) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	actor := Actor{Name: unknownActor, IP: ip}
	var id int64
	var name string
	switch err := tx.QueryRowContext(ctx, `SELECT id,username FROM users WHERE username=?`, strings.TrimSpace(username)).Scan(&id, &name); err {
	case nil:
		actor.ID, actor.Name = id, name
	case sql.ErrNoRows:
	default:
		return err
	}
	action := "login.failure"
	if ok {
		action = "login.success"
	}
	if err := s.audit(ctx, tx, actor, action, 0, "", method); err != nil {
		return err
	}
	return tx.Commit()
}

// ListAudit returns events newest first. before is the id of the last event of the previous page (0 for the
// first page); limit defaults to 50 and is capped at 200.
func (s *Store) ListAudit(ctx context.Context, limit int, before int64) ([]AuditEvent, error) {
	if limit <= 0 {
		limit = auditDefaultPage
	}
	if limit > auditMaxPage {
		limit = auditMaxPage
	}
	rows, err := s.DB.QueryContext(ctx,
		`SELECT id,at,actor,action,COALESCE(target,''),detail,ip FROM audit_log WHERE (?1=0 OR id<?1) ORDER BY id DESC LIMIT ?2`, before, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AuditEvent{}
	for rows.Next() {
		var e AuditEvent
		var at int64
		if err := rows.Scan(&e.ID, &at, &e.Actor, &e.Action, &e.Target, &e.Detail, &e.IP); err != nil {
			return nil, err
		}
		e.At = time.Unix(at, 0).UTC().Format(time.RFC3339)
		out = append(out, e)
	}
	return out, rows.Err()
}

// PurgeAudit removes events older than the retention period (90 days).
func (s *Store) PurgeAudit(ctx context.Context) error {
	_, err := s.DB.ExecContext(ctx, `DELETE FROM audit_log WHERE at<?`, s.now().Add(-auditRetention).Unix())
	return err
}
