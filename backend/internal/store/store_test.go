package store

import (
	"testing"

	"finanzas/internal/db"
)

func TestCreateMonthFromTemplates(t *testing.T) {
	d, err := db.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	s := New(d)
	id, err := s.CreateMonth(2026, 2, false, FundSettings{})
	if err != nil {
		t.Fatal(err)
	}
	m, err := s.GetMonth(id)
	if err != nil {
		t.Fatal(err)
	}
	fts, err := s.ListFixedTemplates()
	if err != nil {
		t.Fatal(err)
	}
	its, err := s.ListIncomeTemplates()
	if err != nil {
		t.Fatal(err)
	}
	if len(fts) == 0 || len(its) == 0 || len(m.Fixed) != len(fts) || len(m.Incomes) != len(its) || len(m.Contributions) != 2 {
		t.Fatalf("counts: %d %d %d", len(m.Fixed), len(m.Incomes), len(m.Contributions))
	}
	for _, f := range m.Fixed {
		if f.Status != "Pendiente" || f.DueDate[:7] != "2026-02" {
			t.Fatalf("bad row %+v", f)
		}
	}
	if _, err := s.CreateMonth(2026, 2, false, FundSettings{}); err == nil {
		t.Fatal("expected duplicate error")
	}

	// copy previous: edit an amount in Feb, then March should inherit it.
	f := m.Fixed[len(m.Fixed)-1]
	f.Amount = 999
	if err := s.SaveFixed(&f); err != nil {
		t.Fatal(err)
	}
	id2, err := s.CreateMonth(2026, 3, true, FundSettings{})
	if err != nil {
		t.Fatal(err)
	}
	m2, _ := s.GetMonth(id2)
	found := false
	for _, x := range m2.Fixed {
		if x.Concept == f.Concept && x.Amount == 999 {
			found = true
		}
	}
	if !found {
		t.Fatal("amount not copied from previous month")
	}
	if err := s.DeleteMonth(id); err != nil {
		t.Fatal(err)
	}
}
