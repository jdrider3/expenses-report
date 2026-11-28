package db

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
)

type fixedSeed struct {
	Category string `json:"category"`
	Concept  string `json:"concept"`
	DueDay   int    `json:"dueDay"`
	Amount   int    `json:"amount"`
}

type incomeSeed struct {
	Source string `json:"source"`
	Amount int    `json:"amount"`
}

type seedData struct {
	Fixed   []fixedSeed  `json:"fixed"`
	Incomes []incomeSeed `json:"incomes"`
}

// Generic examples only. Real templates go in seed.json next to the database
// (ignored by Git).
var fixedSeeds = []fixedSeed{
	{"Vivienda", "Arriendo", 5, 1000000},
	{"Servicios Públicos", "Energía", 20, 100000},
	{"Telecomunicaciones", "Internet", 15, 100000},
}

var incomeSeeds = []incomeSeed{
	{"Salario", 3000000},
}

// loadSeeds reads path, or returns the generic examples if it does not exist.
func loadSeeds(path string) (seedData, error) {
	def := seedData{Fixed: fixedSeeds, Incomes: incomeSeeds}
	raw, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return def, nil
	}
	if err != nil {
		return seedData{}, err
	}
	// Windows editors may save a UTF-8 byte order mark.
	dec := json.NewDecoder(bytes.NewReader(bytes.TrimPrefix(raw, []byte("\xef\xbb\xbf"))))
	dec.DisallowUnknownFields()
	var data seedData
	if err := dec.Decode(&data); err != nil {
		return seedData{}, fmt.Errorf("%s: %w", path, err)
	}
	if len(data.Fixed) == 0 || len(data.Incomes) == 0 {
		return seedData{}, fmt.Errorf("%s: fixed and incomes must not be empty", path)
	}
	for _, f := range data.Fixed {
		if f.Concept == "" || f.DueDay < 1 || f.DueDay > 31 {
			return seedData{}, fmt.Errorf("%s: invalid fixed template %q", path, f.Concept)
		}
	}
	for _, i := range data.Incomes {
		if i.Source == "" {
			return seedData{}, fmt.Errorf("%s: income without source", path)
		}
	}
	return data, nil
}

// Seed inserts the generic recurring templates on first run only.
func Seed(d *sql.DB) error {
	return seed(d, seedData{Fixed: fixedSeeds, Incomes: incomeSeeds})
}

func seed(d *sql.DB, data seedData) error {
	var n int
	if err := d.QueryRow(`SELECT COUNT(*) FROM fixed_templates`).Scan(&n); err != nil {
		return err
	}
	if n == 0 {
		for i, s := range data.Fixed {
			if _, err := d.Exec(`INSERT INTO fixed_templates(category,concept,due_day,default_amount,sort_order) VALUES(?,?,?,?,?)`,
				s.Category, s.Concept, s.DueDay, s.Amount, i); err != nil {
				return err
			}
		}
	}
	if err := d.QueryRow(`SELECT COUNT(*) FROM income_templates`).Scan(&n); err != nil {
		return err
	}
	if n == 0 {
		for i, s := range data.Incomes {
			if _, err := d.Exec(`INSERT INTO income_templates(source,default_amount,sort_order) VALUES(?,?,?)`,
				s.Source, s.Amount, i); err != nil {
				return err
			}
		}
	}
	return nil
}
