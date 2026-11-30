package db

import (
	"database/sql"
	"os"
	"path/filepath"
	"testing"
)

func count(t *testing.T, d *sql.DB, table string) int {
	t.Helper()
	var n int
	if err := d.QueryRow(`SELECT COUNT(*) FROM ` + table).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestOpenInMemoryAppliesSchemaAndSeeds(t *testing.T) {
	d, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()

	if got := count(t, d, "fixed_templates"); got != len(fixedSeeds) {
		t.Errorf("fixed templates %d want %d", got, len(fixedSeeds))
	}
	if got := count(t, d, "income_templates"); got != len(incomeSeeds) {
		t.Errorf("income templates %d want %d", got, len(incomeSeeds))
	}
	for _, table := range []string{"months", "fixed_expenses", "incomes", "fund_contributions", "variable_expenses"} {
		if got := count(t, d, table); got != 0 {
			t.Errorf("%s should start empty, has %d", table, got)
		}
	}
}

func TestOpenEnforcesForeignKeys(t *testing.T) {
	d, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	_, err = d.Exec(`INSERT INTO incomes(month_id,source,amount,status) VALUES(999,'x',1,'Pendiente')`)
	if err == nil {
		t.Fatal("expected a foreign key violation")
	}
}

func TestSeedIsIdempotent(t *testing.T) {
	d, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if err := Seed(d); err != nil {
		t.Fatal(err)
	}
	if got := count(t, d, "fixed_templates"); got != len(fixedSeeds) {
		t.Errorf("seeding twice duplicated fixed templates: %d", got)
	}
	if got := count(t, d, "income_templates"); got != len(incomeSeeds) {
		t.Errorf("seeding twice duplicated income templates: %d", got)
	}
}

func TestSeedDoesNotOverwriteUserTemplates(t *testing.T) {
	d, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if _, err := d.Exec(`DELETE FROM fixed_templates`); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO fixed_templates(category,concept,due_day) VALUES('c','mine',1)`); err != nil {
		t.Fatal(err)
	}
	if err := Seed(d); err != nil {
		t.Fatal(err)
	}
	if got := count(t, d, "fixed_templates"); got != 1 {
		t.Fatalf("seed must only run on an empty table, got %d rows", got)
	}
}

func TestOpenCreatesParentDirAndPersists(t *testing.T) {
	path := filepath.Join(t.TempDir(), "nested", "dir", "finanzas.db")
	d, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO months(year,month) VALUES(2026,1)`); err != nil {
		t.Fatal(err)
	}
	d.Close()
	if _, err := os.Stat(path); err != nil {
		t.Fatalf("db file not created: %v", err)
	}

	d2, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer d2.Close()
	if got := count(t, d2, "months"); got != 1 {
		t.Errorf("data not persisted: %d months", got)
	}
	if got := count(t, d2, "fixed_templates"); got != len(fixedSeeds) {
		t.Errorf("reopening reseeded templates: %d", got)
	}
}

func TestOpenFailsWhenParentIsAFile(t *testing.T) {
	file := filepath.Join(t.TempDir(), "afile")
	if err := os.WriteFile(file, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := Open(filepath.Join(file, "sub", "x.db")); err == nil {
		t.Fatal("expected an error when the parent directory cannot be created")
	}
}

func TestOpenFailsOnUnusableDatabaseFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "bad.db")
	if err := os.WriteFile(path, []byte("this is not a sqlite database file at all........"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := Open(path); err == nil {
		t.Fatal("expected an error for a corrupt database file")
	}
}

func TestSeedReportsErrorsOnClosedDatabase(t *testing.T) {
	d, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	d.Close()
	if err := Seed(d); err == nil {
		t.Fatal("expected an error")
	}
}

func TestOpenMigratesAnOldMonthsTableWithoutLosingData(t *testing.T) {
	path := filepath.Join(t.TempDir(), "old.db")
	old, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := old.Exec(`CREATE TABLE months (id INTEGER PRIMARY KEY AUTOINCREMENT, year INTEGER NOT NULL, month INTEGER NOT NULL, UNIQUE (year, month));
		INSERT INTO months(year,month) VALUES(2026,1);`); err != nil {
		t.Fatal(err)
	}
	old.Close()

	for i := 0; i < 2; i++ { // the second open must be a no-op
		d, err := Open(path)
		if err != nil {
			t.Fatalf("open %d: %v", i, err)
		}
		var year, base int
		if err := d.QueryRow(`SELECT year,savings_base FROM months WHERE month=1`).Scan(&year, &base); err != nil {
			t.Fatalf("open %d: %v", i, err)
		}
		if year != 2026 || base != 0 {
			t.Fatalf("open %d: year %d base %d", i, year, base)
		}
		d.Close()
	}
}

func TestOpenCreatesSavingsSettingsRow(t *testing.T) {
	d, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if got := count(t, d, "savings_settings"); got != 1 {
		t.Fatalf("savings_settings rows = %d, want 1", got)
	}
}

func TestMigrateReportsABrokenDatabase(t *testing.T) {
	d, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	d.Close()
	if err := migrate(d); err == nil {
		t.Fatal("expected an error on a closed database")
	}
}
