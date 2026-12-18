package store

import (
	"context"
	"errors"
	"testing"

	"finanzas/internal/db"
)

// newUser inserts a regular account with the example templates and returns its id.
func newUser(t *testing.T, s *Store, name string) int64 {
	t.Helper()
	res, err := s.DB.Exec(`INSERT INTO users(username,email,password_hash,role) VALUES(?,?,'h','user')`, name, name+"@example.com")
	if err != nil {
		t.Fatal(err)
	}
	id, _ := res.LastInsertId()
	if err := db.SeedExamples(context.Background(), s.DB, id); err != nil {
		t.Fatal(err)
	}
	return id
}

func newPair(t *testing.T) (alice, bob *Scope) {
	t.Helper()
	d, err := db.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.Close() })
	s := New(d)
	return dataOf(s, newUser(t, s, "alice")), dataOf(s, newUser(t, s, "bob"))
}

// Everything below checks that Bob can neither see nor change what belongs to Alice.
// A foreign row must look like it does not exist (ErrNotFound), never like a permission problem.

func TestAUserOnlySeesTheirOwnMonths(t *testing.T) {
	alice, bob := newPair(t)
	id := newMonth(t, alice, 2026, 1)

	if got, err := bob.ListMonths(); err != nil || len(got) != 0 {
		t.Fatalf("bob lists %v, %v", got, err)
	}
	if _, err := bob.GetMonth(id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("GetMonth of alice's month: %v", err)
	}
	if err := bob.DeleteMonth(id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("DeleteMonth of alice's month: %v", err)
	}
	if _, err := alice.GetMonth(id); err != nil {
		t.Fatalf("the month must survive bob's attempt: %v", err)
	}
}

func TestTwoUsersCanHaveTheSameMonth(t *testing.T) {
	alice, bob := newPair(t)
	newMonth(t, alice, 2026, 1)
	newMonth(t, bob, 2026, 1)
	if _, err := alice.CreateMonth(2026, 1, false, FundSettings{}); err == nil {
		t.Fatal("a user still cannot create the same month twice")
	}
}

func TestAUserCannotChangeEntriesOfSomeoneElsesMonth(t *testing.T) {
	alice, bob := newPair(t)
	id := newMonth(t, alice, 2026, 1)
	m, _ := alice.GetMonth(id)
	fixed, income := m.Fixed[0], m.Incomes[0]
	v := &VariableExpense{MonthID: id, Date: "2026-01-02", Concept: "Mercado", Amount: 10}
	if err := alice.SaveVariable(v); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()

	for name, fn := range map[string]func() error{
		"add fixed to their month": func() error {
			return bob.SaveFixed(&FixedExpense{MonthID: id, Concept: "x", DueDate: "2026-01-01", Status: "Pendiente"})
		},
		"edit their fixed":   func() error { f := fixed; f.Amount = 1; return bob.SaveFixed(&f) },
		"delete their fixed": func() error { return bob.DeleteFixed(fixed.ID) },
		"add income to their month": func() error {
			return bob.SaveIncome(&Income{MonthID: id, Source: "x", Status: "Pendiente"})
		},
		"edit their income":   func() error { i := income; i.Amount = 1; return bob.SaveIncome(&i) },
		"delete their income": func() error { return bob.DeleteIncome(income.ID) },
		"add variable to their month": func() error {
			return bob.SaveVariable(&VariableExpense{MonthID: id, Date: "2026-01-01", Concept: "x"})
		},
		"edit their variable":   func() error { x := *v; x.Amount = 1; return bob.SaveVariable(&x) },
		"delete their variable": func() error { return bob.DeleteVariable(v.ID) },
		"close their month":     func() error { return bob.CloseMonth(ctx, id, DestSiguiente) },
		"reopen their month":    func() error { return bob.ReopenMonth(ctx, id) },
	} {
		if err := fn(); !errors.Is(err, ErrNotFound) {
			t.Errorf("%s: err = %v, want ErrNotFound", name, err)
		}
	}

	after, _ := alice.GetMonth(id)
	if len(after.Fixed) != len(m.Fixed) || after.Fixed[0].Amount != fixed.Amount ||
		len(after.Incomes) != len(m.Incomes) || len(after.Variable) != 1 || after.Variable[0].Amount != 10 || after.Month.ClosedAt != "" {
		t.Fatalf("alice's data changed: %+v", after)
	}
}

