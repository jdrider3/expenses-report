package db

import "database/sql"

type fixedSeed struct {
	cat, concept string
	day          int
	amount       int
}

var fixedSeeds = []fixedSeed{
	{"Ahorro e Inversión", "Ahorro (cuenta separada)", 1, 0},
	{"Aportes Personales (quincenal)", "Aporte JD - Quincena 1", 1, 1000000},
	{"Aportes Personales (quincenal)", "Aporte Aleja - Quincena 1", 1, 1000000},
	{"Vivienda", "Arriendo Cota", 3, 3573400},
	{"Telecomunicaciones", "Claro Celular JD", 5, 79000},
	{"Ahorro e Inversión", "Fondo Inversión", 5, 472500},
	{"Telecomunicaciones", "Claro Celular Aleja", 8, 54000},
	{"Telecomunicaciones", "Claro Hogar", 15, 117430},
	{"Deudas y Financiación", "TC Banco Bogotá", 15, 450000},
	{"Deudas y Financiación", "TC Av Villas", 15, 0},
	{"Aportes Personales (quincenal)", "Aporte JD - Quincena 2", 15, 500000},
	{"Aportes Personales (quincenal)", "Aporte Aleja - Quincena 2", 15, 800000},
	{"Vivienda", "Administración Roble", 20, 433700},
	{"Servicios Públicos", "Recibo Gas Cota", 20, 33580},
	{"Servicios Públicos", "Recibo Luz Cota", 20, 92000},
	{"Servicios Públicos", "Recibo Agua Cota", 20, 63000},
	{"Salud", "Plan Complementario", 20, 720000},
	{"Deudas y Financiación", "Cuota Apto", 20, 2442000},
}

var incomeSeeds = []struct {
	source string
	amount int
}{
	{"Salario 1 - JD", 7000000},
	{"Salario 2 - JD", 7000000},
	{"Aleja", 0},
	{"Arriendo (ingreso)", 2200000},
}

// Seed inserts the recurring templates on first run only.
func Seed(d *sql.DB) error {
	var n int
	if err := d.QueryRow(`SELECT COUNT(*) FROM fixed_templates`).Scan(&n); err != nil {
		return err
	}
	if n == 0 {
		for i, s := range fixedSeeds {
			if _, err := d.Exec(`INSERT INTO fixed_templates(category,concept,due_day,default_amount,sort_order) VALUES(?,?,?,?,?)`,
				s.cat, s.concept, s.day, s.amount, i); err != nil {
				return err
			}
		}
	}
	if err := d.QueryRow(`SELECT COUNT(*) FROM income_templates`).Scan(&n); err != nil {
		return err
	}
	if n == 0 {
		for i, s := range incomeSeeds {
			if _, err := d.Exec(`INSERT INTO income_templates(source,default_amount,sort_order) VALUES(?,?,?)`,
				s.source, s.amount, i); err != nil {
				return err
			}
		}
	}
	return nil
}
