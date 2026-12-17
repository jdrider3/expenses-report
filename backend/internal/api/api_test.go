package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"finanzas/internal/auth"
	"finanzas/internal/db"
	"finanzas/internal/store"
)

// withExamples gives a user, who starts with no plantillas, the ones most tests are written around.
func withExamples(t *testing.T, s *store.Store, userID int64) {
	t.Helper()
	ctx := context.Background()
	boards, err := s.As(userID).ListBoards(ctx)
	if err != nil || len(boards) == 0 {
		t.Fatalf("boards: %v %v", boards, err)
	}
	sc, err := s.As(userID).Board(ctx, boards[0].ID)
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range []store.FixedTemplate{
		{Category: "Vivienda", Concept: "Arriendo", DueDay: 5, DefaultAmount: 1_000_000, Active: true},
		{Category: "Servicios Públicos", Concept: "Energía", DueDay: 20, DefaultAmount: 100_000, Active: true},
		{Category: "Telecomunicaciones", Concept: "Internet", DueDay: 15, DefaultAmount: 100_000, Active: true},
	} {
		if err := sc.SaveFixedTemplate(&f); err != nil {
			t.Fatal(err)
		}
	}
	if err := sc.SaveIncomeTemplate(&store.IncomeTemplate{Source: "Salario", DefaultAmount: 3_000_000, Active: true}); err != nil {
		t.Fatal(err)
	}
}

func newServer(t *testing.T) (http.Handler, *store.Store) {
	t.Helper()
	d, err := db.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.Close() })
	s := store.New(d)
	u, err := s.CreateUser(context.Background(), store.NewUser{Username: "owner", Email: "owner@example.com", Role: store.RoleUser, PasswordHash: "unused"})
	if err != nil {
		t.Fatal(err)
	}
	withExamples(t, s, u.ID)
	token, hash, err := auth.NewToken()
	if err != nil {
		t.Fatal(err)
	}
	if err := s.CreateSession(context.Background(), u.ID, hash); err != nil {
		t.Fatal(err)
	}
	h := (&API{S: s}).Handler()
	// Every request of these tests comes from the signed-in owner; auth_test.go covers the login itself.
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.AddCookie(&http.Cookie{Name: sessionCookie, Value: token})
		h.ServeHTTP(w, r)
	}), s
}

