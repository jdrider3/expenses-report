package db

import (
	"path/filepath"
	"testing"
)

func TestOpenAddsTheDebtColumnToOldFixedExpenses(t *testing.T) {
	path := filepath.Join(t.TempDir(), "f.db")
	d, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`ALTER TABLE fixed_expenses DROP COLUMN debt_id`); err != nil {
		t.Fatal(err)
	}
	if err := d.Close(); err != nil {
		t.Fatal(err)
	}
	d, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if ok, err := hasColumn(d, "fixed_expenses", "debt_id"); err != nil || !ok {
		t.Fatalf("debt_id: %v %v", ok, err)
	}
}