func TestPlantillasAreNotShared(t *testing.T) {
	alice, bob := newPair(t)
	af, _ := alice.ListFixedTemplates()
	ai, _ := alice.ListIncomeTemplates()
	if len(af) == 0 || len(ai) == 0 {
		t.Fatal("alice should start with the example templates")
	}
	if err := bob.SaveFixedTemplate(&FixedTemplate{Concept: "Solo de bob", DueDay: 3, Active: true}); err != nil {
		t.Fatal(err)
	}
	bf, _ := bob.ListFixedTemplates()
	if len(bf) != len(af)+1 {
		t.Fatalf("bob has %d, alice %d", len(bf), len(af))
	}
	if after, _ := alice.ListFixedTemplates(); len(after) != len(af) {
		t.Fatal("alice sees bob's new plantilla")
	}

	stolen := af[0]
	stolen.Concept = "hackeado"
	if err := bob.SaveFixedTemplate(&stolen); !errors.Is(err, ErrNotFound) {
		t.Errorf("edit foreign fixed template: %v", err)
	}
	if err := bob.DeleteFixedTemplate(af[0].ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("delete foreign fixed template: %v", err)
	}
	st := ai[0]
	st.Source = "hackeado"
	if err := bob.SaveIncomeTemplate(&st); !errors.Is(err, ErrNotFound) {
		t.Errorf("edit foreign income template: %v", err)
	}
	if err := bob.DeleteIncomeTemplate(ai[0].ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("delete foreign income template: %v", err)
	}
	if after, _ := alice.ListFixedTemplates(); after[0].Concept == "hackeado" {
		t.Fatal("alice's plantilla was changed")
	}
}

func TestMonthsAreBuiltFromTheOwnersTemplatesAndCarryOnlyTheirOwn(t *testing.T) {
	alice, bob := newPair(t)
	if err := bob.SaveFixedTemplate(&FixedTemplate{Concept: "Solo de bob", DueDay: 3, Active: true}); err != nil {
		t.Fatal(err)
	}
	am, _ := alice.GetMonth(newMonth(t, alice, 2026, 1))
	for _, f := range am.Fixed {
		if f.Concept == "Solo de bob" {
			t.Fatal("alice's month used bob's plantilla")
		}
	}
	// Bob closing his January must not put a carried income in Alice's February.
	bid := newMonth(t, bob, 2026, 1)
	bm, _ := bob.GetMonth(bid)
	for _, f := range bm.Fixed {
		f.Status = "Pagado"
		if err := bob.SaveFixed(&f); err != nil {
			t.Fatal(err)
		}
	}
	if err := bob.CloseMonth(context.Background(), bid, DestSiguiente); err != nil {
		t.Fatal(err)
	}
	feb, _ := alice.GetMonth(newMonth(t, alice, 2026, 2))
	for _, in := range feb.Incomes {
		if in.Carry {
			t.Fatal("a carry from bob's month leaked into alice's")
		}
	}
}

func TestSettingsArePerUser(t *testing.T) {
	alice, bob := newPair(t)
	ctx := context.Background()
	if f, err := bob.GetFundSettings(ctx); err != nil || f.Frequency != Quincenal || f.Aporte1 != 0 {
		t.Fatalf("a user without saved settings gets the defaults: %+v, %v", f, err)
	}
	if err := alice.SaveFundSettings(ctx, FundSettings{Frequency: Mensual, Aporte1: 700}); err != nil {
		t.Fatal(err)
	}
	if err := alice.SaveSavingsSettings(ctx, SavingsSettings{DefaultBase: 5, Goal: 900}); err != nil {
		t.Fatal(err)
	}
	if f, _ := bob.GetFundSettings(ctx); f.Frequency != Quincenal || f.Aporte1 != 0 {
		t.Errorf("bob sees alice's fund settings: %+v", f)
	}
	if v, _ := bob.GetSavingsSettings(ctx); v.Goal != 0 || v.DefaultBase != 0 {
		t.Errorf("bob sees alice's savings settings: %+v", v)
	}
	if err := alice.SaveFundSettings(ctx, FundSettings{Frequency: Mensual, Aporte1: 800}); err != nil {
		t.Fatal(err)
	}
	if f, _ := alice.GetFundSettings(ctx); f.Aporte1 != 800 {
		t.Errorf("saving twice must update, not duplicate: %+v", f)
	}
	// A new month starts from its owner's Ahorro default and goal.
	m, _ := alice.GetMonth(newMonth(t, alice, 2026, 1))
	if m.Month.SavingsBase != 5 || m.SavingsGoal != 900 {
		t.Errorf("alice month: base %d goal %d", m.Month.SavingsBase, m.SavingsGoal)
	}
	bm, _ := bob.GetMonth(newMonth(t, bob, 2026, 1))
	if bm.Month.SavingsBase != 0 || bm.SavingsGoal != 0 {
		t.Errorf("bob month: base %d goal %d", bm.Month.SavingsBase, bm.SavingsGoal)
	}
}

