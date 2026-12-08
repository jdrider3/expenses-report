package api

import (
	"net/http"
	"strings"
	"testing"

	"finanzas/internal/store"
)

// settle marks every fixed expense of the month as Pagado so it can be closed.
func settle(t *testing.T, h http.Handler, d store.MonthDetail) {
	t.Helper()
	for _, f := range d.Fixed {
		body := `{"monthId":` + itoa(int(d.Month.ID)) + `,"category":"` + f.Category + `","concept":"` + f.Concept +
			`","dueDate":"` + f.DueDate + `","amount":` + itoa(f.Amount) + `,"status":"Pagado"}`
		if w := do(t, h, "PUT", "/api/boards/1/fixed-expenses/"+itoa(int(f.ID)), body); w.Code != 200 {
			t.Fatalf("settle: %d %s", w.Code, w.Body)
		}
	}
}

func closePath(d store.MonthDetail, action string) string {
	return "/api/boards/1/months/" + itoa(int(d.Month.ID)) + "/" + action
}

func TestCloseMonthEndpoint(t *testing.T) {
	h, _ := newServer(t)
	m := createMonth(t, h, 2026, 3)

	w := do(t, h, "POST", closePath(m, "close"), `{"destination":"Siguiente"}`)
	if w.Code != 400 || !strings.Contains(w.Body.String(), "gastos fijos pendientes") {
		t.Fatalf("pending fixed expenses must block the close: %d %s", w.Code, w.Body)
	}

	settle(t, h, m)
	w = do(t, h, "POST", closePath(m, "close"), `{"destination":"Siguiente"}`)
	if w.Code != 200 {
		t.Fatalf("close: %d %s", w.Code, w.Body)
	}
	d := decodeBody[store.MonthDetail](t, w)
	if d.Month.ClosedAt == "" || d.Report == nil || d.Report.Destination != store.DestSiguiente {
		t.Fatalf("closed month %+v report %+v", d.Month, d.Report)
	}

	if w := do(t, h, "POST", closePath(m, "close"), `{"destination":"Siguiente"}`); w.Code != http.StatusConflict {
		t.Fatalf("closing twice: %d", w.Code)
	}
	if w := do(t, h, "GET", "/api/boards/1/months/"+itoa(int(m.Month.ID)), ""); decodeBody[store.MonthDetail](t, w).Report == nil {
		t.Fatal("GET must return the stored report")
	}
}

func TestCloseMonthEndpointErrors(t *testing.T) {
	h, _ := newServer(t)
	m := createMonth(t, h, 2026, 3)
	settle(t, h, m)
	tests := []struct {
		name, path, body string
		want             int
	}{
		{"unknown destination", closePath(m, "close"), `{"destination":"Banco"}`, 400},
		{"malformed JSON", closePath(m, "close"), `[`, 400},
		{"missing month", "/api/boards/1/months/999/close", `{"destination":"Ahorro"}`, 404},
		{"reopen a month that is open", closePath(m, "reopen"), "{}", 409},
		{"reopen a missing month", "/api/boards/1/months/999/reopen", "{}", 404},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if w := do(t, h, "POST", tt.path, tt.body); w.Code != tt.want {
				t.Fatalf("got %d %s, want %d", w.Code, w.Body, tt.want)
			}
		})
	}
}

func TestClosedMonthRejectsEditsWith409AndReopens(t *testing.T) {
	h, _ := newServer(t)
	m := createMonth(t, h, 2026, 3)
	mid := itoa(int(m.Month.ID))
	settle(t, h, m)
	if w := do(t, h, "POST", closePath(m, "close"), `{"destination":"Siguiente"}`); w.Code != 200 {
		t.Fatalf("close: %d %s", w.Code, w.Body)
	}

	expense := `{"monthId":` + mid + `,"date":"2026-03-02","concept":"Cine","category":"Ocio","amount":3}`
	for name, req := range map[string][3]string{
		"add expense":   {"POST", "/api/boards/1/variable-expenses", expense},
		"delete income": {"DELETE", "/api/boards/1/incomes/" + itoa(int(m.Incomes[0].ID)), ""},
		"delete month":  {"DELETE", "/api/boards/1/months/" + mid, ""},
	} {
		if w := do(t, h, req[0], req[1], req[2]); w.Code != http.StatusConflict {
			t.Errorf("%s: %d %s, want 409", name, w.Code, w.Body)
		}
	}

	w := do(t, h, "POST", closePath(m, "reopen"), "{}")
	if w.Code != 200 {
		t.Fatalf("reopen: %d %s", w.Code, w.Body)
	}
	if d := decodeBody[store.MonthDetail](t, w); d.Month.ClosedAt != "" || d.Report != nil {
		t.Fatalf("still closed: %+v", d.Month)
	}
	if w := do(t, h, "POST", "/api/boards/1/variable-expenses", expense); w.Code != http.StatusCreated {
		t.Fatalf("a reopened month is editable: %d %s", w.Code, w.Body)
	}
}

func TestCloseToAhorroNeedsAPositiveSaldoOverTheAPI(t *testing.T) {
	h, _ := newServer(t)
	m := createMonth(t, h, 2026, 3) // seed incomes are Pendiente but count as expected income
	settle(t, h, m)
	// Spend more than the whole income so the saldo goes negative.
	body := `{"monthId":` + itoa(int(m.Month.ID)) + `,"date":"2026-03-02","concept":"Todo","category":"","amount":999999999}`
	if w := do(t, h, "POST", "/api/boards/1/variable-expenses", body); w.Code != http.StatusCreated {
		t.Fatalf("expense: %d %s", w.Code, w.Body)
	}
	if w := do(t, h, "POST", closePath(m, "close"), `{"destination":"Ahorro"}`); w.Code != 400 {
		t.Fatalf("Ahorro with a negative saldo: %d %s", w.Code, w.Body)
	}
	if w := do(t, h, "POST", closePath(m, "close"), `{"destination":"Siguiente"}`); w.Code != 200 {
		t.Fatalf("a negative saldo can go to the next month: %d %s", w.Code, w.Body)
	}
}

func TestCarryAppearsInTheNextMonthOverTheAPI(t *testing.T) {
	h, _ := newServer(t)
	m := createMonth(t, h, 2026, 3)
	settle(t, h, m)
	w := do(t, h, "POST", closePath(m, "close"), `{"destination":"Siguiente"}`)
	if w.Code != 200 {
		t.Fatalf("close: %d %s", w.Code, w.Body)
	}
	saldo := decodeBody[store.MonthDetail](t, w).Report.Summary.SaldoMes

	next := createMonth(t, h, 2026, 4)
	var carry *store.Income
	for i := range next.Incomes {
		if next.Incomes[i].Carry {
			carry = &next.Incomes[i]
		}
	}
	if saldo != 0 && (carry == nil || carry.Amount != saldo || carry.Source != store.CarrySource) {
		t.Fatalf("carry %+v, saldo %d", carry, saldo)
	}
}
