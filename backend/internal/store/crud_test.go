package store

import (
	"context"
	"errors"
	"testing"

	"finanzas/internal/db"
)

func newStore(t *testing.T) *Store {
	t.Helper()
	d, err := db.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.Close() })
	return New(d)
}

func newMonth(t *testing.T, s *Store, year, month int) int64 {
	t.Helper()
	id, err := s.CreateMonth(year, month, false, FundSettings{})
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func TestDaysIn(t *testing.T) {
	tests := []struct {
		year, month, want int
	}{
		{2026, 1, 31}, {2026, 4, 30}, {2026, 2, 28}, {2028, 2, 29}, {1900, 2, 28}, {2000, 2, 29}, {2026, 12, 31},
	}
	for _, tc := range tests {
		if got := daysIn(tc.year, tc.month); got != tc.want {
			t.Errorf("daysIn(%d,%d)=%d want %d", tc.year, tc.month, got, tc.want)
		}
	}
}

func TestCreateMonthValidation(t *testing.T) {
	s := newStore(t)
	tests := []struct {
		name        string
		year, month int
	}{
		{"month zero", 2026, 0}, {"month 13", 2026, 13}, {"year too small", 1999, 5}, {"year too large", 2101, 5},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := s.CreateMonth(tc.year, tc.month, false, FundSettings{}); !errors.Is(err, ErrInvalid) {
				t.Fatalf("want ErrInvalid, got %v", err)
			}
		})
	}
}

func TestCreateMonthDuplicateIsInvalid(t *testing.T) {
	s := newStore(t)
	newMonth(t, s, 2026, 5)
	if _, err := s.CreateMonth(2026, 5, false, FundSettings{}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("want ErrInvalid, got %v", err)
	}
}

func TestCreateMonthClampsDueDayToMonthLength(t *testing.T) {
	s := newStore(t)
	if err := s.SaveFixedTemplate(&FixedTemplate{Concept: "Fin de mes", DueDay: 31, Active: true}); err != nil {
		t.Fatal(err)
	}
	tests := []struct {
		year, month int
		want        string
	}{
		{2026, 2, "2026-02-28"}, {2028, 2, "2028-02-29"}, {2026, 4, "2026-04-30"},
	}
	for _, tc := range tests {
		id := newMonth(t, s, tc.year, tc.month)
		m, err := s.GetMonth(id)
		if err != nil {
			t.Fatal(err)
		}
		found := false
		for _, f := range m.Fixed {
			if f.Concept == "Fin de mes" {
				found = true
				if f.DueDate != tc.want {
					t.Errorf("%d-%02d: due date %s want %s", tc.year, tc.month, f.DueDate, tc.want)
				}
			}
		}
		if !found {
			t.Errorf("%d-%02d: template row missing", tc.year, tc.month)
		}
	}
}

func TestCreateMonthSkipsInactiveTemplates(t *testing.T) {
	s := newStore(t)
	ts, _ := s.ListFixedTemplates()
	ts[0].Active = false
	if err := s.SaveFixedTemplate(&ts[0]); err != nil {
		t.Fatal(err)
	}
	m, _ := s.GetMonth(newMonth(t, s, 2026, 6))
	if len(m.Fixed) != len(ts)-1 {
		t.Fatalf("fixed rows: %d want %d", len(m.Fixed), len(ts)-1)
	}
}

func TestCreateMonthCopyPreviousCarriesIncomes(t *testing.T) {
	s := newStore(t)
	m1, _ := s.GetMonth(newMonth(t, s, 2026, 1))
	inc := m1.Incomes[0]
	inc.Amount = 123
	if err := s.SaveIncome(&inc); err != nil {
		t.Fatal(err)
	}

	id2, err := s.CreateMonth(2026, 2, true, FundSettings{})
	if err != nil {
		t.Fatal(err)
	}
	m2, _ := s.GetMonth(id2)
	if m2.Incomes[0].Amount != 123 {
		t.Errorf("income amount %d want 123", m2.Incomes[0].Amount)
	}

	id3, _ := s.CreateMonth(2026, 3, false, FundSettings{})
	m3, _ := s.GetMonth(id3)
	if m3.Incomes[0].Amount == 123 {
		t.Error("without copyPrevious, template defaults must be used")
	}
}