func do(t *testing.T, h http.Handler, method, path, body string) *httptest.ResponseRecorder {
	t.Helper()
	var r *http.Request
	if body == "" {
		r = httptest.NewRequest(method, path, nil)
	} else {
		r = httptest.NewRequest(method, path, strings.NewReader(body))
	}
	// Behave like the real client: guard rejects other hosts and non-JSON writes.
	r.Host = "127.0.0.1:8080"
	if body != "" {
		r.Header.Set("Content-Type", "application/json")
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func decodeBody[T any](t *testing.T, w *httptest.ResponseRecorder) T {
	t.Helper()
	var v T
	if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil {
		t.Fatalf("decode %q: %v", w.Body.String(), err)
	}
	return v
}

func createMonth(t *testing.T, h http.Handler, year, month int) store.MonthDetail {
	t.Helper()
	w := do(t, h, "POST", "/api/boards/1/months", `{"year":`+itoa(year)+`,"month":`+itoa(month)+`}`)
	if w.Code != http.StatusCreated {
		t.Fatalf("create month: %d %s", w.Code, w.Body)
	}
	return decodeBody[store.MonthDetail](t, w)
}

func itoa(n int) string {
	b, _ := json.Marshal(n)
	return string(b)
}

func TestMonthsLifecycle(t *testing.T) {
	h, _ := newServer(t)

	w := do(t, h, "GET", "/api/boards/1/months", "")
	if w.Code != 200 || strings.TrimSpace(w.Body.String()) != "[]" {
		t.Fatalf("empty list: %d %q", w.Code, w.Body)
	}
	if ct := w.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Fatalf("content type %q", ct)
	}

	d := createMonth(t, h, 2026, 12)
	if d.Month.Year != 2026 || len(d.Fixed) == 0 || len(d.Contributions) != 2 {
		t.Fatalf("created month: %+v", d.Month)
	}

	w = do(t, h, "GET", "/api/boards/1/months", "")
	if ms := decodeBody[[]store.Month](t, w); len(ms) != 1 {
		t.Fatalf("list: %d", len(ms))
	}
	w = do(t, h, "GET", "/api/boards/1/months/"+itoa(int(d.Month.ID)), "")
	if w.Code != 200 || decodeBody[store.MonthDetail](t, w).Month.ID != d.Month.ID {
		t.Fatalf("get: %d", w.Code)
	}
	if w = do(t, h, "DELETE", "/api/boards/1/months/"+itoa(int(d.Month.ID)), ""); w.Code != http.StatusNoContent {
		t.Fatalf("delete: %d", w.Code)
	}
	if w = do(t, h, "GET", "/api/boards/1/months/"+itoa(int(d.Month.ID)), ""); w.Code != http.StatusNotFound {
		t.Fatalf("get after delete: %d", w.Code)
	}
}

func TestErrorStatuses(t *testing.T) {
	h, _ := newServer(t)
	createMonth(t, h, 2026, 1)

	tests := []struct {
		name, method, path, body string
		want                     int
		wantErr                  string
	}{
		{"get unknown month", "GET", "/api/boards/1/months/999", "", 404, "no encontrado"},
		{"delete unknown month", "DELETE", "/api/boards/1/months/999", "", 404, "no encontrado"},
		{"duplicate month", "POST", "/api/boards/1/months", `{"year":2026,"month":1}`, 400, "invalid input"},
		{"month out of range", "POST", "/api/boards/1/months", `{"year":2026,"month":13}`, 400, "invalid input"},
		{"malformed json", "POST", "/api/boards/1/months", `{nope`, 400, "JSON inválido"},
		{"oversized body", "POST", "/api/boards/1/months", `{"year":2026,"pad":"` + strings.Repeat("x", 2<<20) + `"}`, 413, "demasiado grande"}, // was 400: 413 is the correct status for a body over the limit
		{"update non-numeric id", "PUT", "/api/boards/1/fixed-expenses/abc", `{"concept":"x","dueDate":"2026-01-01","status":"Pendiente"}`, 400, "invalid input"},
		{"update unknown fixed", "PUT", "/api/boards/1/fixed-expenses/999", `{"concept":"x","dueDate":"2026-01-01","status":"Pendiente"}`, 404, "no encontrado"},
		{"fixed bad status", "POST", "/api/boards/1/fixed-expenses", `{"monthId":1,"concept":"x","dueDate":"2026-01-01","status":"Recibido"}`, 400, "invalid input"},
		{"delete unknown income", "DELETE", "/api/boards/1/incomes/999", "", 404, "no encontrado"},
		{"template bad day", "POST", "/api/boards/1/templates/fixed", `{"concept":"x","dueDay":40}`, 400, "invalid input"},
		{"negative contribution", "POST", "/api/boards/1/months", `{"year":2026,"month":2,"aporte1":-1}`, 400, "invalid input"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			w := do(t, h, tc.method, tc.path, tc.body)
			if w.Code != tc.want {
				t.Fatalf("status %d want %d (%s)", w.Code, tc.want, w.Body)
			}
			msg := decodeBody[map[string]string](t, w)["error"]
			if !strings.Contains(msg, tc.wantErr) {
				t.Fatalf("error %q should contain %q", msg, tc.wantErr)
			}
		})
	}
}

func TestInternalErrorsDoNotLeakDetails(t *testing.T) {
	h, s := newServer(t)
	s.DB.Close()
	w := do(t, h, "GET", "/api/boards/1/months", "")
	if w.Code != http.StatusInternalServerError {
		t.Fatalf("status %d", w.Code)
	}
	if msg := decodeBody[map[string]string](t, w)["error"]; msg != "error interno" {
		t.Fatalf("message %q must not expose internals", msg)
	}
	for _, p := range []string{"/api/boards/1/months/1", "/api/boards/1/templates/fixed", "/api/boards/1/templates/income"} {
		if w := do(t, h, "GET", p, ""); w.Code != http.StatusInternalServerError {
			t.Errorf("%s: status %d", p, w.Code)
		}
	}
	if w := do(t, h, "POST", "/api/boards/1/months", `{"year":2026,"month":2}`); w.Code != http.StatusInternalServerError && w.Code != http.StatusBadRequest {
		t.Errorf("create with closed db: %d", w.Code)
	}
}

