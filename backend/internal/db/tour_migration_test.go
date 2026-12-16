package db

import (
	"path/filepath"
	"testing"
)

func TestOpenAddsTheTourColumnToAnOldUsersTableWithoutLosingAccounts(t *testing.T) {
	path := filepath.Join(t.TempDir(), "f.db")
	d, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	// Rebuild users as it was before the first-run guide, with an account in it.
	for _, q := range []string{
		`PRAGMA foreign_keys=OFF`,
		`ALTER TABLE users DROP COLUMN tour_done`,
		`INSERT INTO users(username,email,password_hash,role) VALUES('ana','ana@example.com','','user')`,
	} {
		if _, err := d.Exec(q); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
	if err := d.Close(); err != nil {
		t.Fatal(err)
	}
	d, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	var done int
	if err := d.QueryRow(`SELECT tour_done FROM users WHERE username='ana'`).Scan(&done); err != nil || done != 0 {
		t.Fatalf("existing account: tour_done=%d err=%v (the guide is still to do until it has months)", done, err)
	}
}
