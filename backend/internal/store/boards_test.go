package store

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"
)

func board(t *testing.T, a *Account, id int64) *Scope {
	t.Helper()
	sc, err := a.Board(context.Background(), id)
	if err != nil {
		t.Fatal(err)
	}
	return sc
}

func TestBoardsKeepTheirDataApart(t *testing.T) {
	ctx := context.Background()
	personal := newStore(t)
	s := New(personal.DB)
	var uid int64
	if err := s.DB.QueryRow(`SELECT user_id FROM boards WHERE id=?`, personal.board).Scan(&uid); err != nil {
		t.Fatal(err)
	}
	acc := s.As(uid)
	b, err := acc.CreateBoard(ctx, "  Casa ", "")
	if err != nil || b.Name != "Casa" {
		t.Fatalf("create: %+v %v", b, err)
	}
	casa := board(t, acc, b.ID)

	jan := newMonth(t, personal, 2026, 1)
	houseJan := newMonth(t, casa, 2026, 1) // the same month in another board
	if m, _ := casa.GetMonth(houseJan); len(m.Fixed) != 0 || len(m.Incomes) != 0 {
		t.Fatalf("a new board starts empty: %+v", m)
	}
	if err := casa.SaveSavingsSettings(ctx, SavingsSettings{Goal: 5}); err != nil {
		t.Fatal(err)
	}
	if v, _ := personal.GetSavingsSettings(ctx); v.Goal != 0 {
		t.Fatalf("settings leaked: %+v", v)
	}
	if _, err := casa.GetMonth(jan); !errors.Is(err, ErrNotFound) {
		t.Fatalf("month of another board: %v", err)
	}
	if err := casa.SaveIncome(&Income{MonthID: jan, Source: "x", Status: "Pendiente"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("writing into another board: %v", err)
	}
	id, err := casa.CreateDebt(ctx, DebtInput{Name: "Hipoteca", OriginalAmount: 100, Balance: 100, RateType: "MV", Payment: 10, TotalCuotas: 10, NextNumber: 1, DueDay: 5}, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := personal.GetDebt(ctx, id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("debt of another board: %v", err)
	}

	// The Saldo of a closed month is carried only within its board.
	m, _ := personal.GetMonth(jan)
	for _, f := range m.Fixed {
		f.Status = "N/A"
		if err := personal.SaveFixed(&f); err != nil {
			t.Fatal(err)
		}
	}
	houseFeb := newMonth(t, casa, 2026, 2)
	if err := personal.CloseMonth(ctx, jan, DestSiguiente); err != nil {
		t.Fatal(err)
	}
	if m, _ := casa.GetMonth(houseFeb); len(m.Incomes) != 0 {
		t.Fatalf("carry leaked: %+v", m.Incomes)
	}

	if err := acc.DeleteBoard(ctx, b.ID); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := s.DB.QueryRow(`SELECT (SELECT COUNT(*) FROM months WHERE board_id=?1)+(SELECT COUNT(*) FROM debts WHERE board_id=?1)`, b.ID).Scan(&n); err != nil || n != 0 {
		t.Fatalf("deleting a board removes its data: %d %v", n, err)
	}
	if _, err := personal.GetMonth(jan); err != nil {
		t.Fatalf("the other board survives: %v", err)
	}
}

func TestBoardNamesAndLimits(t *testing.T) {
	ctx := context.Background()
	alice, bob := newPair(t)
	s := New(alice.DB)
	var uid, other int64
	if err := s.DB.QueryRow(`SELECT user_id FROM boards WHERE id=?`, alice.board).Scan(&uid); err != nil {
		t.Fatal(err)
	}
	if err := s.DB.QueryRow(`SELECT user_id FROM boards WHERE id=?`, bob.board).Scan(&other); err != nil {
		t.Fatal(err)
	}
	acc := s.As(uid)
	if err := acc.DeleteBoard(ctx, alice.board); !errors.Is(err, ErrConflict) {
		t.Fatalf("the last board stays: %v", err)
	}
	b, err := acc.CreateBoard(ctx, "Educación", "")
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{" ", strings.Repeat("a", 61), "EDUCACIÓN", "personal"} {
		if _, err := acc.CreateBoard(ctx, name, ""); !errors.Is(err, ErrInvalid) {
			t.Errorf("create %q: %v", name, err)
		}
	}
	if _, err := acc.UpdateBoard(ctx, b.ID, "Personal", ""); !errors.Is(err, ErrInvalid) {
		t.Errorf("rename to a taken name: %v", err)
	}
	if got, err := acc.UpdateBoard(ctx, b.ID, "educación", ""); err != nil || got.Name != "educación" {
		t.Errorf("changing only the case: %+v %v", got, err)
	}
	for i := 2; i < maxBoards; i++ {
		if _, err := acc.CreateBoard(ctx, fmt.Sprint("b", i), ""); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := acc.CreateBoard(ctx, "uno más", ""); !errors.Is(err, ErrConflict) {
		t.Errorf("limit: %v", err)
	}

	// Someone else's board does not exist.
	them := s.As(other)
	if _, err := them.Board(ctx, b.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("open: %v", err)
	}
	if _, err := them.UpdateBoard(ctx, b.ID, "mío", ""); !errors.Is(err, ErrNotFound) {
		t.Errorf("rename: %v", err)
	}
	if err := them.DeleteBoard(ctx, b.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("delete: %v", err)
	}
	if got, err := them.ListBoards(ctx); err != nil || len(got) != 1 {
		t.Errorf("their list: %+v %v", got, err)
	}
}

func TestBoardIcons(t *testing.T) {
	ctx := context.Background()
	sc := newStore(t)
	var uid int64
	if err := sc.DB.QueryRow(`SELECT user_id FROM boards WHERE id=?`, sc.board).Scan(&uid); err != nil {
		t.Fatal(err)
	}
	acc := New(sc.DB).As(uid)
	b, err := acc.CreateBoard(ctx, "Casa", "home")
	if err != nil || b.Icon != "home" {
		t.Fatalf("create: %+v %v", b, err)
	}
	if got, err := acc.UpdateBoard(ctx, b.ID, "Hogar", ""); err != nil || got.Icon != "home" {
		t.Fatalf("an empty icon keeps it: %+v %v", got, err)
	}
	if got, err := acc.UpdateBoard(ctx, b.ID, "Hogar", "savings"); err != nil || got.Icon != "savings" {
		t.Fatalf("change: %+v %v", got, err)
	}
	if _, err := acc.CreateBoard(ctx, "x", "rocket"); !errors.Is(err, ErrInvalid) {
		t.Errorf("create with an unknown icon: %v", err)
	}
	if _, err := acc.UpdateBoard(ctx, b.ID, "x", "rocket"); !errors.Is(err, ErrInvalid) {
		t.Errorf("update with an unknown icon: %v", err)
	}
	list, err := acc.ListBoards(ctx)
	if err != nil || len(list) != 2 || list[0].Icon != "personal" || list[1].Icon != "savings" {
		t.Fatalf("list: %+v %v", list, err)
	}
}