func TestCRUDEndpoints(t *testing.T) {
	h, _ := newServer(t)
	m := createMonth(t, h, 2026, 3)
	mid := itoa(int(m.Month.ID))

	cases := []struct {
		name, base, create, update string
		idField                    string
	}{
		{"fixed expense", "/api/boards/1/fixed-expenses",
			`{"monthId":` + mid + `,"category":"Salud","concept":"Plan","dueDate":"2026-03-20","amount":10,"status":"Pendiente"}`,
			`{"monthId":` + mid + `,"category":"Salud","concept":"Plan","dueDate":"2026-03-21","amount":20,"status":"Pagado"}`, "id"},
		{"income", "/api/boards/1/incomes",
			`{"monthId":` + mid + `,"source":"Bono","amount":5,"status":"Pendiente"}`,
			`{"monthId":` + mid + `,"source":"Bono","amount":6,"status":"Recibido"}`, "id"},
		{"variable expense", "/api/boards/1/variable-expenses",
			`{"monthId":` + mid + `,"date":"2026-03-02","concept":"Cine","category":"Ocio","amount":3}`,
			`{"monthId":` + mid + `,"date":"2026-03-02","concept":"Cine","category":"Ocio","amount":4}`, "id"},
		{"fixed template", "/api/boards/1/templates/fixed",
			`{"category":"Vivienda","concept":"Seguro","dueDay":9,"defaultAmount":7,"active":true}`,
			`{"category":"Vivienda","concept":"Seguro","dueDay":10,"defaultAmount":8,"active":false}`, "id"},
		{"income template", "/api/boards/1/templates/income",
			`{"source":"Extra","defaultAmount":1,"active":true}`,
			`{"source":"Extra","defaultAmount":2,"active":true}`, "id"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			w := do(t, h, "POST", tc.base, tc.create)
			if w.Code != http.StatusCreated {
				t.Fatalf("create: %d %s", w.Code, w.Body)
			}
			id := decodeBody[map[string]any](t, w)[tc.idField].(float64)
			if id == 0 {
				t.Fatal("created entity must get an id")
			}
			path := tc.base + "/" + itoa(int(id))

			// A client-supplied id on POST must be ignored (always an insert).
			w = do(t, h, "POST", tc.base, strings.Replace(tc.create, "{", `{"id":`+itoa(int(id))+",", 1))
			if w.Code != http.StatusCreated {
				t.Fatalf("create with id: %d %s", w.Code, w.Body)
			}
			if again := decodeBody[map[string]any](t, w)[tc.idField].(float64); again == id {
				t.Fatal("POST must not reuse a client-supplied id")
			}

			w = do(t, h, "PUT", path, tc.update)
			if w.Code != 200 {
				t.Fatalf("update: %d %s", w.Code, w.Body)
			}
			if got := decodeBody[map[string]any](t, w)[tc.idField].(float64); got != id {
				t.Fatalf("update returned id %v want %v", got, id)
			}
			if w = do(t, h, "DELETE", path, ""); w.Code != http.StatusNoContent {
				t.Fatalf("delete: %d", w.Code)
			}
			if w = do(t, h, "DELETE", path, ""); w.Code != http.StatusNotFound {
				t.Fatalf("second delete: %d", w.Code)
			}
		})
	}
}

func TestTemplatesListEndpoints(t *testing.T) {
	h, _ := newServer(t)
	w := do(t, h, "GET", "/api/boards/1/templates/fixed", "")
	if w.Code != 200 || len(decodeBody[[]store.FixedTemplate](t, w)) == 0 {
		t.Fatalf("fixed templates: %d %s", w.Code, w.Body)
	}
	w = do(t, h, "GET", "/api/boards/1/templates/income", "")
	if w.Code != 200 || len(decodeBody[[]store.IncomeTemplate](t, w)) == 0 {
		t.Fatalf("income templates: %d %s", w.Code, w.Body)
	}
}

func TestContributionsAreSetAtCreationAndCannotBeEdited(t *testing.T) {
	h, _ := newServer(t)
	w := do(t, h, "POST", "/api/boards/1/months", `{"year":2026,"month":4,"aporte1":1650000,"aporte2":1500000}`)
	if w.Code != http.StatusCreated {
		t.Fatalf("create: %d %s", w.Code, w.Body)
	}
	m := decodeBody[store.MonthDetail](t, w)
	if m.Contributions[0].Amount != 1_650_000 || m.Contributions[1].Amount != 1_500_000 || m.Summary.PresupuestoFondo != 3_150_000 {
		t.Fatalf("contributions %+v summary %+v", m.Contributions, m.Summary)
	}
	id := itoa(int(m.Contributions[0].ID))
	if w := do(t, h, "PUT", "/api/fund-contributions/"+id, `{"amount":1}`); w.Code != http.StatusNotFound && w.Code != http.StatusMethodNotAllowed {
		t.Fatalf("editing a contribution must not be possible, got %d", w.Code)
	}
}

