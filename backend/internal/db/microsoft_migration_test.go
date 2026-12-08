package db

import (
	"path/filepath"
	"testing"
)

func TestOpenAddsAUniqueMicrosoftIdentityOnce(t *testing.T) {
	path := filepath.Join(t.TempDir(), "f.db")
	for range 2 { // the second open must find nothing left to do
		d, err := Open(path)
		if err != nil {
			t.Fatal(err)
		}
		if err := d.Close(); err != nil {
			t.Fatal(err)
		}
	}
	d, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	insert := `INSERT INTO users(username,email,password_hash,role,microsoft_sub) VALUES(?,?,'','user',?)`
	if _, err := d.Exec(insert, "a", "a@outlook.com", "sub"); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(insert, "b", "b@outlook.com", "sub"); err == nil {
		t.Fatal("one Microsoft identity cannot belong to two accounts")
	}
}
