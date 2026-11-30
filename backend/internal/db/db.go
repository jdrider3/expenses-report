package db

import (
	"database/sql"
	_ "embed"
	"fmt"
	"os"
	"path/filepath"

	_ "modernc.org/sqlite"
)

//go:embed schema.sql
var schema string

// Open opens (creating if needed) the SQLite file at path, applies the schema and seeds templates.
func Open(path string) (*sql.DB, error) {
	seeds := seedData{Fixed: fixedSeeds, Incomes: incomeSeeds}
	if path != ":memory:" {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			return nil, err
		}
		var err error
		if seeds, err = loadSeeds(filepath.Join(filepath.Dir(path), "seed.json")); err != nil {
			return nil, fmt.Errorf("seed file: %w", err)
		}
	}
	d, err := sql.Open("sqlite", path+"?_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)")
	if err != nil {
		return nil, err
	}
	d.SetMaxOpenConns(1)
	if _, err := d.Exec(schema); err != nil {
		d.Close()
		return nil, fmt.Errorf("schema: %w", err)
	}
	if err := migrate(d); err != nil {
		d.Close()
		return nil, fmt.Errorf("migrate: %w", err)
	}
	if err := seed(d, seeds); err != nil {
		d.Close()
		return nil, fmt.Errorf("seed: %w", err)
	}
	return d, nil
}