func TestUnknownRouteAndMethod(t *testing.T) {
	h, _ := newServer(t)
	if w := do(t, h, "GET", "/api/nope", ""); w.Code != http.StatusNotFound {
		t.Errorf("unknown route: %d", w.Code)
	}
	// PATCH is a write like POST and PUT, so the guard asks for a JSON body first (admin routes use PATCH).
	if w := do(t, h, "PATCH", "/api/boards/1/months", "{}"); w.Code != http.StatusMethodNotAllowed {
		t.Errorf("unsupported method: %d", w.Code)
	}
}

func TestFundTemplateEndpoints(t *testing.T) {
	h, _ := newServer(t)
	w := do(t, h, "GET", "/api/boards/1/templates/fund", "")
	if w.Code != 200 || decodeBody[store.FundSettings](t, w) != (store.FundSettings{Frequency: store.Quincenal}) {
		t.Fatalf("defaults: %d %s", w.Code, w.Body)
	}
	w = do(t, h, "PUT", "/api/boards/1/templates/fund", `{"frequency":"Mensual","aporte1":3000000,"aporte2":0}`)
	if w.Code != 200 {
		t.Fatalf("save: %d %s", w.Code, w.Body)
	}
	got := decodeBody[store.FundSettings](t, do(t, h, "GET", "/api/boards/1/templates/fund", ""))
	if got != (store.FundSettings{Frequency: store.Mensual, Aporte1: 3_000_000}) {
		t.Fatalf("saved %+v", got)
	}
	if w := do(t, h, "PUT", "/api/boards/1/templates/fund", `{"frequency":"Semanal"}`); w.Code != 400 {
		t.Fatalf("invalid frequency: %d", w.Code)
	}
	if w := do(t, h, "PUT", "/api/boards/1/templates/fund", `[`); w.Code != 400 {
		t.Fatalf("malformed: %d", w.Code)
	}
}

func TestCreateMensualMonth(t *testing.T) {
	h, _ := newServer(t)
	w := do(t, h, "POST", "/api/boards/1/months", `{"year":2026,"month":6,"frequency":"Mensual","aporte1":3000000}`)
	if w.Code != http.StatusCreated {
		t.Fatalf("create: %d %s", w.Code, w.Body)
	}
	m := decodeBody[store.MonthDetail](t, w)
	if len(m.Contributions) != 1 || m.Summary.PresupuestoFondo != 3_000_000 {
		t.Fatalf("contributions %+v summary %+v", m.Contributions, m.Summary)
	}
	if w := do(t, h, "POST", "/api/boards/1/months", `{"year":2026,"month":7,"frequency":"Semanal"}`); w.Code != 400 {
		t.Fatalf("invalid frequency: %d", w.Code)
	}
}

func TestSavingsTemplateEndpoints(t *testing.T) {
	h, _ := newServer(t)
	w := do(t, h, "GET", "/api/boards/1/templates/savings", "")
	if w.Code != 200 || decodeBody[store.SavingsSettings](t, w) != (store.SavingsSettings{}) {
		t.Fatalf("defaults: %d %s", w.Code, w.Body)
	}
	if w := do(t, h, "PUT", "/api/boards/1/templates/savings", `{"defaultBase":500000,"goal":5000000}`); w.Code != 200 {
		t.Fatalf("save: %d %s", w.Code, w.Body)
	}
	got := decodeBody[store.SavingsSettings](t, do(t, h, "GET", "/api/boards/1/templates/savings", ""))
	if got != (store.SavingsSettings{DefaultBase: 500_000, Goal: 5_000_000}) {
		t.Fatalf("saved %+v", got)
	}
	if w := do(t, h, "PUT", "/api/boards/1/templates/savings", `{"defaultBase":-1}`); w.Code != 400 {
		t.Fatalf("negative: %d", w.Code)
	}
	if w := do(t, h, "PUT", "/api/boards/1/templates/savings", `[`); w.Code != 400 {
		t.Fatalf("malformed: %d", w.Code)
	}
}

