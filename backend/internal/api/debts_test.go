package api

import (
	"net/http"
	"testing"

	"finanzas/internal/store"
)

func TestDebtsLifecycle(t *testing.T) {
	h, _ := newServer(t)
	body := `{"name":"Carro","originalAmount":1200,"balance":1000,"rate":0,"rateType":"MV","payment":100,"insurance":0,"nextNumber":3,"totalCuotas":12,"dueDay":5}`

	w := do(t, h, "POST", "/api/boards/1/debts", body)
	if w.Code != http.StatusCreated {
		t.Fatalf("create: %d %s", w.Code, w.Body)
	}
	path := "/api/boards/1/debts/" + itoa(int(decodeBody[store.DebtDetail](t, w).Debt.ID))

	for _, step := range []struct {
		method, url, body string
		balance           int
	}{
		{"GET", path, "", 1000},
		{"POST", path + "/payments", `{"number":3}`, 900},
		{"POST", path + "/abonos", `{"amount":200,"date":"2026-01-01","strategy":"plazo"}`, 700},
		{"DELETE", path + "/entries/last", "", 900},
		{"PUT", path, body, 1000},
	} {
		w := do(t, h, step.method, step.url, step.body)
		if w.Code != http.StatusOK {
			t.Fatalf("%s %s: %d %s", step.method, step.url, w.Code, w.Body)
		}
		if got := decodeBody[store.DebtDetail](t, w).Debt.Balance; got != step.balance {
			t.Fatalf("%s %s: balance %d, want %d", step.method, step.url, got, step.balance)
		}
	}

	list := decodeBody[store.DebtList](t, do(t, h, "GET", "/api/boards/1/debts", ""))
	if len(list.Debts) != 1 || list.TotalBalance != 1000 {
		t.Fatalf("list: %+v", list)
	}
	if w := do(t, h, "DELETE", path, ""); w.Code != http.StatusNoContent {
		t.Fatalf("delete: %d", w.Code)
	}
}

func TestDebtErrors(t *testing.T) {
	h, _ := newServer(t)
	valid := `{"name":"x","originalAmount":1,"balance":1,"rateType":"MV","payment":1,"nextNumber":1,"totalCuotas":1,"dueDay":1}`
	for _, tc := range []struct {
		method, url, body string
		status            int
	}{
		{"POST", "/api/boards/1/debts", `{}`, 400},
		{"POST", "/api/boards/1/debts", `{`, 400},
		{"PUT", "/api/boards/1/debts/9", `{`, 400},
		{"PUT", "/api/boards/1/debts/9", valid, 404},
		{"GET", "/api/boards/1/debts/9", "", 404},
		{"DELETE", "/api/boards/1/debts/9", "", 404},
		{"POST", "/api/boards/1/debts/9/payments", `{"number":1}`, 404},
		{"POST", "/api/boards/1/debts/9/payments", `{`, 400},
		{"POST", "/api/boards/1/debts/9/abonos", `{`, 400},
		{"DELETE", "/api/boards/1/debts/9/entries/last", "", 404},
	} {
		if w := do(t, h, tc.method, tc.url, tc.body); w.Code != tc.status {
			t.Errorf("%s %s %s: %d, want %d", tc.method, tc.url, tc.body, w.Code, tc.status)
		}
	}
}
