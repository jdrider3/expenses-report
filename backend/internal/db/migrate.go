package db

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
)

// columnMigrations adds columns to tables that already exist in users' databases
// (CREATE TABLE IF NOT EXISTS does not alter them). Each entry is applied once.
var columnMigrations = []struct{ table, column, def string }{
	{"months", "savings_base", "INTEGER NOT NULL DEFAULT 0"},
	// The month's savings goal, which used to be one for the whole board (savings_settings.goal).
	{"months", "savings_goal", "INTEGER NOT NULL DEFAULT 0"},
	// Closing a month: when, where the Saldo went (Ahorro or Siguiente) and the stored report (JSON).
	{"months", "closed_at", "TEXT"},
	{"months", "close_destination", "TEXT"},
	{"months", "close_snapshot", "TEXT"},
	// Set on the "Saldo del mes anterior" income created by closing the month with that id.
	{"incomes", "carry_from_month_id", "INTEGER"},
	// The Microsoft identity linked to an account, like google_sub.
	{"users", "microsoft_sub", "TEXT"},
	// Whether the person has finished or skipped the first-run guide of the Plan Mensual page.
	{"users", "tour_done", "INTEGER NOT NULL DEFAULT 0"},
	// For databases moved to boards before boards had an icon.
	{"boards", "icon", "TEXT NOT NULL DEFAULT 'personal'"},
	// Set on the fixed expense that is a debt's cuota of that month.
	{"fixed_expenses", "debt_id", "INTEGER REFERENCES debts(id) ON DELETE SET NULL"},
}

// fillMonthGoals gives every month the savings goal of its board, as it was when goals were not yet per month.
const fillMonthGoals = `UPDATE months SET savings_goal=COALESCE((SELECT goal FROM savings_settings s WHERE s.board_id=months.board_id),0)`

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
		// Months that already exist keep the goal they were seen with: the board's. (A database from before boards
		// has no board to read it from yet; migrateBoards fills it in.)
		if m.table == "months" && m.column == "savings_goal" {
			if boards, err := hasColumn(d, "months", "board_id"); err != nil {
				return err
			} else if boards {
				if _, err := d.Exec(fillMonthGoals); err != nil {
					return fmt.Errorf("fill months.savings_goal: %w", err)
				}
			}
		}
	}
	if err := rebuildNotifications(d); err != nil {
		return err
	}
	// ALTER TABLE cannot add a UNIQUE column, so uniqueness is an index.
	if _, err := d.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS users_microsoft_sub ON users(microsoft_sub)`); err != nil {
		return fmt.Errorf("index users.microsoft_sub: %w", err)
	}
	return nil
}

// A notifications table made before the overdue kind existed has a CHECK that refuses it. Its rows are all generated
// again, so it is dropped and created anew.
func rebuildNotifications(d *sql.DB) error {
	var ddl string
	err := d.QueryRow(`SELECT sql FROM sqlite_master WHERE type='table' AND name='notifications'`).Scan(&ddl)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && strings.Contains(ddl, "'overdue'")) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read notifications table: %w", err)
	}
	if _, err := d.Exec(`DROP TABLE notifications`); err != nil {
		return fmt.Errorf("drop notifications: %w", err)
	}
	if _, err := d.Exec(schema); err != nil {
		return fmt.Errorf("recreate notifications: %w", err)
	}
	return nil
}
