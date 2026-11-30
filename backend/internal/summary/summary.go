package summary

// Minimal inputs so the calculation is independent of the storage layer.
type Item struct {
	Amount int
	Status string
}

type Summary struct {
	IngresosEsperados int `json:"ingresosEsperados"`
	IngresosRecibidos int `json:"ingresosRecibidos"`
	GastosFijos       int `json:"gastosFijos"`
	GastosPagados     int `json:"gastosPagados"`
	GastosPendientes  int `json:"gastosPendientes"`
	PresupuestoFondo  int `json:"presupuestoFondo"`
	GastadoFondo      int `json:"gastadoFondo"`
	DisponibleFondo   int `json:"disponibleFondo"`
	SaldoMes          int `json:"saldoMes"`
}

// Calculate computes month totals. Items with status "N/A" are ignored.
func Calculate(incomes, fixed []Item, contributions, variable []int) Summary {
	var s Summary
	for _, i := range incomes {
		if i.Status == "N/A" {
			continue
		}
		s.IngresosEsperados += i.Amount
		if i.Status == "Recibido" {
			s.IngresosRecibidos += i.Amount
		}
	}
	for _, f := range fixed {
		if f.Status == "N/A" {
			continue
		}
		s.GastosFijos += f.Amount
		if f.Status == "Pagado" {
			s.GastosPagados += f.Amount
		} else {
			s.GastosPendientes += f.Amount
		}
	}
	for _, c := range contributions {
		s.PresupuestoFondo += c
	}
	for _, v := range variable {
		s.GastadoFondo += v
	}
	s.DisponibleFondo = s.PresupuestoFondo - s.GastadoFondo
	// The fund budget is informational: only what was actually spent affects the balance.
	s.SaldoMes = s.IngresosEsperados - s.GastosFijos - s.GastadoFondo
	return s
}
