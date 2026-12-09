package db

import (
	"database/sql"
	_ "embed"
	"path/filepath"
	"testing"
)

//go:embed testdata/preboards_schema.sql
var preboardsSchema string

func preboardsDB(t *testing.T, extra ...string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "finanzas.db")
	d, err := sql.Open("sqlite", path+"?_pragma=foreign_keys(1)")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	queries := append([]string{
		preboardsSchema,
		`INSERT INTO users(id,username,role) VALUES (1,'admin','admin'),(2,'ana','user'),(3,'bea','user')`,
		`INSERT INTO months(id,user_id,year,month,savings_base) VALUES (7,2,2026,1,500),(8,3,2026,1,0)`,
		`INSERT INTO incomes(month_id,source,amount) VALUES (7,'Salario',100)`,
		`INSERT INTO fixed_templates(user_id,category,concept,due_day) VALUES (2,'Vivienda','Arriendo',5)`,
		`INSERT INTO income_templates(user_id,source) VALUES (2,'Salario')`,
		`INSERT INTO fund_settings(user_id,frequency,aporte1) VALUES (2,'Mensual',700)`,
		`INSERT INTO savings_settings(user_id,goal) VALUES (2,900)`,
		`INSERT INTO debts(id,user_id,name,original_amount,balance,rate,rate_type,payment,next_number,total_installments,due_day,next_month)
		   VALUES (4,2,'Carro',100,90,1,'MV',10,2,12,5,'2026-02')`,
		`INSERT INTO debt_entries(debt_id,kind,date,amount,prev_balance,prev_payment,prev_next_number,prev_total,prev_next_month)
		   VALUES (4,'cuota','2026-01-05',10,100,10,1,12,'2026-01')`,
	}, extra...)
	for _, q := range queries {
		if _, err := d.Exec(q); err != nil {
			t.Fatalf("%v: %s", err, q)
		}
	}
	return path
}

func TestOpenMovesEachUsersDataIntoTheirFirstBoard(t *testing.T) {
	path := preboardsDB(t)
	for i := 0; i < 2; i++ { // the second open must change nothing
		d, err := Open(path)
		if err != nil {
			t.Fatal(err)
		}
		if got := count(t, d, "boards"); got != 2 {
			t.Fatalf("boards = %d, want one per regular user and none for the admin", got)
		}
		var ana int
		if err := d.QueryRow(`SELECT id FROM boards WHERE user_id=2 AND name=?`, DefaultBoard).Scan(&ana); err != nil {
			t.Fatal(err)
		}
		for table, want := range map[string]int{"months": 1, "fixed_templates": 1, "income_templates": 1, "fund_settings": 1, "savings_settings": 1, "debts": 1} {
			var n int
			if err := d.QueryRow(`SELECT COUNT(*) FROM `+table+` WHERE board_id=?`, ana).Scan(&n); err != nil || n != want {
				t.Errorf("%s: %d rows, %v; want %d", table, n, err, want)
			}
		}
		var base int
		if err := d.QueryRow(`SELECT savings_base FROM months WHERE id=7`).Scan(&base); err != nil || base != 500 {
			t.Errorf("month 7 keeps its id and values: %d, %v", base, err)
		}
		// The goal used to be one per user; each of their months now starts with it.
		for month, want := range map[int]int{7: 900, 8: 0} {
			var goal int
			if err := d.QueryRow(`SELECT savings_goal FROM months WHERE id=?`, month).Scan(&goal); err != nil || goal != want {
				t.Errorf("month %d goal %d, %v; want %d", month, goal, err, want)
			}
		}
		if count(t, d, "incomes") != 1 || count(t, d, "debt_entries") != 1 {
			t.Error("rows hanging from months and debts must survive")
		}
		if pragma(t, d, "foreign_keys") != 1 || pragma(t, d, "legacy_alter_table") != 0 {
			t.Error("pragmas not restored")
		}
		d.Close()
	}
}

// A failure leaves the database as it was, so the previous version of the app still works with it.
func TestBoardMigrationIsAllOrNothing(t *testing.T) {
	path := preboardsDB(t, `PRAGMA foreign_keys = OFF`, `INSERT INTO incomes(month_id,source) VALUES (999,'huérfano')`)
	if d, err := Open(path); err == nil {
		d.Close()
		t.Fatal("expected the foreign key check to fail")
	}
	d, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if old, err := hasColumn(d, "months", "user_id"); err != nil || !old {
		t.Fatalf("months must be untouched: %v, %v", old, err)
	}
	if got := count(t, d, "boards"); got != 0 {
		t.Errorf("boards = %d", got)
	}
}

// A database that already has boards but months without their own goal keeps showing the goal of its board.
func TestMonthsWithoutAGoalGetTheGoalOfTheirBoard(t *testing.T) {
	path := filepath.Join(t.TempDir(), "finanzas.db")
	d, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	for _, q := range []string{
		`INSERT INTO users(id,username,role) VALUES (2,'ana','user')`,
		`INSERT INTO boards(id,user_id,name) VALUES (5,2,'Casa'),(6,2,'Viajes')`,
		`INSERT INTO savings_settings(board_id,goal) VALUES (5,900)`,
		`INSERT INTO months(id,board_id,year,month) VALUES (1,5,2026,1),(2,6,2026,1)`,
		`ALTER TABLE months DROP COLUMN savings_goal`,
	} {
		if _, err := d.Exec(q); err != nil {
			t.Fatalf("%v: %s", err, q)
		}
	}
	d.Close()

	for i := 0; i < 2; i++ { // the second open must not fill in again what was changed in between
		d, err := Open(path)
		if err != nil {
			t.Fatal(err)
		}
		first := map[int]int{1: 900, 2: 0}
		if i == 1 {
			first = map[int]int{1: 1, 2: 0}
		}
		for month, want := range first {
			var goal int
			if err := d.QueryRow(`SELECT savings_goal FROM months WHERE id=?`, month).Scan(&goal); err != nil || goal != want {
				t.Errorf("open %d: month %d goal %d, %v; want %d", i, month, goal, err, want)
			}
		}
		if _, err := d.Exec(`UPDATE months SET savings_goal=1 WHERE id=1`); err != nil {
			t.Fatal(err)
		}
		d.Close()
	}
}
