package db

import (
	"context"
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

func TestOpenAppliesTheSchemaWithoutAccountsOrData(t *testing.T) {
	d, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	for _, table := range []string{"users", "months", "fixed_templates", "income_templates", "fixed_expenses", "incomes", "fund_contributions", "variable_expenses", "fund_settings", "savings_settings"} {
		if got := count(t, d, table); got != 0 {
			t.Errorf("%s should start empty (accounts and templates come from Bootstrap), has %d", table, got)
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

func TestBootstrapOnAFreshDatabaseSeedsTheOwnerOnly(t *testing.T) {
	d, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if err := Bootstrap(context.Background(), d, cfg); err != nil {
		t.Fatal(err)
	}
	if got := count(t, d, "users"); got != 2 {
		t.Fatalf("users = %d, want admin and owner", got)
	}
	if got := count(t, d, "fixed_templates"); got != len(fixedSeeds) {
		t.Errorf("fixed templates %d want %d", got, len(fixedSeeds))
	}
	if got := count(t, d, "income_templates"); got != len(incomeSeeds) {
		t.Errorf("income templates %d want %d", got, len(incomeSeeds))
	}
	var n int
	if err := d.QueryRow(`SELECT COUNT(*) FROM fixed_templates f JOIN boards b ON b.id=f.board_id JOIN users u ON u.id=b.user_id WHERE u.username='juan'`).Scan(&n); err != nil || n != len(fixedSeeds) {
		t.Errorf("templates must belong to the owner, not the admin: %d, %v", n, err)
	}
	var email sql.NullString
	if err := d.QueryRow(`SELECT email FROM users WHERE username='admin'`).Scan(&email); err != nil || email.Valid {
		t.Errorf("the admin has no email: %+v, %v", email, err)
	}
}

func TestBootstrapIsANoOpOnceAccountsExist(t *testing.T) {
	d, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	for i := 0; i < 2; i++ {
		if err := Bootstrap(context.Background(), d, cfg); err != nil {
			t.Fatalf("run %d: %v", i, err)
		}
	}
	if got := count(t, d, "users"); got != 2 {
		t.Errorf("users = %d", got)
	}
	if got := count(t, d, "fixed_templates"); got != len(fixedSeeds) {
		t.Errorf("running twice duplicated templates: %d", got)
	}
}

func TestBootstrapNeedsBothAccountsOnFirstRun(t *testing.T) {
	d, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	for name, c := range map[string]BootstrapConfig{
		"no admin password": {AdminUsername: "admin", OwnerUsername: "juan", OwnerHash: "h"},
		"no owner":          {AdminUsername: "admin", AdminHash: "h"},
	} {
		if err := Bootstrap(context.Background(), d, c); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
	if got := count(t, d, "users"); got != 0 {
		t.Errorf("a failed bootstrap must create nothing, users = %d", got)
	}
}

func TestBootstrapUsesTheSeedFileWhenGiven(t *testing.T) {
	d, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	path := filepath.Join(t.TempDir(), "seed.json")
	if err := os.WriteFile(path, []byte(validSeed), 0o600); err != nil {
		t.Fatal(err)
	}
	c := cfg
	c.SeedPath = path
	if err := Bootstrap(context.Background(), d, c); err != nil {
		t.Fatal(err)
	}
	var concept string
	if err := d.QueryRow(`SELECT concept FROM fixed_templates`).Scan(&concept); err != nil || concept != "mine" {
		t.Errorf("seed file ignored: %q, %v", concept, err)
	}
	c.OwnerUsername, c.SeedPath = "other", filepath.Join(t.TempDir(), "missing.json")
	if err := Bootstrap(context.Background(), d, c); err != nil { // already bootstrapped: nothing to read
		t.Fatal(err)
	}
}

func TestBootstrapRejectsAnInvalidSeedFile(t *testing.T) {
	d, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	path := filepath.Join(t.TempDir(), "seed.json")
	if err := os.WriteFile(path, []byte(`{`), 0o600); err != nil {
		t.Fatal(err)
	}
	c := cfg
	c.SeedPath = path
	if err := Bootstrap(context.Background(), d, c); err == nil {
		t.Fatal("expected an error for a malformed seed file")
	}
}

func TestBootstrapReportsErrorsOnClosedDatabase(t *testing.T) {
	d, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	d.Close()
	if err := Bootstrap(context.Background(), d, cfg); err == nil {
		t.Fatal("expected an error")
	}
}

func TestSeedPathForSitsNextToTheDatabase(t *testing.T) {
	if got, want := SeedPathFor(filepath.Join("data", "finanzas.db")), filepath.Join("data", "seed.json"); got != want {
		t.Errorf("got %q want %q", got, want)
	}
}

func TestOpenCreatesParentDirAndPersists(t *testing.T) {
	path := filepath.Join(t.TempDir(), "nested", "dir", "finanzas.db")
	d, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := Bootstrap(context.Background(), d, cfg); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO months(board_id,year,month) VALUES((SELECT b.id FROM boards b JOIN users u ON u.id=b.user_id WHERE u.username='juan'),2026,1)`); err != nil {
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
	if got := count(t, d2, "users"); got != 2 {
		t.Errorf("accounts not persisted: %d", got)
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

func TestFileDatabasesUseWALSoTheyCanBeBackedUpWhileRunning(t *testing.T) {
	d, err := Open(filepath.Join(t.TempDir(), "finanzas.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	var mode string
	if err := d.QueryRow(`PRAGMA journal_mode`).Scan(&mode); err != nil || mode != "wal" {
		t.Fatalf("journal_mode = %q, %v (Litestream needs wal)", mode, err)
	}
	var sync int
	if err := d.QueryRow(`PRAGMA synchronous`).Scan(&sync); err != nil || sync != 1 {
		t.Fatalf("synchronous = %d, %v (NORMAL is the safe pairing with WAL)", sync, err)
	}
	if got := pragma(t, d, "foreign_keys"); got != 1 {
		t.Fatalf("foreign keys must stay on: %d", got)
	}
}

func TestACopyOfTheDatabaseOpensWithEverythingInIt(t *testing.T) {
	dir := t.TempDir()
	d, err := Open(filepath.Join(dir, "finanzas.db"))
	if err != nil {
		t.Fatal(err)
	}
	if err := Bootstrap(context.Background(), d, cfg); err != nil {
		t.Fatal(err)
	}
	copyPath := filepath.Join(dir, "restored.db")
	if _, err := d.Exec(`VACUUM INTO ?`, copyPath); err != nil { // a consistent snapshot, like a restore
		t.Fatal(err)
	}
	d.Close()

	restored, err := Open(copyPath)
	if err != nil {
		t.Fatal(err)
	}
	defer restored.Close()
	if got := count(t, restored, "users"); got != 2 {
		t.Fatalf("users in the restored copy: %d", got)
	}
	if got := count(t, restored, "fixed_templates"); got != len(fixedSeeds) {
		t.Fatalf("templates in the restored copy: %d", got)
	}
}