func TestCreateMonthSavingsBase(t *testing.T) {
	h, _ := newServer(t)
	do(t, h, "PUT", "/api/boards/1/templates/savings", `{"defaultBase":500000,"goal":5000000}`)

	def := createMonth(t, h, 2026, 1)
	if def.Month.SavingsBase != 500_000 || def.SavingsGoal != 5_000_000 {
		t.Fatalf("default: base %d goal %d", def.Month.SavingsBase, def.SavingsGoal)
	}
	w := do(t, h, "POST", "/api/boards/1/months", `{"year":2026,"month":2,"savingsBase":250000}`)
	if w.Code != http.StatusCreated || decodeBody[store.MonthDetail](t, w).Month.SavingsBase != 250_000 {
		t.Fatalf("override: %d %s", w.Code, w.Body)
	}
	if w := do(t, h, "POST", "/api/boards/1/months", `{"year":2026,"month":3,"savingsBase":-5}`); w.Code != 400 {
		t.Fatalf("negative base: %d", w.Code)
	}
}

func TestChangeTheFixedAhorroOfAMonth(t *testing.T) {
	h, _ := newServer(t)
	do(t, h, "PUT", "/api/boards/1/templates/savings", `{"defaultBase":100000,"goal":5000000}`)
	m := createMonth(t, h, 2026, 1)
	before := m.Summary.SaldoMes
	path := "/api/boards/1/months/" + itoa(int(m.Month.ID)) + "/savings"

	w := do(t, h, "PUT", path, `{"savingsBase":300000}`)
	if w.Code != 200 {
		t.Fatalf("change: %d %s", w.Code, w.Body)
	}
	d := decodeBody[store.MonthDetail](t, w)
	if d.Month.SavingsBase != 300_000 || d.Summary.AhorroFijo != 300_000 || d.Summary.SaldoMes != before+100_000-300_000 {
		t.Fatalf("after: %+v", d.Summary)
	}
	// The goal is the month's own, and a field that is left out stays as it was.
	w = do(t, h, "PUT", path, `{"savingsGoal":7000000}`)
	d = decodeBody[store.MonthDetail](t, w)
	if w.Code != 200 || d.SavingsGoal != 7_000_000 || d.Month.SavingsBase != 300_000 || d.Summary.MetaAhorro != 7_000_000 {
		t.Fatalf("goal: %d %+v", w.Code, d)
	}
	if got := decodeBody[store.SavingsSettings](t, do(t, h, "GET", "/api/boards/1/templates/savings", "")); got.Goal != 5_000_000 {
		t.Fatalf("the plantilla goal must not change: %+v", got)
	}
	for name, c := range map[string]struct {
		path, body string
		want       int
	}{
		"negative":      {path, `{"savingsBase":-1}`, 400},
		"negative goal": {path, `{"savingsGoal":-1}`, 400},
		"unknown field": {path, `{"savingsBase":1,"x":2}`, 400},
		"missing month": {"/api/boards/1/months/999/savings", `{"savingsBase":1}`, 404},
	} {
		if w := do(t, h, "PUT", c.path, c.body); w.Code != c.want {
			t.Errorf("%s: %d %s", name, w.Code, w.Body)
		}
	}
}

func TestTheFixedAhorroCannotExceedWhatTheIncomeCovers(t *testing.T) {
	h, _ := newServer(t)
	m := createMonth(t, h, 2026, 1)
	path := "/api/boards/1/months/" + itoa(int(m.Month.ID)) + "/savings"
	w := do(t, h, "PUT", path, `{"savingsBase":900000000}`)
	if w.Code != 400 || !strings.Contains(w.Body.String(), "el ahorro fijo no puede superar") {
		t.Fatalf("change: %d %s", w.Code, w.Body)
	}
	if w = do(t, h, "POST", "/api/boards/1/months", `{"year":2026,"month":2,"savingsBase":900000000}`); w.Code != 400 {
		t.Fatalf("create: %d %s", w.Code, w.Body)
	}
	if w = do(t, h, "PUT", path, `{"savingsBase":`+itoa(m.Summary.AhorroMaximo)+`}`); w.Code != 200 {
		t.Fatalf("at the ceiling: %d %s", w.Code, w.Body)
	}
}
