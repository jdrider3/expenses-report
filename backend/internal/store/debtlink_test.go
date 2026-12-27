package store

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"
)

func debtNow() time.Time { return debtToday }

// linkScope is a board with no plantillas, seen on debtToday.
func linkScope(t *testing.T) (*Store, *Scope) {
	t.Helper()
	sc := newStore(t)
	if _, err := sc.DB.Exec(`DELETE FROM fixed_templates; DELETE FROM income_templates`); err != nil {
		t.Fatal(err)
	}
	sc.clock = debtNow
	s := New(sc.DB)
	s.Now = sc.clock
	return s, sc
}

func fixedOf(t *testing.T, sc *Scope, month int64) []FixedExpense {
	t.Helper()
	d, err := sc.GetMonth(month)
	if err != nil {
		t.Fatal(err)
	}
	return d.Fixed
}

func onlyFixed(t *testing.T, sc *Scope, month int64) FixedExpense {
	t.Helper()
	rows := fixedOf(t, sc, month)
	if len(rows) != 1 {
		t.Fatalf("want one fixed expense, got %+v", rows)
	}
	return rows[0]
}

func setStatus(sc *Scope, e FixedExpense, status string) error {
	e.Status = status
	return sc.SaveFixed(&e)
}

func wantErr(t *testing.T, got, want error) {
	t.Helper()
	if !errors.Is(got, want) {
		t.Fatalf("want %v, got %v", want, got)
	}
}

func TestADebtShowsInTheCurrentAndLaterMonths(t *testing.T) {
	_, sc := linkScope(t)
	past := newMonth(t, sc, 2025, 12)
	current := newMonth(t, sc, 2026, 1)
	later := newMonth(t, sc, 2026, 2)
	id := addDebt(t, sc, sampleDebt())

	if rows := fixedOf(t, sc, past); len(rows) != 0 {
		t.Fatalf("a past month gained %+v", rows)
	}
	got := onlyFixed(t, sc, current)
	want := FixedExpense{ID: got.ID, MonthID: current, Category: DebtCategory, Concept: "Carro", DueDate: "2026-01-31", Amount: 100, Status: "Pendiente", DebtID: id}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
	if e := onlyFixed(t, sc, later); e.DueDate != "2026-02-28" {
		t.Fatalf("later month: %+v", e)
	}
	if e := onlyFixed(t, sc, newMonth(t, sc, 2026, 3)); e.DebtID != id || e.Status != "Pendiente" {
		t.Fatalf("a month created afterwards: %+v", e)
	}
}

func TestADebtIsAReadOnlyEntryOfThePlantilla(t *testing.T) {
	_, sc := linkScope(t)
	id := addDebt(t, sc, sampleDebt())
	paid := sampleDebt()
	paid.Balance = 0
	addDebt(t, sc, paid)

	list, err := sc.ListFixedTemplates()
	if err != nil {
		t.Fatal(err)
	}
	want := FixedTemplate{DebtID: id, Category: DebtCategory, Concept: "Carro", DueDay: 31, DefaultAmount: 100, Active: true}
	if len(list) != 1 || list[0] != want {
		t.Fatalf("got %+v, want only %+v", list, want)
	}
}

func TestPayingFromEitherSide(t *testing.T) {
	_, sc := linkScope(t)
	ctx := context.Background()
	jan := newMonth(t, sc, 2026, 1)
	feb := newMonth(t, sc, 2026, 2)
	id := addDebt(t, sc, sampleDebt())

	wantErr(t, setStatus(sc, onlyFixed(t, sc, feb), "Pagado"), ErrConflict)
	if err := setStatus(sc, onlyFixed(t, sc, jan), "Pagado"); err != nil {
		t.Fatal(err)
	}
	if d := getDebt(t, sc, id); d.Debt.NextNumber != 4 || len(d.History) != 1 {
		t.Fatalf("paying the row: %+v", d)
	}
	if err := sc.PayInstallment(ctx, id, 4, debtToday); err != nil {
		t.Fatal(err)
	}
	if e := onlyFixed(t, sc, feb); e.Status != "Pagado" {
		t.Fatalf("paying the debt: %+v", e)
	}
	if err := setStatus(sc, onlyFixed(t, sc, feb), "Pagado"); err != nil {
		t.Fatal(err)
	}
	wantErr(t, setStatus(sc, onlyFixed(t, sc, jan), "Pendiente"), ErrConflict)
	if err := sc.UndoDebtEntry(ctx, id); err != nil {
		t.Fatal(err)
	}
	if e := onlyFixed(t, sc, feb); e.Status != "Pendiente" {
		t.Fatalf("undo in the debt: %+v", e)
	}
	if err := setStatus(sc, onlyFixed(t, sc, jan), "Pendiente"); err != nil {
		t.Fatal(err)
	}
	if d := getDebt(t, sc, id); d.Debt.NextNumber != 3 || len(d.History) != 0 {
		t.Fatalf("undo from the row: %+v", d)
	}
}

