package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"path/filepath"
)

// BootstrapConfig describes the two accounts created on first run. Passwords arrive already hashed.
// SeedPath is an optional seed.json with the owner's initial templates (generic examples when empty or missing).
type BootstrapConfig struct {
	AdminUsername, AdminHash             string
	OwnerUsername, OwnerEmail, OwnerHash string
	SeedPath                             string
}

// SeedPathFor returns the seed.json that sits next to the database file.
func SeedPathFor(dbPath string) string { return filepath.Join(filepath.Dir(dbPath), "seed.json") }

// Bootstrap creates the admin and the owner when there are no accounts yet. A database from before
// accounts existed is upgraded in place and all its data is assigned to the owner. It does nothing
// once accounts exist.
func Bootstrap(ctx context.Context, d *sql.DB, cfg BootstrapConfig) (retErr error) {
	var users int
	if err := d.QueryRowContext(ctx, `SELECT COUNT(*) FROM users`).Scan(&users); err != nil {
		return err
	}
	if users > 0 {
		return nil
	}
	if cfg.AdminUsername == "" || cfg.AdminHash == "" || cfg.OwnerUsername == "" || cfg.OwnerHash == "" {
		return errors.New("bootstrap: admin and owner username and password are required on first run")
	}
	legacy, err := isLegacy(ctx, d)
	if err != nil {
		return err
	}
	seeds := seedData{Fixed: fixedSeeds, Incomes: incomeSeeds}
	if cfg.SeedPath != "" {
		if seeds, err = loadSeeds(cfg.SeedPath); err != nil {
			return fmt.Errorf("seed file: %w", err)
		}
	}

	// Rebuilding tables that other tables reference needs enforcement off, outside the transaction. Both
	// settings are restored whatever happens, and a failure to restore them is an error: running with foreign
	// keys off would silently disable ON DELETE CASCADE and the user_id references.
	if _, err := d.ExecContext(ctx, `PRAGMA foreign_keys = OFF`); err != nil {
		return err
	}
	if _, err := d.ExecContext(ctx, `PRAGMA legacy_alter_table = ON`); err != nil {
		return errors.Join(err, restorePragmas(ctx, d))
	}
	defer func() { retErr = errors.Join(retErr, restorePragmas(ctx, d)) }()

	tx, err := d.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback() //nolint:errcheck

	if _, err := tx.ExecContext(ctx, `INSERT INTO users(username,password_hash,role,must_change_password) VALUES(?,?, 'admin', 1)`,
		cfg.AdminUsername, cfg.AdminHash); err != nil {
		return fmt.Errorf("create admin: %w", err)
	}
	res, err := tx.ExecContext(ctx, `INSERT INTO users(username,email,password_hash,role,must_change_password) VALUES(?,NULLIF(?,''),?, 'user', 1)`,
		cfg.OwnerUsername, cfg.OwnerEmail, cfg.OwnerHash)
	if err != nil {
		return fmt.Errorf("create owner: %w", err)
	}
	owner, err := res.LastInsertId()
	if err != nil {
		return err
	}
	if legacy {
		if err := adoptLegacyData(ctx, tx, owner); err != nil {
			return fmt.Errorf("adopt existing data: %w", err)
		}
	} else if err := SeedUser(ctx, tx, owner, seeds); err != nil {
		return fmt.Errorf("seed owner: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	return checkForeignKeys(ctx, d)
}

// restorePragmas switches foreign key enforcement back on and checks that it took effect. It runs even when ctx was
// cancelled, because leaving enforcement off would silently disable ON DELETE CASCADE.
func restorePragmas(ctx context.Context, d *sql.DB) error {
	ctx = context.WithoutCancel(ctx)
	if _, err := d.ExecContext(ctx, `PRAGMA legacy_alter_table = OFF`); err != nil {
		return fmt.Errorf("restore legacy_alter_table: %w", err)
	}
	if _, err := d.ExecContext(ctx, `PRAGMA foreign_keys = ON`); err != nil {
		return fmt.Errorf("restore foreign_keys: %w", err)
	}
	var on int
	if err := d.QueryRowContext(ctx, `PRAGMA foreign_keys`).Scan(&on); err != nil || on != 1 {
		return fmt.Errorf("foreign key enforcement is not on after bootstrap (value %d, err %v)", on, err)
	}
	return nil
}

func isLegacy(ctx context.Context, d *sql.DB) (bool, error) {
	for _, column := range []string{"user_id", "board_id"} {
		has, err := hasColumn(d, "months", column)
		if has || err != nil {
			return false, err
		}
	}
	return true, nil
}

func checkForeignKeys(ctx context.Context, d *sql.DB) error {
	rows, err := d.QueryContext(ctx, `PRAGMA foreign_key_check`)
	if err != nil {
		return err
	}
	defer rows.Close()
	if rows.Next() {
		return errors.New("foreign key violations after bootstrap")
	}
	return rows.Err()
}

// adoptLegacyData rebuilds the tables that gained an owner (and the settings tables, which were single
// rows) and assigns every existing row to the first board of owner. Children of months keep referring to months by name.
func adoptLegacyData(ctx context.Context, tx *sql.Tx, owner int64) error {
	tables := []string{"months", "fixed_templates", "income_templates", "fund_settings", "savings_settings"}
	for _, t := range tables {
		if _, err := tx.ExecContext(ctx, fmt.Sprintf(`ALTER TABLE %s RENAME TO %s_old`, t, t)); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, schema); err != nil {
		return err
	}
	board, err := createBoard(ctx, tx, owner)
	if err != nil {
		return err
	}
	copies := []string{
		`INSERT INTO months(id,board_id,year,month,savings_base,closed_at,close_destination,close_snapshot)
		   SELECT id,?1,year,month,savings_base,closed_at,close_destination,close_snapshot FROM months_old`,
		`INSERT INTO fixed_templates(id,board_id,category,concept,due_day,default_amount,active,sort_order)
		   SELECT id,?1,category,concept,due_day,default_amount,active,sort_order FROM fixed_templates_old`,
		`INSERT INTO income_templates(id,board_id,source,default_amount,active,sort_order)
		   SELECT id,?1,source,default_amount,active,sort_order FROM income_templates_old`,
		`INSERT INTO fund_settings(board_id,frequency,aporte1,aporte2)
		   SELECT ?1,frequency,aporte1,aporte2 FROM fund_settings_old`,
		`INSERT INTO savings_settings(board_id,default_base,goal)
		   SELECT ?1,default_base,goal FROM savings_settings_old`,
	}
	for _, q := range copies {
		if _, err := tx.ExecContext(ctx, q, board); err != nil {
			return err
		}
	}
	for _, t := range tables {
		if _, err := tx.ExecContext(ctx, fmt.Sprintf(`DROP TABLE %s_old`, t)); err != nil {
			return err
		}
	}
	return nil
}
