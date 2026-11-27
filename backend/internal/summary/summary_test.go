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
		GastosPendientes: 20, PresupuestoFondo: 15, GastadoFondo: 7, DisponibleFondo: 8, SaldoMes: 85}
	if got != want {
		t.Fatalf("got %+v want %+v", got, want)
	}
}
