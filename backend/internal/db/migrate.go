package db

import (
	"database/sql"
	"fmt"
)

// columnMigrations adds columns to tables that already exist in users' databases
// (CREATE TABLE IF NOT EXISTS does not alter them). Each entry is applied once.
var columnMigrations = []struct{ table, column, def string }{
	{"months", "savings_base", "INTEGER NOT NULL DEFAULT 0"},
	// Closing a month: when, where the Saldo went (Ahorro or Siguiente) and the stored report (JSON).
	{"months", "closed_at", "TEXT"},
	{"months", "close_destination", "TEXT"},
	{"months", "close_snapshot", "TEXT"},
	// Set on the "Saldo del mes anterior" income created by closing the month with that id.
	{"incomes", "carry_from_month_id", "INTEGER"},
}

func hasColumn(d *sql.DB, table, column string) (bool, error) {
	rows, err := d.Query(fmt.Sprintf(`PRAGMA table_info(%s)`, table))
	if err != nil {
		return false, err
	}
	defer rows.Close()
	for rows.Next() {
		var cid, notnull, pk int
		var name, typ string
		var dflt sql.NullString
		if err := rows.Scan(&cid, &name, &typ, &notnull, &dflt, &pk); err != nil {
			return false, err
		}
		if name == column {
			return true, nil
		}
	}
	return false, rows.Err()
}

// migrate applies the pending column migrations. It is idempotent.
func migrate(d *sql.DB) error {
	for _, m := range columnMigrations {
		ok, err := hasColumn(d, m.table, m.column)
		if err != nil {
			return err
		}
		if ok {
			continue
		}
		if _, err := d.Exec(fmt.Sprintf(`ALTER TABLE %s ADD COLUMN %s %s`, m.table, m.column, m.def)); err != nil {
			return fmt.Errorf("add %s.%s: %w", m.table, m.column, err)
		}
	}
	return nil
}