func TestDebtsArePrivate(t *testing.T) {
	alice, bob := newPair(t)
	ctx := context.Background()
	id := addDebt(t, alice, sampleDebt())
	if err := alice.PayInstallment(ctx, id, 3, debtToday); err != nil {
		t.Fatal(err)
	}
	if list, err := bob.ListDebts(ctx); err != nil || len(list.Debts) != 0 || list.TotalBalance != 0 {
		t.Fatalf("bob lists %+v, %v", list, err)
	}
	_, getErr := bob.GetDebt(ctx, id)
	for name, err := range map[string]error{
		"get":    getErr,
		"update": bob.UpdateDebt(ctx, id, sampleDebt()),
		"delete": bob.DeleteDebt(ctx, id),
		"pay":    bob.PayInstallment(ctx, id, 4, debtToday),
		"abono":  bob.PayExtra(ctx, id, 10, "2026-01-20", ReducePlazo),
		"undo":   bob.UndoDebtEntry(ctx, id),
	} {
		if !errors.Is(err, ErrNotFound) {
			t.Errorf("%s: err = %v, want ErrNotFound", name, err)
		}
	}
	if d := getDebt(t, alice, id); d.Debt.Balance != 900 || len(d.History) != 1 {
		t.Fatalf("alice's debt changed: %+v", d)
	}
}

// dataOf is the data of the user's first board.
func dataOf(s *Store, userID int64) *Scope {
	boards, err := s.As(userID).ListBoards(context.Background())
	if err != nil {
		panic(err)
	}
	sc, err := s.As(userID).Board(context.Background(), boards[0].ID)
	if err != nil {
		panic(err)
	}
	return sc
}

// ownedBy filters a table of financial data by the user that owns its board.
func ownedBy(table string) string {
	if table == "sessions" || table == "boards" {
		return "user_id = ?"
	}
	return "board_id IN (SELECT id FROM boards WHERE user_id = ?)"
}

func TestAUserCannotChangeTheSavingsOfAnotherUsersMonth(t *testing.T) {
	alice, bob := newPair(t)
	id := newMonth(t, alice, 2026, 1)
	nine := 999
	if err := bob.SetSavings(context.Background(), id, &nine, &nine); !errors.Is(err, ErrNotFound) {
		t.Fatalf("SetSavings of alice's month: %v", err)
	}
	if d, err := alice.GetMonth(id); err != nil || d.Month.SavingsBase == 999 || d.SavingsGoal == 999 {
		t.Fatalf("alice's month changed: %+v, %v", d, err)
	}
}

func TestAUserOnlySeesTheirOwnNotifications(t *testing.T) {
	d, err := db.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.Close() })
	s := New(d)
	aliceID, bobID := newUser(t, s, "alice"), newUser(t, s, "bob")
	aliceBoards, err := s.As(aliceID).ListBoards(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	var mine, planted int64
	insert := func(user int64, key string) int64 {
		var id int64
		err := d.QueryRow(`INSERT INTO notifications(user_id,board_id,kind,severity,title,dedupe_key,created_at) VALUES(?,?,?,?,?,?,?) RETURNING id`,
			user, aliceBoards[0].ID, NotifMonthClosed, SevInfo, "x", key, 1).Scan(&id)
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	mine = insert(aliceID, "a")
	planted = insert(bobID, "b") // bob's own row, but of a board bob has no access to

	ctx := context.Background()
	bob := s.As(bobID)
	if got, err := bob.Notifications(ctx); err != nil || len(got) != 0 {
		t.Fatalf("bob sees %v, %v", got, err)
	}
	if n, err := bob.UnreadNotifications(ctx); err != nil || n != 0 {
		t.Fatalf("bob counts %d, %v", n, err)
	}
	for _, id := range []int64{mine, planted} {
		if err := bob.MarkNotificationRead(ctx, id); !errors.Is(err, ErrNotFound) {
			t.Errorf("read %d: %v", id, err)
		}
		if err := bob.DismissNotification(ctx, id); !errors.Is(err, ErrNotFound) {
			t.Errorf("dismiss %d: %v", id, err)
		}
	}
	if got, err := s.As(aliceID).Notifications(ctx); err != nil || len(got) != 1 {
		t.Fatalf("alice must keep hers: %v, %v", got, err)
	}
}

func TestADebtReachesOnlyItsOwnBoard(t *testing.T) {
	alice, bob := newPair(t)
	alice.clock, bob.clock = debtNow, debtNow
	hers, his := newMonth(t, alice, 2026, 1), newMonth(t, bob, 2026, 1)
	id := addDebt(t, alice, sampleDebt())

	d, err := bob.GetMonth(his)
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range d.Fixed {
		if e.DebtID != 0 {
			t.Fatalf("bob sees %+v", e)
		}
	}
	list, err := bob.ListFixedTemplates()
	if err != nil {
		t.Fatal(err)
	}
	for _, tpl := range list {
		if tpl.DebtID != 0 {
			t.Fatalf("bob's plantilla has %+v", tpl)
		}
	}
	for _, e := range fixedOf(t, alice, hers) {
		if e.DebtID == id {
			e.Status = "Pagado"
			if err := bob.SaveFixed(&e); !errors.Is(err, ErrNotFound) {
				t.Fatalf("bob pays alice's cuota: %v", err)
			}
			return
		}
	}
	t.Fatal("alice has no cuota")
}
