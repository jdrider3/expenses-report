package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
)

// boardTables are the tables whose rows belonged to a user before boards existed, with the columns they keep.
var boardTables = []struct{ name, columns string }{
	{"months", "id,year,month,savings_base,closed_at,close_destination,close_snapshot"},
	{"fixed_templates", "id,category,concept,due_day,default_amount,active,sort_order"},
	{"income_templates", "id,source,default_amount,active,sort_order"},
	{"fund_settings", "frequency,aporte1,aporte2"},
	{"savings_settings", "default_base,goal"},
	{"debts", "id,name,entity,original_amount,balance,rate,rate_type,payment,insurance,next_number,total_installments,due_day,next_month"},
}

// migrateBoards moves a database from before boards existed: every regular user (and anyone else who has data) gets a
// DefaultBoard holding everything that was theirs. It runs in one transaction, so it happens completely or not at all,
// and does nothing once done.
func migrateBoards(d *sql.DB) (retErr error) {
	ctx := context.Background()
	old, err := hasColumn(d, "months", "user_id")
	if err != nil || !old {
		return err
	}
	// Rebuilding tables that other tables reference needs enforcement off, outside the transaction.
	if _, err := d.ExecContext(ctx, `PRAGMA foreign_keys = OFF`); err != nil {
		return err
	}
	defer func() { retErr = errors.Join(retErr, restorePragmas(ctx, d)) }()
	if _, err := d.ExecContext(ctx, `PRAGMA legacy_alter_table = ON`); err != nil {
		return err
	}

	tx, err := d.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback() //nolint:errcheck

	owners := `SELECT id FROM users WHERE role='user'`
	for _, t := range boardTables {
		if _, err := tx.ExecContext(ctx, fmt.Sprintf(`ALTER TABLE %s RENAME TO %s_old`, t.name, t.name)); err != nil {
			return err
		}
		owners += fmt.Sprintf(` UNION SELECT user_id FROM %s_old`, t.name)
	}
	if _, err := tx.ExecContext(ctx, schema); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO boards(user_id,name) SELECT id,? FROM (`+owners+`)`, DefaultBoard); err != nil {
		return fmt.Errorf("create boards: %w", err)
	}
	for _, t := range boardTables {
		if _, err := tx.ExecContext(ctx, fmt.Sprintf(`INSERT INTO %s(board_id,%s) SELECT b.id,%s FROM %s_old o JOIN boards b ON b.user_id=o.user_id`,
			t.name, t.columns, "o."+strings.ReplaceAll(t.columns, ",", ",o."), t.name)); err != nil {
			return fmt.Errorf("copy %s: %w", t.name, err)
		}
		if _, err := tx.ExecContext(ctx, fmt.Sprintf(`DROP TABLE %s_old`, t.name)); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, fillMonthGoals); err != nil {
		return fmt.Errorf("fill months.savings_goal: %w", err)
	}
	rows, err := tx.QueryContext(ctx, `PRAGMA foreign_key_check`)
	if err != nil {
		return err
	}
	broken := rows.Next()
	if err := errors.Join(rows.Err(), rows.Close()); err != nil {
		return err
	}
	if broken {
		return errors.New("foreign key violations")
	}
	return tx.Commit()
}