func TestOnlyTheStatusOfACuotaRowChanges(t *testing.T) {
	_, sc := linkScope(t)
	jan := newMonth(t, sc, 2026, 1)
	addDebt(t, sc, sampleDebt())
	row := onlyFixed(t, sc, jan)

	edited := row
	edited.Concept, edited.Amount, edited.DueDate = "Otro", 5, "2026-01-01"
	if err := sc.SaveFixed(&edited); err != nil {
		t.Fatal(err)
	}
	if got := onlyFixed(t, sc, jan); got != row {
		t.Fatalf("the row changed: %+v", got)
	}
	wantErr(t, setStatus(sc, row, "N/A"), ErrInvalid)
	wantErr(t, sc.DeleteFixed(row.ID), ErrConflict)
}

func TestChangesToADebtReachOnlyPendingRows(t *testing.T) {
	_, sc := linkScope(t)
	ctx := context.Background()
	jan := newMonth(t, sc, 2026, 1)
	feb := newMonth(t, sc, 2026, 2)
	id := addDebt(t, sc, sampleDebt())
	if err := setStatus(sc, onlyFixed(t, sc, jan), "Pagado"); err != nil {
		t.Fatal(err)
	}

	in := getDebt(t, sc, id).Debt.DebtInput
	in.Name, in.Payment, in.DueDay = "Moto", 150, 15
	if err := sc.UpdateDebt(ctx, id, in); err != nil {
		t.Fatal(err)
	}
	if e := onlyFixed(t, sc, jan); e.Concept != "Carro" || e.Amount != 100 || e.DueDate != "2026-01-31" {
		t.Fatalf("paid row changed: %+v", e)
	}
	if e := onlyFixed(t, sc, feb); e.Concept != "Moto" || e.Amount != 150 || e.DueDate != "2026-02-15" {
		t.Fatalf("pending row: %+v", e)
	}
	if err := sc.PayExtra(ctx, id, getDebt(t, sc, id).Debt.Balance, "2026-01-20", ReducePlazo); err != nil {
		t.Fatal(err)
	}
	if rows := fixedOf(t, sc, feb); len(rows) != 0 {
		t.Fatalf("a paid off debt keeps %+v", rows)
	}
	onlyFixed(t, sc, jan)
}

func TestMovingTheNextPayment(t *testing.T) {
	_, sc := linkScope(t)
	ctx := context.Background()
	jan := newMonth(t, sc, 2026, 1)
	feb := newMonth(t, sc, 2026, 2)
	id := addDebt(t, sc, sampleDebt())
	in := getDebt(t, sc, id).Debt.DebtInput

	in.NextMonth = "2026-02"
	if err := sc.UpdateDebt(ctx, id, in); err != nil {
		t.Fatal(err)
	}
	if rows := fixedOf(t, sc, jan); len(rows) != 0 {
		t.Fatalf("january: %+v", rows)
	}
	onlyFixed(t, sc, feb)

	in.NextMonth = "2026-05"
	wantErr(t, sc.UpdateDebt(ctx, id, in), ErrInvalid)

	in.NextMonth = "2026-01"
	if err := sc.UpdateDebt(ctx, id, in); err != nil {
		t.Fatal(err)
	}
	if err := setStatus(sc, onlyFixed(t, sc, jan), "Pagado"); err != nil {
		t.Fatal(err)
	}
	wantErr(t, sc.UpdateDebt(ctx, id, in), ErrInvalid)
}

func TestDeletingADebtKeepsWhatWasPaid(t *testing.T) {
	_, sc := linkScope(t)
	jan := newMonth(t, sc, 2026, 1)
	feb := newMonth(t, sc, 2026, 2)
	id := addDebt(t, sc, sampleDebt())
	if err := setStatus(sc, onlyFixed(t, sc, jan), "Pagado"); err != nil {
		t.Fatal(err)
	}
	if err := sc.DeleteDebt(context.Background(), id); err != nil {
		t.Fatal(err)
	}
	kept := onlyFixed(t, sc, jan)
	if kept.DebtID != 0 || kept.Status != "Pagado" || len(fixedOf(t, sc, feb)) != 0 {
		t.Fatalf("kept %+v, february %+v", kept, fixedOf(t, sc, feb))
	}
	if err := sc.DeleteFixed(kept.ID); err != nil {
		t.Fatal(err)
	}
}

