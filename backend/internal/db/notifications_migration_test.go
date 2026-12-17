package db

import (
	"path/filepath"
	"strings"
	"testing"
)

func TestOpenRebuildsANotificationsTableThatRefusesTheOverdueKind(t *testing.T) {
	path := filepath.Join(t.TempDir(), "f.db")
	d, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	var ddl string
	if err := d.QueryRow(`SELECT sql FROM sqlite_master WHERE name='notifications'`).Scan(&ddl); err != nil {
		t.Fatal(err)
	}
	old := strings.Replace(ddl, "'overdue',", "", 1)
	if old == ddl {
		t.Fatal("the schema no longer lists the overdue kind")
	}
	for _, q := range []string{`DROP TABLE notifications`, old} {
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
	if err := d.QueryRow(`SELECT sql FROM sqlite_master WHERE name='notifications'`).Scan(&ddl); err != nil || !strings.Contains(ddl, "'overdue'") {
		t.Fatalf("not rebuilt: %q %v", ddl, err)
	}
	if err := d.Close(); err != nil {
		t.Fatal(err)
	}

	d, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if _, err := d.Exec(`INSERT INTO users(id,username,password_hash,role) VALUES(1,'ana','','user')`); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO boards(id,user_id,name) VALUES(1,1,'Personal')`); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO notifications(user_id,board_id,kind,severity,title,dedupe_key,created_at) VALUES(1,1,'overdue','danger','x','k',1)`); err != nil {
		t.Fatalf("a current table must accept the kind: %v", err)
	}
	if err := d.Close(); err != nil {
		t.Fatal(err)
	}
	d, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	var n int
	if err := d.QueryRow(`SELECT COUNT(*) FROM notifications`).Scan(&n); err != nil || n != 1 {
		t.Fatalf("an up-to-date table must be left alone: %d rows, %v", n, err)
	}
}