func TestListMonthsNewestFirst(t *testing.T) {
	s := newStore(t)
	ms, err := s.ListMonths()
	if err != nil || len(ms) != 0 {
		t.Fatalf("empty list: %v %v", ms, err)
	}
	newMonth(t, s, 2026, 3)
	newMonth(t, s, 2025, 12)
	newMonth(t, s, 2026, 11)
	ms, _ = s.ListMonths()
	got := [][2]int{}
	for _, m := range ms {
		got = append(got, [2]int{m.Year, m.Month})
	}
	want := [][2]int{{2026, 11}, {2026, 3}, {2025, 12}}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("order %v want %v", got, want)
		}
	}
}

func TestGetAndDeleteMonthNotFound(t *testing.T) {
	s := newStore(t)
	if _, err := s.GetMonth(999); !errors.Is(err, ErrNotFound) {
		t.Fatalf("GetMonth: %v", err)
	}
	if err := s.DeleteMonth(999); !errors.Is(err, ErrNotFound) {
		t.Fatalf("DeleteMonth: %v", err)
	}
}

func TestGetMonthSummaryAndCascadeDelete(t *testing.T) {
	s := newStore(t)
	id := newMonth(t, s, 2026, 7)
	v := &VariableExpense{MonthID: id, Date: "2026-07-02", Concept: "Mercado", Category: "Comida", Amount: 100}
	if err := s.SaveVariable(v); err != nil {
		t.Fatal(err)
	}
	m, _ := s.GetMonth(id)
	if m.Summary.GastadoFondo != 100 || len(m.Variable) != 1 {
		t.Fatalf("summary %+v variable %d", m.Summary, len(m.Variable))
	}
	if m.Summary.GastosFijos == 0 || m.Summary.IngresosEsperados == 0 {
		t.Fatalf("summary should be computed from rows: %+v", m.Summary)
	}
	if err := s.DeleteMonth(id); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := s.DB.QueryRow(`SELECT COUNT(*) FROM variable_expenses`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 0 {
		t.Fatalf("variable expenses not cascaded: %d", n)
	}
}

func TestSaveFixed(t *testing.T) {
	s := newStore(t)
	id := newMonth(t, s, 2026, 8)

	invalid := []struct {
		name string
		e    FixedExpense
	}{
		{"no concept", FixedExpense{MonthID: id, DueDate: "2026-08-01", Status: "Pendiente"}},
		{"no date", FixedExpense{MonthID: id, Concept: "x", Status: "Pendiente"}},
		{"bad status", FixedExpense{MonthID: id, Concept: "x", DueDate: "2026-08-01", Status: "Recibido"}},
		{"unknown month", FixedExpense{MonthID: 999, Concept: "x", DueDate: "2026-08-01", Status: "Pendiente"}},
	}
	for _, tc := range invalid {
		t.Run(tc.name, func(t *testing.T) {
			e := tc.e
			if err := s.SaveFixed(&e); !errors.Is(err, ErrInvalid) {
				t.Fatalf("want ErrInvalid, got %v", err)
			}
		})
	}

	e := &FixedExpense{MonthID: id, Category: "Salud", Concept: "Plan", DueDate: "2026-08-20", Amount: 50, Status: "Pendiente"}
	if err := s.SaveFixed(e); err != nil || e.ID == 0 {
		t.Fatalf("insert: id=%d err=%v", e.ID, err)
	}
	e.Amount, e.Status = 75, "Pagado"
	if err := s.SaveFixed(e); err != nil {
		t.Fatal(err)
	}
	m, _ := s.GetMonth(id)
	var got *FixedExpense
	for i := range m.Fixed {
		if m.Fixed[i].ID == e.ID {
			got = &m.Fixed[i]
		}
	}
	if got == nil || got.Amount != 75 || got.Status != "Pagado" {
		t.Fatalf("update not persisted: %+v", got)
	}

	missing := &FixedExpense{ID: 9999, Concept: "x", DueDate: "2026-08-01", Status: "Pendiente"}
	if err := s.SaveFixed(missing); !errors.Is(err, ErrNotFound) {
		t.Fatalf("update missing: %v", err)
	}
	if err := s.DeleteFixed(e.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteFixed(e.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("second delete: %v", err)
	}
}

func TestSaveIncome(t *testing.T) {
	s := newStore(t)
	id := newMonth(t, s, 2026, 8)

	for name, e := range map[string]Income{
		"no source":     {MonthID: id, Status: "Pendiente"},
		"bad status":    {MonthID: id, Source: "x", Status: "Pagado"},
		"unknown month": {MonthID: 999, Source: "x", Status: "Pendiente"},
	} {
		t.Run(name, func(t *testing.T) {
			if err := s.SaveIncome(&e); !errors.Is(err, ErrInvalid) {
				t.Fatalf("want ErrInvalid, got %v", err)
			}
		})
	}

	e := &Income{MonthID: id, Source: "Bono", Amount: 10, Status: "Pendiente"}
	if err := s.SaveIncome(e); err != nil || e.ID == 0 {
		t.Fatalf("insert: %v", err)
	}
	e.Status = "Recibido"
	if err := s.SaveIncome(e); err != nil {
		t.Fatal(err)
	}
	m, _ := s.GetMonth(id)
	if m.Summary.IngresosRecibidos < 10 {
		t.Fatalf("received income not reflected: %+v", m.Summary)
	}
	if err := s.SaveIncome(&Income{ID: 9999, Source: "x", Status: "Pendiente"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("update missing: %v", err)
	}
	if err := s.DeleteIncome(e.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteIncome(e.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("second delete: %v", err)
	}
}

func TestSaveVariable(t *testing.T) {
	s := newStore(t)
	id := newMonth(t, s, 2026, 8)

	for name, e := range map[string]VariableExpense{
		"no concept":    {MonthID: id, Date: "2026-08-01"},
		"no date":       {MonthID: id, Concept: "x"},
		"unknown month": {MonthID: 999, Concept: "x", Date: "2026-08-01"},
	} {
		t.Run(name, func(t *testing.T) {
			if err := s.SaveVariable(&e); !errors.Is(err, ErrInvalid) {
				t.Fatalf("want ErrInvalid, got %v", err)
			}
		})
	}

	e := &VariableExpense{MonthID: id, Date: "2026-08-03", Concept: "Cine", Category: "Ocio", Amount: 60}
	if err := s.SaveVariable(e); err != nil || e.ID == 0 {
		t.Fatalf("insert: %v", err)
	}
	e.Amount = 80
	if err := s.SaveVariable(e); err != nil {
		t.Fatal(err)
	}
	m, _ := s.GetMonth(id)
	if m.Summary.GastadoFondo != 80 {
		t.Fatalf("gastado %d want 80", m.Summary.GastadoFondo)
	}
	if err := s.SaveVariable(&VariableExpense{ID: 9999, Concept: "x", Date: "2026-08-01"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("update missing: %v", err)
	}
	if err := s.DeleteVariable(e.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteVariable(e.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("second delete: %v", err)
	}
}

func TestFixedTemplates(t *testing.T) {
	s := newStore(t)
	before, err := s.ListFixedTemplates()
	if err != nil || len(before) == 0 {
		t.Fatalf("seeded templates: %d %v", len(before), err)
	}

	for name, tpl := range map[string]FixedTemplate{
		"no concept": {DueDay: 5},
		"day zero":   {Concept: "x", DueDay: 0},
		"day 32":     {Concept: "x", DueDay: 32},
	} {
		t.Run(name, func(t *testing.T) {
			if err := s.SaveFixedTemplate(&tpl); !errors.Is(err, ErrInvalid) {
				t.Fatalf("want ErrInvalid, got %v", err)
			}
		})
	}

	a := &FixedTemplate{Category: "Vivienda", Concept: "Seguro", DueDay: 10, DefaultAmount: 99, Active: true}
	b := &FixedTemplate{Concept: "Otro", DueDay: 11, Active: true}
	if err := s.SaveFixedTemplate(a); err != nil {
		t.Fatal(err)
	}
	if err := s.SaveFixedTemplate(b); err != nil {
		t.Fatal(err)
	}
	after, _ := s.ListFixedTemplates()
	if len(after) != len(before)+2 {
		t.Fatalf("count %d want %d", len(after), len(before)+2)
	}
	if after[len(after)-2].ID != a.ID || after[len(after)-1].ID != b.ID {
		t.Fatal("new templates must be appended in insertion order")
	}

	a.DefaultAmount, a.Active = 150, false
	if err := s.SaveFixedTemplate(a); err != nil {
		t.Fatal(err)
	}
	after, _ = s.ListFixedTemplates()
	if got := after[len(after)-2]; got.DefaultAmount != 150 || got.Active {
		t.Fatalf("update not persisted: %+v", got)
	}
	if err := s.SaveFixedTemplate(&FixedTemplate{ID: 9999, Concept: "x", DueDay: 1}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("update missing: %v", err)
	}
	if err := s.DeleteFixedTemplate(a.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteFixedTemplate(a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("second delete: %v", err)
	}
}

func TestIncomeTemplates(t *testing.T) {
	s := newStore(t)
	before, err := s.ListIncomeTemplates()
	if err != nil || len(before) == 0 {
		t.Fatalf("seeded templates: %d %v", len(before), err)
	}
	if err := s.SaveIncomeTemplate(&IncomeTemplate{}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("empty source: %v", err)
	}

	a := &IncomeTemplate{Source: "Bono", DefaultAmount: 5, Active: true}
	if err := s.SaveIncomeTemplate(a); err != nil || a.ID == 0 {
		t.Fatalf("insert: %v", err)
	}
	a.DefaultAmount = 8
	if err := s.SaveIncomeTemplate(a); err != nil {
		t.Fatal(err)
	}
	after, _ := s.ListIncomeTemplates()
	if len(after) != len(before)+1 || after[len(after)-1].DefaultAmount != 8 {
		t.Fatalf("after %+v", after)
	}
	if err := s.SaveIncomeTemplate(&IncomeTemplate{ID: 9999, Source: "x"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("update missing: %v", err)
	}
	if err := s.DeleteIncomeTemplate(a.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteIncomeTemplate(a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("second delete: %v", err)
	}
}

func TestStoreReturnsErrorsWhenDatabaseIsClosed(t *testing.T) {
	s := newStore(t)
	id := newMonth(t, s, 2026, 10)
	s.DB.Close()

	calls := map[string]func() error{
		"ListMonths":          func() error { _, err := s.ListMonths(); return err },
		"GetMonth":            func() error { _, err := s.GetMonth(id); return err },
		"CreateMonth":         func() error { _, err := s.CreateMonth(2026, 11, false, FundSettings{}); return err },
		"ListFixedTemplates":  func() error { _, err := s.ListFixedTemplates(); return err },
		"ListIncomeTemplates": func() error { _, err := s.ListIncomeTemplates(); return err },
		"SaveFixedTemplate":   func() error { return s.SaveFixedTemplate(&FixedTemplate{Concept: "x", DueDay: 1}) },
		"SaveIncomeTemplate":  func() error { return s.SaveIncomeTemplate(&IncomeTemplate{Source: "x"}) },
		"DeleteMonth":         func() error { return s.DeleteMonth(id) },
		"GetSavingsSettings":  func() error { _, err := s.GetSavingsSettings(context.Background()); return err },
		"SaveSavingsSettings": func() error { return s.SaveSavingsSettings(context.Background(), SavingsSettings{}) },
	}
	for name, call := range calls {
		t.Run(name, func(t *testing.T) {
			err := call()
			if err == nil {
				t.Fatal("expected an error")
			}
			if errors.Is(err, ErrNotFound) {
				t.Fatalf("a closed database must not look like not-found: %v", err)
			}
		})
	}
}

func TestCreateMonthStoresFixedContributions(t *testing.T) {
	s := newStore(t)
	id, err := s.CreateMonth(2026, 1, false, FundSettings{Aporte1: 1_650_000, Aporte2: 1_500_000})
	if err != nil {
		t.Fatal(err)
	}
	m, _ := s.GetMonth(id)
	if len(m.Contributions) != 2 || m.Contributions[0].Amount != 1_650_000 || m.Contributions[1].Amount != 1_500_000 {
		t.Fatalf("contributions %+v", m.Contributions)
	}
	if m.Summary.PresupuestoFondo != 3_150_000 {
		t.Errorf("presupuesto %d want 3150000", m.Summary.PresupuestoFondo)
	}
}

func TestCreateMonthContributionsComeFromInputNotPreviousMonth(t *testing.T) {
	s := newStore(t)
	if _, err := s.CreateMonth(2026, 1, true, FundSettings{Aporte1: 100, Aporte2: 200}); err != nil {
		t.Fatal(err)
	}
	id, err := s.CreateMonth(2026, 2, true, FundSettings{Aporte1: 300, Aporte2: 400})
	if err != nil {
		t.Fatal(err)
	}
	m, _ := s.GetMonth(id)
	if m.Contributions[0].Amount != 300 || m.Contributions[1].Amount != 400 {
		t.Fatalf("contributions %+v, want the values given at creation", m.Contributions)
	}
}

func TestCreateMonthRejectsNegativeContributions(t *testing.T) {
	for name, c := range map[string]FundSettings{"first": {Aporte1: -1}, "second": {Aporte2: -5}} {
		t.Run(name, func(t *testing.T) {
			s := newStore(t)
			if _, err := s.CreateMonth(2026, 1, false, c); !errors.Is(err, ErrInvalid) {
				t.Fatalf("got %v, want ErrInvalid", err)
			}
			if ms, _ := s.ListMonths(); len(ms) != 0 {
				t.Fatal("rejected month must not be created")
			}
		})
	}
}

func TestFundSettingsDefaultToQuincenalZero(t *testing.T) {
	s := newStore(t)
	got, err := s.GetFundSettings(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if got != (FundSettings{Frequency: Quincenal}) {
		t.Fatalf("defaults %+v", got)
	}
}

func TestSaveFundSettingsRoundTrip(t *testing.T) {
	s := newStore(t)
	want := FundSettings{Frequency: Mensual, Aporte1: 3_000_000}
	if err := s.SaveFundSettings(context.Background(), want); err != nil {
		t.Fatal(err)
	}
	got, _ := s.GetFundSettings(context.Background())
	if got != want {
		t.Fatalf("got %+v want %+v", got, want)
	}
}

func TestSaveFundSettingsValidates(t *testing.T) {
	for name, in := range map[string]FundSettings{
		"unknown frequency": {Frequency: "Semanal"},
		"negative first":    {Frequency: Quincenal, Aporte1: -1},
		"negative second":   {Frequency: Quincenal, Aporte2: -1},
	} {
		t.Run(name, func(t *testing.T) {
			if err := newStore(t).SaveFundSettings(context.Background(), in); !errors.Is(err, ErrInvalid) {
				t.Fatalf("got %v, want ErrInvalid", err)
			}
		})
	}
}

func TestCreateMonthMensualHasOneContributionAsTheWholeBudget(t *testing.T) {
	s := newStore(t)
	id, err := s.CreateMonth(2026, 1, false, FundSettings{Frequency: Mensual, Aporte1: 3_000_000, Aporte2: 999})
	if err != nil {
		t.Fatal(err)
	}
	m, _ := s.GetMonth(id)
	if len(m.Contributions) != 1 || m.Contributions[0].Amount != 3_000_000 {
		t.Fatalf("contributions %+v", m.Contributions)
	}
	if m.Summary.PresupuestoFondo != 3_000_000 {
		t.Errorf("presupuesto %d want 3000000 (second amount must be ignored)", m.Summary.PresupuestoFondo)
	}
}

func TestCreateMonthRejectsUnknownFrequency(t *testing.T) {
	if _, err := newStore(t).CreateMonth(2026, 1, false, FundSettings{Frequency: "Semanal"}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("got %v, want ErrInvalid", err)
	}
}

func TestSavingsSettings(t *testing.T) {
	s := newStore(t)
	ctx := context.Background()
	got, err := s.GetSavingsSettings(ctx)
	if err != nil || got != (SavingsSettings{}) {
		t.Fatalf("defaults: %+v %v", got, err)
	}
	if err := s.SaveSavingsSettings(ctx, SavingsSettings{DefaultBase: 500_000, Goal: 5_000_000}); err != nil {
		t.Fatal(err)
	}
	got, _ = s.GetSavingsSettings(ctx)
	if got != (SavingsSettings{DefaultBase: 500_000, Goal: 5_000_000}) {
		t.Fatalf("saved %+v", got)
	}
	for _, bad := range []SavingsSettings{{DefaultBase: -1}, {Goal: -1}} {
		if err := s.SaveSavingsSettings(ctx, bad); !errors.Is(err, ErrInvalid) {
			t.Errorf("%+v: err = %v, want ErrInvalid", bad, err)
		}
	}
}

func TestCreateMonthSavingsBase(t *testing.T) {
	s := newStore(t)
	if err := s.SaveSavingsSettings(context.Background(), SavingsSettings{DefaultBase: 700_000, Goal: 9_000_000}); err != nil {
		t.Fatal(err)
	}
	custom := 123_000
	negative := -1
	tests := []struct {
		name  string
		month int
		base  *int
		want  int
		err   error
	}{
		{"defaults to the plantilla", 1, nil, 700_000, nil},
		{"can be overridden at creation", 2, &custom, 123_000, nil},
		{"zero is a valid override", 3, new(int), 0, nil},
		{"negative is rejected", 4, &negative, 0, ErrInvalid},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			id, err := s.CreateMonthWithSavings(context.Background(), 2026, tt.month, false, FundSettings{}, tt.base)
			if !errors.Is(err, tt.err) {
				t.Fatalf("err = %v, want %v", err, tt.err)
			}
			if err != nil {
				return
			}
			d, err := s.GetMonth(id)
			if err != nil {
				t.Fatal(err)
			}
			if d.Month.SavingsBase != tt.want || d.SavingsGoal != 9_000_000 {
				t.Fatalf("base %d goal %d, want base %d goal 9000000", d.Month.SavingsBase, d.SavingsGoal, tt.want)
			}
		})
	}
}

func TestSavingsBaseIsListedWithMonths(t *testing.T) {
	s := newStore(t)
	base := 42
	if _, err := s.CreateMonthWithSavings(context.Background(), 2026, 1, false, FundSettings{}, &base); err != nil {
		t.Fatal(err)
	}
	months, err := s.ListMonths()
	if err != nil || len(months) != 1 || months[0].SavingsBase != 42 {
		t.Fatalf("months %+v err %v", months, err)
	}
}
