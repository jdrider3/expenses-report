package summary

import "testing"

func TestCalculate(t *testing.T) {
	got := Calculate(
		[]Item{{100, "Recibido"}, {50, "Pendiente"}, {999, "N/A"}},
		[]Item{{30, "Pagado"}, {20, "Pendiente"}, {500, "N/A"}},
		[]int{10, 5},
		[]int{4, 3},
	)
	want := Summary{IngresosEsperados: 150, IngresosRecibidos: 100, GastosFijos: 50, GastosPagados: 30,
		GastosPendientes: 20, PresupuestoFondo: 15, GastadoFondo: 7, DisponibleFondo: 8, SaldoMes: 93}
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
			got := Calculate([]Item{{1000, "Recibido"}}, []Item{{400, "Pendiente"}}, tt.contributions, tt.variable)
			if got.SaldoMes != tt.want {
				t.Fatalf("SaldoMes = %d, want %d", got.SaldoMes, tt.want)
			}
		})
	}
}
