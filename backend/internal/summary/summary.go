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
	// AhorroFijo is the fixed Ahorro actually set aside: what was planned, or less when the month's money did not
	// cover it (the Saldo never goes below zero while there is Ahorro left to give).
	AhorroFijo int `json:"ahorroFijo"`
	// AhorroPlaneado is the fixed Ahorro the month was set up with.
	AhorroPlaneado int `json:"ahorroPlaneado"`
	// MetaAhorro is the savings goal (0 when none is set).
	MetaAhorro int `json:"metaAhorro"`
	// AhorroPosible is what could go to the goal: the fixed Ahorro plus what is left of the Saldo, never below 0.
	AhorroPosible int `json:"ahorroPosible"`
	// AhorroMaximo is the most the fixed Ahorro can be for the month to add up: what is left of the expected income
	// after the fixed expenses and the budget for Gastos del día a día, never below 0.
	AhorroMaximo int `json:"ahorroMaximo"`
	// PorcentajeMeta is AhorroPosible as a rounded percent of the goal. It may exceed 100; 0 without a goal.
	PorcentajeMeta int `json:"porcentajeMeta"`
}

// Calculate computes month totals. Items with status "N/A" are ignored. ahorroFijo is the planned fixed Ahorro, which comes
// off the Saldo, and meta is the savings goal (0 for none).
func Calculate(incomes, fixed []Item, contributions, variable []int, ahorroFijo, meta int) Summary {
	s := Summary{AhorroPlaneado: ahorroFijo, MetaAhorro: meta}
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
	s.AhorroMaximo = max(0, s.IngresosEsperados-s.GastosFijos-s.PresupuestoFondo)
	// What is left after the expenses. The fixed Ahorro comes out of it first; when it does not cover it, the Ahorro goes
	// down to make up the difference, and the Saldo only turns negative once there is no Ahorro left.
	left := s.IngresosEsperados - s.GastosFijos - s.GastadoFondo
	s.AhorroFijo = min(ahorroFijo, max(0, left))
	s.SaldoMes = left - s.AhorroFijo
	// What is left of the Saldo goes toward the goal on top of the fixed Ahorro, so spending more lowers the percent.
	s.AhorroPosible = max(0, s.AhorroFijo+s.SaldoMes)
	if meta > 0 {
		s.PorcentajeMeta = (100*s.AhorroPosible + meta/2) / meta
	}
	return s
}
