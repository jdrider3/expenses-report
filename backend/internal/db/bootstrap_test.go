package db

import (
	"database/sql"
	_ "embed"
	"path/filepath"
	"testing"
)

//go:embed testdata/legacy_schema.sql
var legacySchema string

var cfg = BootstrapConfig{
	AdminUsername: "admin", AdminHash: "hash-admin",
	OwnerUsername: "juan", OwnerEmail: "juan@example.com", OwnerHash: "hash-owner",
}

// legacyDB builds a pre-auth database (no users, single-row settings) with some data in it.
func legacyDB(t *testing.T) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "finanzas.db")
	d, err := sql.Open("sqlite", path+"?_pragma=foreign_keys(1)")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	for _, q := range []string{
		legacySchema,
		`INSERT INTO months(year,month) VALUES (2026,1),(2026,2)`,
		`INSERT INTO fixed_templates(category,concept,due_day) VALUES ('Vivienda','Arriendo',5)`,
		`INSERT INTO income_templates(source) VALUES ('Salario')`,
		`INSERT INTO fixed_expenses(month_id,category,concept,due_date,amount) VALUES (1,'Vivienda','Arriendo','2026-01-05',900000)`,
		`INSERT INTO incomes(month_id,source,amount) VALUES (1,'Salario',5000000)`,
		`INSERT INTO fund_contributions(month_id,quincena,amount) VALUES (1,1,1500000)`,
		`INSERT INTO variable_expenses(month_id,date,concept,amount) VALUES (1,'2026-01-09','Mercado',80000)`,
		`UPDATE fund_settings SET frequency='Mensual', aporte1=700000`,
		`UPDATE savings_settings SET goal=12000000`,
	} {
		if _, err := d.Exec(q); err != nil {
			t.Fatalf("%v: %s", err, q)
		}
	}
	return path
}

func TestBootstrapAssignsLegacyDataToTheOwner(t *testing.T) {
	d, err := Open(legacyDB(t))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if err := Bootstrap(d, cfg); err != nil {
		t.Fatal(err)
	}

	var adminRole, ownerRole string
	var ownerID, adminMust, ownerMust int64
	if err := d.QueryRow(`SELECT role, must_change_password FROM users WHERE username='admin'`).Scan(&adminRole, &adminMust); err != nil {
		t.Fatal(err)
	}
	if err := d.QueryRow(`SELECT id, role, must_change_password FROM users WHERE username='juan' AND email='juan@example.com'`).Scan(&ownerID, &ownerRole, &ownerMust); err != nil {
		t.Fatal(err)
	}
	if adminRole != "admin" || ownerRole != "user" || adminMust != 1 || ownerMust != 1 {
		t.Fatalf("roles/forced change: %s %s %d %d", adminRole, ownerRole, adminMust, ownerMust)
	}

	for table, want := range map[string]int{"months": 2, "fixed_templates": 1, "income_templates": 1, "fund_settings": 1, "savings_settings": 1} {
		var n int
		if err := d.QueryRow(`SELECT COUNT(*) FROM `+table+` WHERE user_id = ?`, ownerID).Scan(&n); err != nil {
			t.Fatalf("%s: %v", table, err)
		}
		if n != want {
			t.Errorf("%s owned by owner: %d want %d", table, n, want)
		}
	}
	for table, want := range map[string]int{"fixed_expenses": 1, "incomes": 1, "fund_contributions": 1, "variable_expenses": 1} {
		if got := count(t, d, table); got != want {
			t.Errorf("%s kept %d rows want %d (children must survive the months rebuild)", table, got, want)
		}
	}
	var freq string
	var agg, goal int
	if err := d.QueryRow(`SELECT frequency, aporte1 FROM fund_settings WHERE user_id=?`, ownerID).Scan(&freq, &agg); err != nil || freq != "Mensual" || agg != 700000 {
		t.Errorf("fund settings not carried over: %s %d %v", freq, agg, err)
	}
	if err := d.QueryRow(`SELECT goal FROM savings_settings WHERE user_id=?`, ownerID).Scan(&goal); err != nil || goal != 12000000 {
		t.Errorf("savings settings not carried over: %d %v", goal, err)
	}
}
