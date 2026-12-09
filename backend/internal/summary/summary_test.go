package summary

import "testing"

func TestCalculate(t *testing.T) {
	got := Calculate(
		[]Item{{100, "Recibido"}, {50, "Pendiente"}, {999, "N/A"}},
		[]Item{{30, "Pagado"}, {20, "Pendiente"}, {500, "N/A"}},
		[]int{10, 5},
		[]int{4, 3},
		0, 0,
	)
	want := Summary{IngresosEsperados: 150, IngresosRecibidos: 100, GastosFijos: 50, GastosPagados: 30,
		GastosPendientes: 20, PresupuestoFondo: 15, GastadoFondo: 7, DisponibleFondo: 8, SaldoMes: 93, AhorroPosible: 93, AhorroMaximo: 85}
	if got != want {
		t.Fatalf("got %+v want %+v", got, want)
	}
}

func TestCalculateSaldoIgnoresFundBudget(t *testing.T) {
	tests := []struct {
		name          string
		contributions []int
		variable      []int
		want          int
	}{
		{"nothing spent keeps the whole budget in the saldo", []int{500, 500}, nil, 1000 - 400},
		{"budget size does not matter", []int{9999}, []int{100}, 1000 - 400 - 100},
		{"overspending the fund reduces the saldo by what was spent", []int{100}, []int{300}, 1000 - 400 - 300},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Calculate([]Item{{1000, "Recibido"}}, []Item{{400, "Pendiente"}}, tt.contributions, tt.variable, 0, 0)
			if got.SaldoMes != tt.want {
				t.Fatalf("SaldoMes = %d, want %d", got.SaldoMes, tt.want)
			}
		})
	}
}

func TestCalculateAhorroFijoComesOffTheSaldo(t *testing.T) {
	income := []Item{{1000, "Recibido"}, {500, "N/A"}}
	fixed := []Item{{300, "Pendiente"}}
	got := Calculate(income, fixed, []int{999}, []int{100}, 200, 0)
	if got.SaldoMes != 1000-300-100-200 || got.AhorroFijo != 200 {
		t.Fatalf("got %+v", got)
	}
	if got.PorcentajeMeta != 0 || got.MetaAhorro != 0 {
		t.Fatalf("no goal, no percent: %+v", got)
	}
}

func TestCalculatePercentOfTheGoal(t *testing.T) {
	// Income 1000, fixed 300, fixed Ahorro 200: 500 is left before spending anything else.
	tests := []struct {
		name       string
		spent      []int
		meta       int
		saldo      int
		posible    int
		percentage int
	}{
		{"nothing spent is far over the goal", nil, 400, 500, 700, 175},
		{"spending lowers the percent", []int{300}, 400, 200, 400, 100},
		{"under the goal", []int{500}, 800, 0, 200, 25},
		{"rounds to the nearest percent", []int{500}, 300, 0, 200, 67},
		{"overspending never goes below zero", []int{900}, 400, -200, 0, 0},
		{"no goal, no percent", nil, 0, 500, 700, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Calculate([]Item{{1000, "Recibido"}}, []Item{{300, "Pagado"}}, nil, tt.spent, 200, tt.meta)
			if got.SaldoMes != tt.saldo || got.AhorroPosible != tt.posible || got.PorcentajeMeta != tt.percentage {
				t.Fatalf("got saldo %d posible %d percent %d, want %d %d %d", got.SaldoMes, got.AhorroPosible, got.PorcentajeMeta, tt.saldo, tt.posible, tt.percentage)
			}
		})
	}
}

func TestTheFixedAhorroGoesDownInsteadOfTheSaldoGoingNegative(t *testing.T) {
	// Income 1000 and fixed expenses 300 leave 700 before the fixed Ahorro of 500.
	tests := []struct {
		name             string
		spent            []int
		ahorro, saldo    int
		planned, posible int
	}{
		{"covered: the Ahorro stays as planned", []int{100}, 500, 100, 500, 600},
		{"exactly covered", []int{200}, 500, 0, 500, 500},
		{"not covered: the Ahorro goes down and the Saldo is 0", []int{400}, 300, 0, 500, 300},
		{"the Ahorro is used up", []int{700}, 0, 0, 500, 0},
		{"only then the Saldo is negative", []int{900}, 0, -200, 500, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Calculate([]Item{{1000, "Recibido"}}, []Item{{300, "Pagado"}}, nil, tt.spent, 500, 0)
			if got.AhorroFijo != tt.ahorro || got.SaldoMes != tt.saldo || got.AhorroPlaneado != tt.planned || got.AhorroPosible != tt.posible {
				t.Fatalf("got ahorro %d saldo %d planned %d posible %d; want %d %d %d %d",
					got.AhorroFijo, got.SaldoMes, got.AhorroPlaneado, got.AhorroPosible, tt.ahorro, tt.saldo, tt.planned, tt.posible)
			}
		})
	}
}

func TestAhorroMaximoIsWhatIsLeftAfterFixedExpensesAndTheFundBudget(t *testing.T) {
	tests := []struct {
		name    string
		incomes []Item
		fixed   []Item
		fund    []int
		want    int
	}{
		{"income minus fixed minus budget", []Item{{1000, "Recibido"}}, []Item{{300, "Pagado"}}, []int{100, 100}, 500},
		{"N/A items do not count", []Item{{1000, "Recibido"}, {900, "N/A"}}, []Item{{300, "Pagado"}, {400, "N/A"}}, nil, 700},
		{"never below zero", []Item{{100, "Recibido"}}, []Item{{300, "Pagado"}}, []int{50}, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := Calculate(tt.incomes, tt.fixed, tt.fund, nil, 0, 0).AhorroMaximo; got != tt.want {
				t.Fatalf("got %d want %d", got, tt.want)
			}
		})
	}
}
