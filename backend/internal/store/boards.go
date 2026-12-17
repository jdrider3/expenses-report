package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"finanzas/internal/db"
)

const (
	maxBoards    = 20
	maxBoardName = 60
)

// BoardIcons are the pictures a board can have; the first is the default. The frontend draws them (ui/boardIcons).
var BoardIcons = []string{"personal", "home", "savings", "family", "car", "travel", "business", "education"}

func checkIcon(icon string) error {
	if !inList(icon, BoardIcons...) {
		return fmt.Errorf("%w: icono desconocido", ErrInvalid)
	}
	return nil
}

// Account is one user's set of boards. Financial data is reached through Board.
type Account struct {
	DB *sql.DB
	// ByUsername says shares name people by username (no Google or Microsoft login) rather than by email.
	ByUsername bool
	uid        int64
	now        func() time.Time // the store's clock; nil means time.Now
	wake       func()           // see Store.Wake; may be nil
}

// As returns the boards of the user with that id.
func (s *Store) As(userID int64) *Account {
	return &Account{DB: s.DB, uid: userID, now: s.now, wake: s.nudge}
}

// sharedWithMe joins the shares (s) that name the user (u, bound to the first parameter). Only the column of the
// current sign-in mode is matched: a share by username left from local use must not reach whoever later signs up and is
// given that username.
func (a *Account) sharedWithMe() string {
	column := "u.email"
	if a.ByUsername {
		column = "u.username"
	}
	return `FROM board_shares s JOIN users u ON u.id=?1 AND s.grantee=` + column
}

// Board returns the data of a board the user owns or has been given. Any other board is ErrNotFound. The caller must
// refuse writes when the Scope is ReadOnly.
func (a *Account) Board(ctx context.Context, id int64) (*Scope, error) {
	var access sql.NullString
	// MIN prefers edit over view if two shares name the same person.
	err := a.DB.QueryRowContext(ctx, `SELECT CASE WHEN b.user_id=?1 THEN 'owner' ELSE (SELECT MIN(s.mode) `+a.sharedWithMe()+` WHERE s.board_id=b.id) END
		FROM boards b WHERE b.id=?2`, a.uid, id).Scan(&access)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && !access.Valid) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("open board: %w", err)
	}
	return &Scope{DB: a.DB, board: id, ReadOnly: access.String == AccessView, wake: a.wake}, nil
}

// ListBoards returns the user's own boards and then the ones shared with them, each group oldest first. A user without
// any of their own (an admin turned into a regular user) gets the default one, so there is always at least one.
func (a *Account) ListBoards(ctx context.Context) ([]Board, error) {
	if _, err := a.DB.ExecContext(ctx, `INSERT INTO boards(user_id,name) SELECT ?1,?2 WHERE NOT EXISTS (SELECT 1 FROM boards WHERE user_id=?1)`,
		a.uid, db.DefaultBoard); err != nil {
		return nil, fmt.Errorf("default board: %w", err)
	}
	rows, err := a.DB.QueryContext(ctx, `SELECT * FROM (SELECT id,name,icon,'owner' AS access,'' AS owner FROM boards WHERE user_id=?1
		UNION ALL
		SELECT b.id,b.name,b.icon,MIN(s.mode),COALESCE(o.email,o.username) `+a.sharedWithMe()+`
		JOIN boards b ON b.id=s.board_id AND b.user_id<>?1 JOIN users o ON o.id=b.user_id GROUP BY b.id
		) ORDER BY access<>'owner', id`, a.uid)
	if err != nil {
		return nil, fmt.Errorf("list boards: %w", err)
	}
	defer rows.Close()
	out := []Board{}
	for rows.Next() {
		var b Board
		if err := rows.Scan(&b.ID, &b.Name, &b.Icon, &b.Access, &b.Owner); err != nil {
			return nil, fmt.Errorf("list boards: %w", err)
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

// checkName trims the name and rejects an empty, long or repeated one (ignoring case; id is the board being renamed).
// The comparison is done here because SQLite only ignores case for unaccented letters.
func checkName(ctx context.Context, tx *sql.Tx, uid, id int64, name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" || utf8.RuneCountInString(name) > maxBoardName {
		return "", fmt.Errorf("%w: escribe un nombre de máximo %d caracteres", ErrInvalid, maxBoardName)
	}
	rows, err := tx.QueryContext(ctx, `SELECT name FROM boards WHERE user_id=? AND id<>?`, uid, id)
	if err != nil {
		return "", err
	}
	defer rows.Close()
	for rows.Next() {
		var other string
		if err := rows.Scan(&other); err != nil {
			return "", err
		}
		if strings.EqualFold(other, name) {
			return "", fmt.Errorf("%w: ya tienes un tablero con ese nombre", ErrInvalid)
		}
	}
	return name, rows.Err()
}

func (a *Account) inTx(ctx context.Context, fn func(tx *sql.Tx) error) error {
	tx, err := a.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback() //nolint:errcheck
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit()
}

// CreateBoard adds an empty board: no months, plantillas or debts. An empty icon means the default one.
func (a *Account) CreateBoard(ctx context.Context, name, icon string) (Board, error) {
	if icon == "" {
		icon = BoardIcons[0]
	}
	if err := checkIcon(icon); err != nil {
		return Board{}, err
	}
	b := Board{Icon: icon, Access: AccessOwner}
	err := a.inTx(ctx, func(tx *sql.Tx) error {
		var n int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM boards WHERE user_id=?`, a.uid).Scan(&n); err != nil {
			return err
		}
		if n >= maxBoards {
			return fmt.Errorf("%w: puedes tener máximo %d tableros", ErrConflict, maxBoards)
		}
		var err error
		if b.Name, err = checkName(ctx, tx, a.uid, 0, name); err != nil {
			return err
		}
		res, err := tx.ExecContext(ctx, `INSERT INTO boards(user_id,name,icon) VALUES(?,?,?)`, a.uid, b.Name, b.Icon)
		if err != nil {
			return fmt.Errorf("create board: %w", err)
		}
		b.ID, err = res.LastInsertId()
		return err
	})
	return b, err
}

// UpdateBoard changes the name of a board and its icon; an empty icon keeps the one it has.
func (a *Account) UpdateBoard(ctx context.Context, id int64, name, icon string) (Board, error) {
	if icon != "" {
		if err := checkIcon(icon); err != nil {
			return Board{}, err
		}
	}
	b := Board{ID: id, Access: AccessOwner}
	err := a.inTx(ctx, func(tx *sql.Tx) error {
		var err error
		if b.Name, err = checkName(ctx, tx, a.uid, id, name); err != nil {
			return err
		}
		err = tx.QueryRowContext(ctx, `UPDATE boards SET name=?, icon=COALESCE(NULLIF(?,''),icon) WHERE id=? AND user_id=? RETURNING icon`,
			b.Name, icon, id, a.uid).Scan(&b.Icon)
		if errors.Is(err, sql.ErrNoRows) {
			return ErrNotFound
		}
		return err
	})
	return b, err
}

// DeleteBoard removes a board with everything in it. The last one cannot be deleted.
func (a *Account) DeleteBoard(ctx context.Context, id int64) error {
	return a.inTx(ctx, func(tx *sql.Tx) error {
		if err := checkRows(tx.ExecContext(ctx, `DELETE FROM boards WHERE id=? AND user_id=?`, id, a.uid)); err != nil {
			return err
		}
		var left int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM boards WHERE user_id=?`, a.uid).Scan(&left); err != nil {
			return err
		}
		if left == 0 {
			return fmt.Errorf("%w: debes conservar al menos un tablero", ErrConflict)
		}
		return nil
	})
}
