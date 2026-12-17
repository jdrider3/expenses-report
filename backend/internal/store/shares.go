package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
)

const maxShares = 10

// owned fails with ErrNotFound unless the board is the user's own: only the owner manages who it is shared with.
func (a *Account) owned(ctx context.Context, tx *sql.Tx, board int64) error {
	var id int64
	err := tx.QueryRowContext(ctx, `SELECT id FROM boards WHERE id=? AND user_id=?`, board, a.uid).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("check board owner: %w", err)
	}
	return nil
}

// ListShares returns who a board of the user is shared with, oldest first.
func (a *Account) ListShares(ctx context.Context, board int64) ([]Share, error) {
	out := []Share{}
	err := a.inTx(ctx, func(tx *sql.Tx) error {
		if err := a.owned(ctx, tx, board); err != nil {
			return err
		}
		rows, err := tx.QueryContext(ctx, `SELECT id,grantee,mode FROM board_shares WHERE board_id=? ORDER BY id`, board)
		if err != nil {
			return fmt.Errorf("list shares: %w", err)
		}
		defer rows.Close()
		for rows.Next() {
			var s Share
			if err := rows.Scan(&s.ID, &s.Email, &s.Mode); err != nil {
				return fmt.Errorf("list shares: %w", err)
			}
			out = append(out, s)
		}
		return rows.Err()
	})
	return out, err
}

// ShareBoard shares a board of the user, or changes the mode of an existing share. grantee is an email, or a username
// when a.ByUsername. It deliberately never checks that such an account exists.
func (a *Account) ShareBoard(ctx context.Context, board int64, grantee, mode string) (Share, error) {
	out := Share{Email: strings.ToLower(strings.TrimSpace(grantee)), Mode: mode}
	err := a.inTx(ctx, func(tx *sql.Tx) error {
		if err := a.owned(ctx, tx, board); err != nil {
			return err
		}
		if !inList(mode, AccessView, AccessEdit) {
			return fmt.Errorf("%w: permiso desconocido", ErrInvalid)
		}
		if a.ByUsername && !usernameRe.MatchString(out.Email) {
			return fmt.Errorf("%w: escribe un usuario válido", ErrInvalid)
		}
		if !a.ByUsername && !validEmail(out.Email) {
			return fmt.Errorf("%w: escribe un correo válido", ErrInvalid)
		}
		var self bool
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*)>0 FROM users WHERE id=?1 AND (email=?2 OR username=?2)`, a.uid, out.Email).Scan(&self); err != nil {
			return fmt.Errorf("share board: %w", err)
		}
		if self {
			return fmt.Errorf("%w: no puedes compartir un tablero contigo", ErrInvalid)
		}
		var others int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM board_shares WHERE board_id=? AND grantee<>?`, board, out.Email).Scan(&others); err != nil {
			return fmt.Errorf("share board: %w", err)
		}
		if others >= maxShares {
			return fmt.Errorf("%w: puedes compartir un tablero con máximo %d personas", ErrConflict, maxShares)
		}
		if err := tx.QueryRowContext(ctx, `INSERT INTO board_shares(board_id,grantee,mode) VALUES(?,?,?)
			ON CONFLICT(board_id,grantee) DO UPDATE SET mode=excluded.mode RETURNING id`, board, out.Email, mode).Scan(&out.ID); err != nil {
			return fmt.Errorf("share board: %w", err)
		}
		return nil
	})
	if err == nil {
		signal(a.wake) // the same for any grantee, see Store.Wake
	}
	return out, err
}

// Unshare removes one share of a board of the user.
func (a *Account) Unshare(ctx context.Context, board, share int64) error {
	return a.inTx(ctx, func(tx *sql.Tx) error {
		if err := a.owned(ctx, tx, board); err != nil {
			return err
		}
		// Their notifications of this board go with the share (they are also hidden on every read, see Account.visible).
		if _, err := tx.ExecContext(ctx, `DELETE FROM notifications WHERE board_id=?1 AND user_id IN
			(SELECT u.id FROM users u JOIN board_shares s ON s.id=?2 AND s.board_id=?1 AND s.grantee=u.`+shareColumn(a.ByUsername)+`)`, board, share); err != nil {
			return fmt.Errorf("remove notifications: %w", err)
		}
		return checkRows(tx.ExecContext(ctx, `DELETE FROM board_shares WHERE id=? AND board_id=?`, share, board))
	})
}

// LeaveBoard removes a board someone else shared with the user.
func (a *Account) LeaveBoard(ctx context.Context, board int64) error {
	return a.inTx(ctx, func(tx *sql.Tx) error {
		if err := checkRows(tx.ExecContext(ctx, `DELETE FROM board_shares WHERE board_id=?2 AND id IN (SELECT s.id `+a.sharedWithMe()+`)`, a.uid, board)); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM notifications WHERE board_id=? AND user_id=?`, board, a.uid); err != nil {
			return fmt.Errorf("remove notifications: %w", err)
		}
		return nil
	})
}
