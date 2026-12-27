package store

import (
	"context"
	"errors"
	"testing"
	"time"
)

var debtToday = time.Date(2026, 1, 20, 12, 0, 0, 0, time.UTC)

// sampleDebt is an interest-free debt: 1000 left, cuotas of 100 from number 3 of 12, due on the 31st.
func sampleDebt() DebtInput {
	return DebtInput{Name: "Carro", OriginalAmount: 1200, Balance: 1000, RateType: "MV", Payment: 100, NextNumber: 3, TotalCuotas: 12, DueDay: 31}
}

func addDebt(t *testing.T, s *Scope, in DebtInput) int64 {
	t.Helper()
	id, err := s.CreateDebt(context.Background(), in, debtToday)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func getDebt(t *testing.T, s *Scope, id int64) *DebtDetail {
	t.Helper()
	d, err := s.GetDebt(context.Background(), id)
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func TestDebtValidation(t *testing.T) {
	s := newStore(t)
	tests := map[string]func(*DebtInput){
		"no name":               func(d *DebtInput) { d.Name = "  " },
		"no original":           func(d *DebtInput) { d.OriginalAmount = 0 },
		"negative saldo":        func(d *DebtInput) { d.Balance = -1 },
		"negative rate":         func(d *DebtInput) { d.Rate = -1 },
		"unknown rate type":     func(d *DebtInput) { d.RateType = "x" },
		"no cuota":              func(d *DebtInput) { d.Payment = 0 },
		"insurance over cuota":  func(d *DebtInput) { d.Insurance = 100 },
		"no cuotas":             func(d *DebtInput) { d.TotalCuotas = 0 },
		"current past total":    func(d *DebtInput) { d.NextNumber = 13 },
		"bad due day":           func(d *DebtInput) { d.DueDay = 32 },
		"cuota under interests": func(d *DebtInput) { d.Rate = 20 },
	}
	for name, change := range tests {
		t.Run(name, func(t *testing.T) {
			in := sampleDebt()
			change(&in)
			if _, err := s.CreateDebt(context.Background(), in, debtToday); !errors.Is(err, ErrInvalid) {
				t.Fatalf("want ErrInvalid, got %v", err)
			}
		})
	}
}

func TestDueDates(t *testing.T) {
	s := newStore(t)
	d := getDebt(t, s, addDebt(t, s, sampleDebt()))
	if d.Schedule[0].Date != "2026-01-31" || d.Schedule[1].Date != "2026-02-28" || d.Debt.EndDate != "2026-10-31" {
		t.Fatalf("dates: %+v", d.Schedule)
	}
	past := sampleDebt()
	past.DueDay = 5
	if got := getDebt(t, s, addDebt(t, s, past)).Debt.NextDate; got != "2026-01-05" {
		t.Fatalf("a day already gone still falls in the current month: %s", got)
	}
	past.NextMonth = "2026-02"
	if got := getDebt(t, s, addDebt(t, s, past)).Debt.NextDate; got != "2026-02-05" {
		t.Fatalf("starting next month: %s", got)
	}
	past.NextMonth = "2026-03"
	if _, err := s.CreateDebt(context.Background(), past, debtToday); !errors.Is(err, ErrInvalid) {
		t.Fatalf("two months ahead: %v", err)
	}
}

func TestListDebtsTotalsOnlyUnpaid(t *testing.T) {
	s := newStore(t)
	addDebt(t, s, sampleDebt())
	paid := sampleDebt()
	paid.Balance = 0
	addDebt(t, s, paid)
	list, err := s.ListDebts(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(list.Debts) != 2 || list.TotalBalance != 1000 || list.TotalOriginal != 1200 || list.TotalMonthly != 100 || !list.Debts[1].Paid {
		t.Fatalf("%+v", list)
	}
}

func TestPayInstallmentAndUndo(t *testing.T) {
	s := newStore(t)
	ctx := context.Background()
	id := addDebt(t, s, sampleDebt())
	if err := s.PayInstallment(ctx, id, 3, debtToday); err != nil {
		t.Fatal(err)
	}
	d := getDebt(t, s, id)
	if d.Debt.Balance != 900 || d.Debt.NextNumber != 4 || d.Debt.NextDate != "2026-02-28" || !d.CanUndo || len(d.History) != 1 || d.History[0].Number != 3 {
		t.Fatalf("%+v", d)
	}
	if err := s.PayInstallment(ctx, id, 3, debtToday); !errors.Is(err, ErrConflict) {
		t.Fatalf("paying the same cuota twice: %v", err)
	}
	if err := s.UndoDebtEntry(ctx, id); err != nil {
		t.Fatal(err)
	}
	d = getDebt(t, s, id)
	if d.Debt.Balance != 1000 || d.Debt.NextNumber != 3 || d.Debt.NextDate != "2026-01-31" || d.CanUndo || len(d.History) != 0 {
		t.Fatalf("after undo: %+v", d)
	}
	if err := s.UndoDebtEntry(ctx, id); !errors.Is(err, ErrConflict) {
		t.Fatalf("nothing to undo: %v", err)
	}
}

func TestPayingTheLastCuota(t *testing.T) {
	s := newStore(t)
	ctx := context.Background()
	in := sampleDebt()
	in.Balance, in.NextNumber = 100, 12
	id := addDebt(t, s, in)
	if err := s.PayInstallment(ctx, id, 12, debtToday); err != nil {
		t.Fatal(err)
	}
	if d := getDebt(t, s, id); !d.Debt.Paid || len(d.Schedule) != 0 {
		t.Fatalf("%+v", d)
	}
	if err := s.PayInstallment(ctx, id, 13, debtToday); !errors.Is(err, ErrConflict) {
		t.Fatalf("paid debt: %v", err)
	}
	if err := s.PayExtra(ctx, id, 1, "2026-01-20", ReducePlazo); !errors.Is(err, ErrConflict) {
		t.Fatalf("abono on paid debt: %v", err)
	}
	// A paid debt can still be renamed.
	edited := getDebt(t, s, id).Debt.DebtInput
	edited.Name = "Carro viejo"
	if err := s.UpdateDebt(ctx, id, edited); err != nil {
		t.Fatal(err)
	}
}

func TestPayExtra(t *testing.T) {
	ctx := context.Background()
	tests := []struct {
		name, strategy                  string
		amount, balance, payment, total int
	}{
		{"reduces the plazo", ReducePlazo, 300, 700, 100, 9},
		{"reduces the cuota", ReduceCuota, 500, 500, 50, 12},
		{"pays it all", ReducePlazo, 1000, 0, 100, 12},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			s := newStore(t)
			id := addDebt(t, s, sampleDebt())
			if err := s.PayExtra(ctx, id, tc.amount, "2026-01-20", tc.strategy); err != nil {
				t.Fatal(err)
			}
			d := getDebt(t, s, id).Debt
			if d.Balance != tc.balance || d.Payment != tc.payment || d.TotalCuotas != tc.total || d.Mismatch {
				t.Fatalf("%+v", d)
			}
			if err := s.UndoDebtEntry(ctx, id); err != nil {
				t.Fatal(err)
			}
			if d := getDebt(t, s, id).Debt; d.Balance != 1000 || d.Payment != 100 || d.TotalCuotas != 12 {
				t.Fatalf("after undo: %+v", d)
			}
		})
	}
	s := newStore(t)
	id := addDebt(t, s, sampleDebt())
	for name, err := range map[string]error{
		"zero":         s.PayExtra(ctx, id, 0, "2026-01-20", ReducePlazo),
		"over saldo":   s.PayExtra(ctx, id, 1001, "2026-01-20", ReducePlazo),
		"bad date":     s.PayExtra(ctx, id, 1, "ayer", ReducePlazo),
		"bad strategy": s.PayExtra(ctx, id, 1, "2026-01-20", "x"),
	} {
		if !errors.Is(err, ErrInvalid) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestEditingTheTermsLocksTheHistory(t *testing.T) {
	s := newStore(t)
	ctx := context.Background()
	id := addDebt(t, s, sampleDebt())
	if err := s.PayInstallment(ctx, id, 3, debtToday); err != nil {
		t.Fatal(err)
	}
	in := getDebt(t, s, id).Debt.DebtInput
	in.Name = "Moto"
	if err := s.UpdateDebt(ctx, id, in); err != nil {
		t.Fatal(err)
	}
	if !getDebt(t, s, id).CanUndo {
		t.Fatal("renaming keeps the history undoable")
	}
	in.Balance = 850
	if err := s.UpdateDebt(ctx, id, in); err != nil {
		t.Fatal(err)
	}
	if d := getDebt(t, s, id); d.CanUndo || len(d.History) != 1 || d.Debt.Balance != 850 {
		t.Fatalf("%+v", d)
	}
	if err := s.UndoDebtEntry(ctx, id); !errors.Is(err, ErrConflict) {
		t.Fatalf("locked entry: %v", err)
	}
}
