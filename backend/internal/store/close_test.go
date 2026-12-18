package store

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
)

// settledMonth creates a month whose only rows are one Recibido income, one Pagado fixed expense
// and one of the Gastos del día a día, so its Saldo is income - fixed - spent.
func settledMonth(t *testing.T, s *Scope, year, month, income, fixed, spent int) int64 {
	t.Helper()
	id := newMonth(t, s, year, month)
	d, err := s.GetMonth(id)
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range d.Fixed {
		if err := s.DeleteFixed(f.ID); err != nil {
			t.Fatal(err)
		}
	}
	for _, in := range d.Incomes {
		if err := s.DeleteIncome(in.ID); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.SaveIncome(&Income{MonthID: id, Source: "Salario", Amount: income, Status: "Recibido"}); err != nil {
		t.Fatal(err)
	}
	if err := s.SaveFixed(&FixedExpense{MonthID: id, Concept: "Arriendo", DueDate: "2026-01-05", Amount: fixed, Status: "Pagado"}); err != nil {
		t.Fatal(err)
	}
	if spent > 0 {
		if err := s.SaveVariable(&VariableExpense{MonthID: id, Date: "2026-01-06", Concept: "Mercado", Amount: spent}); err != nil {
			t.Fatal(err)
		}
	}
	return id
}

func mustGet(t *testing.T, s *Scope, id int64) *MonthDetail {
	t.Helper()
	d, err := s.GetMonth(id)
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func carryRows(d *MonthDetail) []Income {
	var out []Income
	for _, in := range d.Incomes {
		if in.Carry {
			out = append(out, in)
		}
	}
	return out
}

var ctx = context.Background()

func TestCloseMonthBlockedByPendingFixedExpenses(t *testing.T) {
	s := newStore(t)
	id := settledMonth(t, s, 2026, 1, 1000, 300, 0)
	if err := s.SaveFixed(&FixedExpense{MonthID: id, Concept: "Internet", DueDate: "2026-01-10", Amount: 50, Status: "Pendiente"}); err != nil {
		t.Fatal(err)
	}
	err := s.CloseMonth(ctx, id, DestSiguiente)
	if !errors.Is(err, ErrInvalid) || !strings.Contains(err.Error(), "Internet") {
		t.Fatalf("err = %v, want ErrInvalid naming the pending expense", err)
	}
	if d := mustGet(t, s, id); d.Month.ClosedAt != "" || d.Report != nil {
		t.Fatal("a blocked close must leave the month open")
	}
}

func TestCloseMonthIgnoresNAFixedExpenses(t *testing.T) {
	s := newStore(t)
	id := settledMonth(t, s, 2026, 1, 1000, 300, 0)
	if err := s.SaveFixed(&FixedExpense{MonthID: id, Concept: "No aplica", DueDate: "2026-01-10", Amount: 50, Status: "N/A"}); err != nil {
		t.Fatal(err)
	}
	if err := s.CloseMonth(ctx, id, DestSiguiente); err != nil {
		t.Fatal(err)
	}
}

func TestCloseMonthToAhorroRecordsTheReport(t *testing.T) {
	s := newStore(t)
	if err := s.SaveSavingsSettings(ctx, SavingsSettings{DefaultBase: 200, Goal: 5000}); err != nil {
		t.Fatal(err)
	}
	id := settledMonth(t, s, 2026, 1, 1000, 300, 100) // 600 left, 200 of it the fixed Ahorro, saldo 400
	if err := s.SaveIncome(&Income{MonthID: id, Source: "Extra", Amount: 0, Status: "Pendiente"}); err != nil {
		t.Fatal(err)
	}
	if err := s.CloseMonth(ctx, id, DestAhorro); err != nil {
		t.Fatal(err)
	}
	d := mustGet(t, s, id)
	r := d.Report
	if d.Month.ClosedAt == "" || r == nil {
		t.Fatalf("month not closed: %+v", d.Month)
	}
	if r.Destination != DestAhorro || r.Summary.SaldoMes != 400 || r.AhorroBase != 200 || r.AhorroCierre != 600 || r.AhorroMeta != 5000 {
		t.Fatalf("report %+v", r)
	}
	if len(r.PendingIncomes) != 1 || r.PendingIncomes[0] != "Extra" {
		t.Fatalf("pending incomes %v", r.PendingIncomes)
	}
	if d.Summary.SaldoMes != 400 {
		t.Fatalf("the Saldo must not change when sent to Ahorro: %d", d.Summary.SaldoMes)
	}
	if len(carryRows(d)) != 0 {
		t.Fatal("Ahorro must not create a carried income")
	}
}

func TestCloseMonthToSiguienteKeepsAhorroBase(t *testing.T) {
	s := newStore(t)
	base := 300
	id, err := s.CreateMonthWithSavings(ctx, 2026, 1, false, FundSettings{}, &base)
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range mustGet(t, s, id).Fixed {
		f.Status = "Pagado"
		if err := s.SaveFixed(&f); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.CloseMonth(ctx, id, DestSiguiente); err != nil {
		t.Fatal(err)
	}
	if r := mustGet(t, s, id).Report; r.AhorroBase != 300 || r.AhorroCierre != 300 {
		t.Fatalf("report %+v", r)
	}
}

func TestCloseMonthValidation(t *testing.T) {
	s := newStore(t)
	positive := settledMonth(t, s, 2026, 1, 1000, 300, 0)
	zero := settledMonth(t, s, 2026, 3, 300, 300, 0)
	negative := settledMonth(t, s, 2026, 5, 100, 300, 0)
	tests := []struct {
		name string
		id   int64
		dest string
		want error
	}{
		{"unknown destination", positive, "Banco", ErrInvalid},
		{"empty destination", positive, "", ErrInvalid},
		{"missing month", 999, DestAhorro, ErrNotFound},
		{"Ahorro needs a positive saldo (zero)", zero, DestAhorro, ErrInvalid},
		{"Ahorro needs a positive saldo (negative)", negative, DestAhorro, ErrInvalid},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := s.CloseMonth(ctx, tt.id, tt.dest); !errors.Is(err, tt.want) {
				t.Fatalf("err = %v, want %v", err, tt.want)
			}
		})
	}
	if mustGet(t, s, zero).Month.ClosedAt != "" {
		t.Fatal("a rejected close must leave the month open")
	}
}

func TestCloseMonthTwiceIsAConflict(t *testing.T) {
	s := newStore(t)
	id := settledMonth(t, s, 2026, 1, 1000, 300, 0)
	if err := s.CloseMonth(ctx, id, DestAhorro); err != nil {
		t.Fatal(err)
	}
	if err := s.CloseMonth(ctx, id, DestAhorro); !errors.Is(err, ErrConflict) {
		t.Fatalf("err = %v, want ErrConflict", err)
	}
}

func TestClosedMonthIsReadOnly(t *testing.T) {
	s := newStore(t)
	id := settledMonth(t, s, 2026, 1, 1000, 300, 100)
	d := mustGet(t, s, id)
	fixed, income, variable := d.Fixed[0], d.Incomes[0], d.Variable[0]
	if err := s.CloseMonth(ctx, id, DestAhorro); err != nil {
		t.Fatal(err)
	}
	calls := map[string]func() error{
		"add fixed": func() error {
			return s.SaveFixed(&FixedExpense{MonthID: id, Concept: "x", DueDate: "2026-01-01", Status: "Pendiente"})
		},
		"edit fixed":      func() error { f := fixed; f.Amount++; return s.SaveFixed(&f) },
		"delete fixed":    func() error { return s.DeleteFixed(fixed.ID) },
		"add income":      func() error { return s.SaveIncome(&Income{MonthID: id, Source: "x", Status: "Pendiente"}) },
		"edit income":     func() error { i := income; i.Amount++; return s.SaveIncome(&i) },
		"delete income":   func() error { return s.DeleteIncome(income.ID) },
		"add variable":    func() error { return s.SaveVariable(&VariableExpense{MonthID: id, Date: "2026-01-02", Concept: "x"}) },
		"edit variable":   func() error { v := variable; v.Amount++; return s.SaveVariable(&v) },
		"delete variable": func() error { return s.DeleteVariable(variable.ID) },
		"delete month":    func() error { return s.DeleteMonth(id) },
	}
	for name, call := range calls {
		t.Run(name, func(t *testing.T) {
			if err := call(); !errors.Is(err, ErrConflict) {
				t.Fatalf("err = %v, want ErrConflict", err)
			}
		})
	}
	after := mustGet(t, s, id)
	if len(after.Fixed) != 1 || len(after.Incomes) != 1 || len(after.Variable) != 1 || after.Summary.SaldoMes != 600 {
		t.Fatalf("closed month changed: %+v", after.Summary)
	}
}

func TestOtherMonthsStayEditableWhenOneIsClosed(t *testing.T) {
	s := newStore(t)
	closed := settledMonth(t, s, 2026, 1, 1000, 300, 0)
	other := settledMonth(t, s, 2026, 2, 1000, 300, 0)
	if err := s.CloseMonth(ctx, closed, DestAhorro); err != nil {
		t.Fatal(err)
	}
	if err := s.SaveVariable(&VariableExpense{MonthID: other, Date: "2026-02-02", Concept: "x", Amount: 1}); err != nil {
		t.Fatal(err)
	}
}

// A month that does not exist is reported like one owned by someone else: ErrNotFound (HTTP 404). It used to
// be ErrInvalid, but with several users the two cases must be indistinguishable.
func TestWritingToAMissingMonthOrRowIsNotFound(t *testing.T) {
	s := newStore(t)
	if err := s.SaveVariable(&VariableExpense{MonthID: 999, Date: "2026-01-01", Concept: "x"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("insert into missing month: %v", err)
	}
	if err := s.SaveFixed(&FixedExpense{MonthID: 999, Concept: "x", DueDate: "2026-01-01", Status: "Pendiente"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("insert fixed into missing month: %v", err)
	}
	if err := s.SaveIncome(&Income{MonthID: 999, Source: "x", Status: "Pendiente"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("insert income into missing month: %v", err)
	}
	if err := s.DeleteVariable(999); !errors.Is(err, ErrNotFound) {
		t.Fatalf("delete missing row: %v", err)
	}
}

func TestCloseToSiguienteCarriesTheSaldoIntoAnExistingNextMonth(t *testing.T) {
	s := newStore(t)
	jan := settledMonth(t, s, 2026, 1, 1000, 300, 100) // 600
	feb := settledMonth(t, s, 2026, 2, 500, 100, 0)    // 400 before the carry
	if err := s.CloseMonth(ctx, jan, DestSiguiente); err != nil {
		t.Fatal(err)
	}
	d := mustGet(t, s, feb)
	rows := carryRows(d)
	if len(rows) != 1 || rows[0].Source != CarrySource || rows[0].Amount != 600 || rows[0].Status != "Recibido" {
		t.Fatalf("carry rows %+v", rows)
	}
	if d.Summary.SaldoMes != 1000 || d.Summary.IngresosEsperados != 1100 {
		t.Fatalf("next month summary %+v", d.Summary)
	}
	if r := mustGet(t, s, jan).Report; r.AhorroCierre != r.AhorroBase || r.Destination != DestSiguiente {
		t.Fatalf("report %+v", r)
	}
}

func TestCloseToSiguienteCarriesIntoAMonthCreatedLater(t *testing.T) {
	tests := []struct {
		name                      string
		year, month, nextY, nextM int
	}{
		{"within the year", 2026, 3, 2026, 4},
		{"december into january", 2026, 12, 2027, 1},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := newStore(t)
			id := settledMonth(t, s, tt.year, tt.month, 1000, 300, 0)
			if err := s.CloseMonth(ctx, id, DestSiguiente); err != nil {
				t.Fatal(err)
			}
			next, err := s.CreateMonth(tt.nextY, tt.nextM, true, FundSettings{})
			if err != nil {
				t.Fatal(err)
			}
			rows := carryRows(mustGet(t, s, next))
			if len(rows) != 1 || rows[0].Amount != 700 || rows[0].Status != "Recibido" {
				t.Fatalf("carry rows %+v", rows)
			}
		})
	}
}

func TestCarryOnlyGoesToTheMonthRightAfter(t *testing.T) {
	s := newStore(t)
	id := settledMonth(t, s, 2026, 1, 1000, 300, 0)
	if err := s.CloseMonth(ctx, id, DestSiguiente); err != nil {
		t.Fatal(err)
	}
	later := newMonth(t, s, 2026, 3)
	if len(carryRows(mustGet(t, s, later))) != 0 {
		t.Fatal("a month that does not follow the closed one must not receive the carry")
	}
}

func TestAhorroCloseDoesNotCarryIntoTheNextMonth(t *testing.T) {
	s := newStore(t)
	id := settledMonth(t, s, 2026, 1, 1000, 300, 0)
	if err := s.CloseMonth(ctx, id, DestAhorro); err != nil {
		t.Fatal(err)
	}
	if len(carryRows(mustGet(t, s, newMonth(t, s, 2026, 2)))) != 0 {
		t.Fatal("Ahorro must not create a carried income")
	}
}

func TestCloseToSiguienteWithNegativeSaldoCarriesANegativeIncome(t *testing.T) {
	s := newStore(t)
	jan := settledMonth(t, s, 2026, 1, 100, 300, 0) // -200
	if err := s.CloseMonth(ctx, jan, DestSiguiente); err != nil {
		t.Fatal(err)
	}
	rows := carryRows(mustGet(t, s, newMonth(t, s, 2026, 2)))
	if len(rows) != 1 || rows[0].Amount != -200 {
		t.Fatalf("carry rows %+v", rows)
	}
}

func TestCloseToSiguienteWithZeroSaldoCreatesNoIncome(t *testing.T) {
	s := newStore(t)
	jan := settledMonth(t, s, 2026, 1, 300, 300, 0)
	feb := newMonth(t, s, 2026, 2)
	if err := s.CloseMonth(ctx, jan, DestSiguiente); err != nil {
		t.Fatal(err)
	}
	if len(carryRows(mustGet(t, s, feb))) != 0 {
		t.Fatal("a zero Saldo has nothing to carry")
	}
	if err := s.ReopenMonth(ctx, jan); err != nil {
		t.Fatal(err)
	}
}

func TestCloseToSiguienteFailsWhenTheNextMonthIsClosed(t *testing.T) {
	s := newStore(t)
	jan := settledMonth(t, s, 2026, 1, 1000, 300, 0)
	feb := settledMonth(t, s, 2026, 2, 1000, 300, 0)
	if err := s.CloseMonth(ctx, feb, DestAhorro); err != nil {
		t.Fatal(err)
	}
	if err := s.CloseMonth(ctx, jan, DestSiguiente); !errors.Is(err, ErrConflict) {
		t.Fatalf("err = %v, want ErrConflict", err)
	}
	if mustGet(t, s, jan).Month.ClosedAt != "" {
		t.Fatal("the failed close must leave the month open")
	}
	if err := s.CloseMonth(ctx, jan, DestAhorro); err != nil {
		t.Fatalf("sending to Ahorro does not touch the next month: %v", err)
	}
}

func TestNextMonthCopyPreviousDoesNotDuplicateTheCarry(t *testing.T) {
	s := newStore(t)
	jan := settledMonth(t, s, 2026, 1, 1000, 300, 0)
	feb := newMonth(t, s, 2026, 2)
	if err := s.CloseMonth(ctx, jan, DestSiguiente); err != nil {
		t.Fatal(err)
	}
	// Feb carries 700; March copies Feb's amounts but must not copy the carry row.
	mar, err := s.CreateMonth(2026, 3, true, FundSettings{})
	if err != nil {
		t.Fatal(err)
	}
	if len(carryRows(mustGet(t, s, feb))) != 1 || len(carryRows(mustGet(t, s, mar))) != 0 {
		t.Fatal("the carry belongs only to the month right after the closed one")
	}
}

func TestReopenMonth(t *testing.T) {
	t.Run("restores a month closed to Ahorro", func(t *testing.T) {
		s := newStore(t)
		id := settledMonth(t, s, 2026, 1, 1000, 300, 0)
		if err := s.CloseMonth(ctx, id, DestAhorro); err != nil {
			t.Fatal(err)
		}
		if err := s.ReopenMonth(ctx, id); err != nil {
			t.Fatal(err)
		}
		d := mustGet(t, s, id)
		if d.Month.ClosedAt != "" || d.Report != nil {
			t.Fatalf("still closed: %+v", d.Month)
		}
		if err := s.SaveVariable(&VariableExpense{MonthID: id, Date: "2026-01-09", Concept: "x", Amount: 1}); err != nil {
			t.Fatalf("a reopened month is editable: %v", err)
		}
	})

	t.Run("removes the carried income when the next month exists", func(t *testing.T) {
		s := newStore(t)
		jan := settledMonth(t, s, 2026, 1, 1000, 300, 0)
		feb := newMonth(t, s, 2026, 2)
		if err := s.CloseMonth(ctx, jan, DestSiguiente); err != nil {
			t.Fatal(err)
		}
		if err := s.ReopenMonth(ctx, jan); err != nil {
			t.Fatal(err)
		}
		if len(carryRows(mustGet(t, s, feb))) != 0 {
			t.Fatal("the carried income must be removed")
		}
		if err := s.CloseMonth(ctx, jan, DestSiguiente); err != nil {
			t.Fatalf("it can be closed again: %v", err)
		}
		if len(carryRows(mustGet(t, s, feb))) != 1 {
			t.Fatal("closing again must carry again, exactly once")
		}
	})

	t.Run("a month created after the reopen does not get the carry", func(t *testing.T) {
		s := newStore(t)
		jan := settledMonth(t, s, 2026, 1, 1000, 300, 0)
		if err := s.CloseMonth(ctx, jan, DestSiguiente); err != nil {
			t.Fatal(err)
		}
		if err := s.ReopenMonth(ctx, jan); err != nil {
			t.Fatal(err)
		}
		if len(carryRows(mustGet(t, s, newMonth(t, s, 2026, 2)))) != 0 {
			t.Fatal("a reopened month must not carry")
		}
	})

	t.Run("is a conflict for a month that is not closed", func(t *testing.T) {
		s := newStore(t)
		if err := s.ReopenMonth(ctx, newMonth(t, s, 2026, 1)); !errors.Is(err, ErrConflict) {
			t.Fatalf("err = %v, want ErrConflict", err)
		}
	})

	t.Run("missing month", func(t *testing.T) {
		if err := newStore(t).ReopenMonth(ctx, 999); !errors.Is(err, ErrNotFound) {
			t.Fatalf("err = %v, want ErrNotFound", err)
		}
	})

	blocked := map[string]func(t *testing.T, s *Scope, feb int64){
		"the carried income amount was edited": func(t *testing.T, s *Scope, feb int64) {
			c := carryRows(mustGet(t, s, feb))[0]
			c.Amount++
			if err := s.SaveIncome(&c); err != nil {
				t.Fatal(err)
			}
		},
		"the carried income status was changed": func(t *testing.T, s *Scope, feb int64) {
			c := carryRows(mustGet(t, s, feb))[0]
			c.Status = "N/A"
			if err := s.SaveIncome(&c); err != nil {
				t.Fatal(err)
			}
		},
		"the next month is closed": func(t *testing.T, s *Scope, feb int64) {
			if err := s.CloseMonth(ctx, feb, DestAhorro); err != nil {
				t.Fatal(err)
			}
		},
	}
	for name, touch := range blocked {
		t.Run("is blocked when "+name, func(t *testing.T) {
			s := newStore(t)
			jan := settledMonth(t, s, 2026, 1, 1000, 300, 0)
			feb := settledMonth(t, s, 2026, 2, 5000, 100, 0)
			if err := s.CloseMonth(ctx, jan, DestSiguiente); err != nil {
				t.Fatal(err)
			}
			touch(t, s, feb)
			if err := s.ReopenMonth(ctx, jan); !errors.Is(err, ErrConflict) {
				t.Fatalf("err = %v, want ErrConflict", err)
			}
			if mustGet(t, s, jan).Month.ClosedAt == "" {
				t.Fatal("a blocked reopen must leave the month closed")
			}
		})
	}

	t.Run("goes ahead when the carried income was deleted", func(t *testing.T) {
		s := newStore(t)
		jan := settledMonth(t, s, 2026, 1, 1000, 300, 0)
		feb := newMonth(t, s, 2026, 2)
		if err := s.CloseMonth(ctx, jan, DestSiguiente); err != nil {
			t.Fatal(err)
		}
		if err := s.DeleteIncome(carryRows(mustGet(t, s, feb))[0].ID); err != nil {
			t.Fatal(err)
		}
		if err := s.ReopenMonth(ctx, jan); err != nil {
			t.Fatal(err)
		}
	})
}

func TestListMonthsShowsWhichAreClosed(t *testing.T) {
	s := newStore(t)
	id := settledMonth(t, s, 2026, 1, 1000, 300, 0)
	open := newMonth(t, s, 2026, 2)
	if err := s.CloseMonth(ctx, id, DestAhorro); err != nil {
		t.Fatal(err)
	}
	months, err := s.ListMonths()
	if err != nil || len(months) != 2 {
		t.Fatalf("months %+v err %v", months, err)
	}
	for _, m := range months {
		if (m.ID == id) != (m.ClosedAt != "") || (m.ID == open && m.ClosedAt != "") {
			t.Fatalf("closed flags wrong: %+v", m)
		}
	}
}

func TestCloseAndReopenFailOnAClosedDatabase(t *testing.T) {
	s := newStore(t)
	id := settledMonth(t, s, 2026, 1, 1000, 300, 0)
	s.DB.Close()
	for name, err := range map[string]error{
		"close":  s.CloseMonth(ctx, id, DestAhorro),
		"reopen": s.ReopenMonth(ctx, id),
		"write":  s.SaveVariable(&VariableExpense{MonthID: id, Date: "2026-01-01", Concept: "x"}),
	} {
		if err == nil || errors.Is(err, ErrNotFound) || errors.Is(err, ErrConflict) {
			t.Errorf("%s: err = %v, want a plain database error", name, err)
		}
	}
}

func TestWritesRacingCloseNeverLeaveAPendingFixedExpenseInAClosedMonth(t *testing.T) {
	s := newStore(t)
	id := settledMonth(t, s, 2026, 1, 1000, 300, 0)
	done := make(chan struct{})
	go func() {
		defer close(done)
		for i := 0; i < 50; i++ {
			err := s.SaveFixed(&FixedExpense{MonthID: id, Concept: "Nuevo", DueDate: "2026-01-20", Amount: 1, Status: "Pendiente"})
			if err != nil && !errors.Is(err, ErrConflict) {
				t.Error(err)
				return
			}
		}
	}()
	for i := 0; i < 20; i++ {
		err := s.CloseMonth(ctx, id, DestSiguiente)
		if err == nil || errors.Is(err, ErrConflict) {
			break
		}
	}
	<-done
	d := mustGet(t, s, id)
	if d.Month.ClosedAt == "" {
		return // the writer kept adding pending expenses; nothing was closed
	}
	for _, f := range d.Fixed {
		if f.Status == "Pendiente" {
			t.Fatalf("closed month holds a pending fixed expense: %+v", f)
		}
	}
}

func TestDeletingTheNextMonthKeepsTheCarryForItsRecreation(t *testing.T) {
	s := newStore(t)
	jan := settledMonth(t, s, 2026, 1, 1000, 300, 0) // 700
	feb := newMonth(t, s, 2026, 2)
	if err := s.CloseMonth(ctx, jan, DestSiguiente); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteMonth(feb); err != nil {
		t.Fatal(err)
	}
	feb = newMonth(t, s, 2026, 2)
	if rows := carryRows(mustGet(t, s, feb)); len(rows) != 1 || rows[0].Amount != 700 {
		t.Fatalf("carry rows %+v", rows)
	}
}

func TestNextMonth(t *testing.T) {
	for _, tt := range []struct{ y, m, wy, wm int }{{2026, 1, 2026, 2}, {2026, 11, 2026, 12}, {2026, 12, 2027, 1}} {
		if y, m := nextMonth(tt.y, tt.m); y != tt.wy || m != tt.wm {
			t.Errorf("nextMonth(%d,%d) = %d,%d", tt.y, tt.m, y, m)
		}
	}
}

func i(n int) *int { return &n }

func TestFixedAhorroComesOffTheSaldoAndCanBeChangedWhileOpen(t *testing.T) {
	s := newStore(t)
	if err := s.SaveSavingsSettings(ctx, SavingsSettings{Goal: 800}); err != nil {
		t.Fatal(err)
	}
	id := settledMonth(t, s, 2026, 1, 1000, 300, 100) // 600 before the fixed Ahorro
	if d := mustGet(t, s, id); d.Summary.SaldoMes != 600 || d.Summary.AhorroFijo != 0 || d.SavingsGoal != 800 {
		t.Fatalf("no fixed Ahorro: %+v", d)
	}
	if err := s.SetSavings(ctx, id, i(250), nil); err != nil {
		t.Fatal(err)
	}
	d := mustGet(t, s, id)
	if d.Month.SavingsBase != 250 || d.Summary.AhorroFijo != 250 || d.Summary.SaldoMes != 350 ||
		d.Summary.AhorroPosible != 600 || d.Summary.MetaAhorro != 800 || d.Summary.PorcentajeMeta != 75 {
		t.Fatalf("with fixed Ahorro: %+v", d)
	}
	for name, c := range map[string]struct {
		month      int64
		base, goal *int
		want       error
	}{
		"negative base": {id, i(-1), nil, ErrInvalid},
		"negative goal": {id, nil, i(-1), ErrInvalid},
		"missing month": {999, i(10), nil, ErrNotFound},
	} {
		if err := s.SetSavings(ctx, c.month, c.base, c.goal); !errors.Is(err, c.want) {
			t.Errorf("%s: %v", name, err)
		}
	}
	if err := s.CloseMonth(ctx, id, DestSiguiente); err != nil {
		t.Fatal(err)
	}
	if err := s.SetSavings(ctx, id, i(10), nil); !errors.Is(err, ErrConflict) {
		t.Fatalf("closed month: %v", err)
	}
}

func TestTheSavingsGoalBelongsToEachMonth(t *testing.T) {
	s := newStore(t)
	if err := s.SaveSavingsSettings(ctx, SavingsSettings{DefaultBase: 100, Goal: 800}); err != nil {
		t.Fatal(err)
	}
	jan := settledMonth(t, s, 2026, 1, 1000, 300, 100)
	if err := s.SetSavings(ctx, jan, nil, i(2000)); err != nil {
		t.Fatal(err)
	}
	feb := settledMonth(t, s, 2026, 2, 1000, 300, 100)
	if d := mustGet(t, s, feb); d.SavingsGoal != 800 || d.Month.SavingsBase != 100 {
		t.Fatalf("a new month starts from the plantilla: %+v", d)
	}
	if d := mustGet(t, s, jan); d.SavingsGoal != 2000 || d.Month.SavingsBase != 100 || d.Summary.MetaAhorro != 2000 {
		t.Fatalf("january's own goal, fixed Ahorro untouched: %+v", d)
	}
	if err := s.SetSavings(ctx, feb, nil, i(500)); err != nil {
		t.Fatal(err)
	}
	if d := mustGet(t, s, jan); d.SavingsGoal != 2000 {
		t.Fatalf("changing february changed january: %d", d.SavingsGoal)
	}
	if v, err := s.GetSavingsSettings(ctx); err != nil || v.Goal != 800 {
		t.Fatalf("the plantilla must not change: %+v, %v", v, err)
	}
	// Changing the plantilla afterwards does not reach months that already exist.
	if err := s.SaveSavingsSettings(ctx, SavingsSettings{DefaultBase: 100, Goal: 9999}); err != nil {
		t.Fatal(err)
	}
	if d := mustGet(t, s, feb); d.SavingsGoal != 500 {
		t.Fatalf("february after the plantilla changed: %d", d.SavingsGoal)
	}
	// The closing report keeps the goal the month had.
	if err := s.CloseMonth(ctx, feb, DestSiguiente); err != nil {
		t.Fatal(err)
	}
	if r := mustGet(t, s, feb).Report; r.AhorroMeta != 500 {
		t.Fatalf("report goal %d", r.AhorroMeta)
	}
}

func TestAClosedMonthKeepsTheNumbersItWasClosedWith(t *testing.T) {
	s := newStore(t)
	id := settledMonth(t, s, 2026, 1, 1000, 300, 100)
	if err := s.SetSavings(ctx, id, i(200), nil); err != nil {
		t.Fatal(err)
	}
	if err := s.CloseMonth(ctx, id, DestSiguiente); err != nil {
		t.Fatal(err)
	}
	// A report written before the fixed Ahorro came off the Saldo: its numbers are the ones that count.
	old := `{"summary":{"saldoMes":600},"destination":"Siguiente","ahorroBase":200,"ahorroCierre":200,"ahorroMeta":0,"pendingIncomes":[]}`
	if _, err := s.DB.Exec(`UPDATE months SET close_snapshot=? WHERE id=?`, old, id); err != nil {
		t.Fatal(err)
	}
	if d := mustGet(t, s, id); d.Summary.SaldoMes != 600 {
		t.Fatalf("saldo %d, want the closed report's 600", d.Summary.SaldoMes)
	}
}

func TestAShortfallLowersTheFixedAhorroAndClosesWithIt(t *testing.T) {
	s := newStore(t)
	id := settledMonth(t, s, 2026, 1, 1000, 300, 600) // 100 left before the fixed Ahorro
	if err := s.SetSavings(ctx, id, i(250), nil); err != nil {
		t.Fatal(err)
	}
	d := mustGet(t, s, id)
	if d.Month.SavingsBase != 250 || d.Summary.AhorroPlaneado != 250 || d.Summary.AhorroFijo != 100 || d.Summary.SaldoMes != 0 {
		t.Fatalf("planned 250, only 100 covered: %+v", d.Summary)
	}
	// The plan is kept: with room again the whole fixed Ahorro comes back.
	if err := s.DeleteVariable(d.Variable[0].ID); err != nil {
		t.Fatal(err)
	}
	if d = mustGet(t, s, id); d.Summary.AhorroFijo != 250 || d.Summary.SaldoMes != 450 {
		t.Fatalf("with room again: %+v", d.Summary)
	}
	if err := s.SaveVariable(&VariableExpense{MonthID: id, Date: "2026-01-07", Concept: "Mercado", Amount: 600}); err != nil {
		t.Fatal(err)
	}
	if err := s.CloseMonth(ctx, id, DestSiguiente); err != nil {
		t.Fatal(err)
	}
	if r := mustGet(t, s, id).Report; r.AhorroBase != r.Summary.AhorroFijo || r.AhorroCierre != r.Summary.AhorroFijo {
		t.Fatalf("the report holds the Ahorro actually set aside: %+v", r)
	}
}

func TestTheFixedAhorroHasACeiling(t *testing.T) {
	s := newStore(t)
	id := settledMonth(t, s, 2026, 1, 1000, 300, 0) // 700 can be saved at most (no budget for Gastos del día a día)
	for _, c := range []struct {
		name  string
		value int
		ok    bool
	}{{"at the ceiling", 700, true}, {"above it", 701, false}, {"zero", 0, true}} {
		t.Run(c.name, func(t *testing.T) {
			err := s.SetSavings(ctx, id, i(c.value), nil)
			if c.ok != (err == nil) || (!c.ok && !errors.Is(err, ErrInvalid)) {
				t.Fatalf("savings %d: %v", c.value, err)
			}
			if !c.ok && !strings.Contains(err.Error(), "$ 700") {
				t.Fatalf("the message gives the ceiling: %v", err)
			}
		})
	}
	// A refused change leaves the month as it was.
	if err := s.SetSavings(ctx, id, i(900), nil); err == nil {
		t.Fatal("refused")
	}
	if d := mustGet(t, s, id); d.Month.SavingsBase != 0 {
		t.Fatalf("kept %d", d.Month.SavingsBase)
	}
	// The goal is not limited.
	if err := s.SetSavings(ctx, id, nil, i(99_000_000)); err != nil {
		t.Fatal(err)
	}
}

func TestAMonthIsNotCreatedWithAFixedAhorroTheIncomeCannotCover(t *testing.T) {
	s := newStore(t)
	if _, err := s.CreateMonthWithSavings(ctx, 2026, 3, false, FundSettings{}, i(900_000_000)); !errors.Is(err, ErrInvalid) {
		t.Fatalf("want ErrInvalid, got %v", err)
	}
	if ms, err := s.ListMonths(); err != nil || len(ms) != 0 {
		t.Fatalf("no month is left behind: %v %v", ms, err)
	}
}

func TestPesosWritesAmountsLikeTheApp(t *testing.T) {
	for n, want := range map[int]string{0: "$ 0", 999: "$ 999", 1000: "$ 1.000", 3_573_400: "$ 3.573.400", -2500: "-$ 2.500"} {
		if got := pesos(n); got != want {
			t.Errorf("%d: got %q want %q", n, got, want)
		}
	}
}

func TestAnOldReportWithoutSavingsFieldsKeepsItsAhorroAndGoal(t *testing.T) {
	s := newStore(t)
	id := settledMonth(t, s, 2026, 1, 1000, 300, 100)
	if err := s.CloseMonth(ctx, id, DestAhorro); err != nil {
		t.Fatal(err)
	}
	// Rewrite the stored report the way it was before the savings fields existed.
	var snap string
	if err := s.DB.QueryRow(`SELECT close_snapshot FROM months WHERE id=?`, id).Scan(&snap); err != nil {
		t.Fatal(err)
	}
	var r CloseReport
	if err := json.Unmarshal([]byte(snap), &r); err != nil {
		t.Fatal(err)
	}
	r.AhorroBase, r.AhorroMeta = 200, 1000
	r.Summary.AhorroFijo, r.Summary.AhorroPlaneado, r.Summary.MetaAhorro, r.Summary.AhorroPosible, r.Summary.PorcentajeMeta = 0, 0, 0, 0, 0
	r.Summary.SaldoMes = 600
	b, _ := json.Marshal(r)
	if _, err := s.DB.Exec(`UPDATE months SET close_snapshot=? WHERE id=?`, string(b), id); err != nil {
		t.Fatal(err)
	}
	got := mustGet(t, s, id).Summary
	if got.AhorroFijo != 200 || got.AhorroPlaneado != 200 || got.MetaAhorro != 1000 || got.AhorroPosible != 800 || got.PorcentajeMeta != 80 || got.SaldoMes != 600 {
		t.Fatalf("legacy report: %+v", got)
	}
}