func TestAClosedMonthNeverChanges(t *testing.T) {
	_, sc := linkScope(t)
	ctx := context.Background()
	jan := newMonth(t, sc, 2026, 1)
	id := addDebt(t, sc, sampleDebt())
	if err := setStatus(sc, onlyFixed(t, sc, jan), "Pagado"); err != nil {
		t.Fatal(err)
	}
	if err := sc.CloseMonth(ctx, jan, DestSiguiente); err != nil {
		t.Fatal(err)
	}
	wantErr(t, sc.UndoDebtEntry(ctx, id), ErrConflict)

	second := sampleDebt()
	second.Name = "Moto"
	addDebt(t, sc, second)
	onlyFixed(t, sc, jan)

	if err := sc.ReopenMonth(ctx, jan); err != nil {
		t.Fatal(err)
	}
	if rows := fixedOf(t, sc, jan); len(rows) != 2 {
		t.Fatalf("reopened month: %+v", rows)
	}
}

func TestACuotaPaidAheadShowsPaidWhenItsMonthIsCreated(t *testing.T) {
	_, sc := linkScope(t)
	id := addDebt(t, sc, sampleDebt())
	if err := sc.PayInstallment(context.Background(), id, 3, debtToday); err != nil {
		t.Fatal(err)
	}
	jan := newMonth(t, sc, 2026, 1)
	if e := onlyFixed(t, sc, jan); e.Status != "Pagado" || e.Amount != 100 {
		t.Fatalf("%+v", e)
	}
	if err := sc.DeleteMonth(jan); err != nil {
		t.Fatal(err)
	}
	if e := onlyFixed(t, sc, newMonth(t, sc, 2026, 1)); e.Status != "Pagado" {
		t.Fatalf("created again: %+v", e)
	}
}

func TestSyncDebtsLinksTheOnesFromBefore(t *testing.T) {
	s, sc := linkScope(t)
	ctx := context.Background()
	jan := newMonth(t, sc, 2026, 1)
	id := addDebt(t, sc, sampleDebt())
	if _, err := sc.DB.Exec(`DELETE FROM fixed_expenses`); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := s.SyncDebts(ctx); err != nil {
			t.Fatal(err)
		}
	}
	if e := onlyFixed(t, sc, jan); e.DebtID != id {
		t.Fatalf("%+v", e)
	}
}

func TestALinkedCuotaIsAnnouncedOnce(t *testing.T) {
	f := newNotifFixture(t)
	sc, id := f.addDueDebt(t)
	f.at(t, "2026-03-10")
	f.generate(t)
	if debtNotice(t, f.alice) == nil {
		t.Fatal("expected the debt's notice")
	}
	if err := f.s.SyncDebts(ctxS); err != nil {
		t.Fatal(err)
	}
	f.generate(t)

	list, err := f.alice.Notifications(ctxS)
	if err != nil {
		t.Fatal(err)
	}
	var cuotas []Notification
	for _, n := range list {
		if n.Title == "La cuota de Carro vence hoy" {
			cuotas = append(cuotas, n)
		}
	}
	if len(cuotas) != 1 || cuotas[0].DebtID != nil || cuotas[0].MonthID == nil || *cuotas[0].MonthID != f.month {
		t.Fatalf("debt %d in %v: %+v", id, sc.board, list)
	}
}

func TestFixedTemplatesAreOrderedByDay(t *testing.T) {
	_, sc := linkScope(t)
	for _, tpl := range []FixedTemplate{{Concept: "Tarde", DueDay: 25, Active: true}, {Concept: "Temprano", DueDay: 3, Active: true}} {
		if err := sc.SaveFixedTemplate(&tpl); err != nil {
			t.Fatal(err)
		}
	}
	in := sampleDebt()
	in.DueDay = 10
	addDebt(t, sc, in)

	list, err := sc.ListFixedTemplates()
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, tpl := range list {
		got = append(got, tpl.Concept)
	}
	if want := []string{"Temprano", "Carro", "Tarde"}; !slices.Equal(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}

	late := list[0]
	late.DueDay = 28
	if err := sc.SaveFixedTemplate(&late); err != nil {
		t.Fatal(err)
	}
	list, _ = sc.ListFixedTemplates()
	if list[2].Concept != "Temprano" {
		t.Fatalf("a changed day should move the row: %+v", list)
	}
}
