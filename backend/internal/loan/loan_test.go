package loan

import (
	"errors"
	"math"
	"testing"
)

func TestMonthlyRate(t *testing.T) {
	if got := MonthlyRate(2, RateMV); got != 0.02 {
		t.Errorf("MV: %v", got)
	}
	// 12.682503 % E.A. is 1 % a month.
	if got := MonthlyRate(12.682503, RateEA); math.Abs(got-0.01) > 1e-6 {
		t.Errorf("EA: %v", got)
	}
}

func TestSchedule(t *testing.T) {
	tests := []struct {
		name        string
		terms       Terms
		rows        int
		first, last Row
	}{
		{
			name:  "no interest",
			terms: Terms{Balance: 300, Payment: 100, NextNumber: 4, Total: 6, RateType: RateMV},
			rows:  3,
			first: Row{Number: 4, Principal: 100, Payment: 100, Balance: 200},
			last:  Row{Number: 6, Principal: 100, Payment: 100},
		},
		{
			name:  "interest and insurance",
			terms: Terms{Balance: 1000, Rate: 1, RateType: RateMV, Payment: 520, Insurance: 10, NextNumber: 1, Total: 2},
			rows:  2,
			first: Row{Number: 1, Interest: 10, Principal: 500, Insurance: 10, Payment: 520, Balance: 500},
			last:  Row{Number: 2, Interest: 5, Principal: 500, Insurance: 10, Payment: 515},
		},
		{
			name:  "the stated last cuota absorbs a small remainder",
			terms: Terms{Balance: 205, RateType: RateMV, Payment: 100, NextNumber: 1, Total: 2},
			rows:  2,
			first: Row{Number: 1, Principal: 100, Payment: 100, Balance: 105},
			last:  Row{Number: 2, Principal: 105, Payment: 105},
		},
		{
			name:  "a large remainder becomes more cuotas",
			terms: Terms{Balance: 300, RateType: RateMV, Payment: 100, NextNumber: 1, Total: 1},
			rows:  3,
			first: Row{Number: 1, Principal: 100, Payment: 100, Balance: 200},
			last:  Row{Number: 3, Principal: 100, Payment: 100},
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			rows, err := Schedule(tc.terms)
			if err != nil {
				t.Fatal(err)
			}
			if len(rows) != tc.rows || rows[0] != tc.first || rows[len(rows)-1] != tc.last {
				t.Fatalf("got %+v", rows)
			}
		})
	}
}

func TestScheduleErrors(t *testing.T) {
	if _, err := Schedule(Terms{Balance: 1000, Rate: 10, RateType: RateMV, Payment: 100, NextNumber: 1, Total: 5}); !errors.Is(err, ErrPaymentTooLow) {
		t.Errorf("payment equal to interest: %v", err)
	}
	if _, err := Schedule(Terms{Balance: 1_000_000, RateType: RateMV, Payment: 1, NextNumber: 1, Total: 5}); !errors.Is(err, ErrTooLong) {
		t.Errorf("endless: %v", err)
	}
	if rows, err := Schedule(Terms{Payment: 1}); err != nil || len(rows) != 0 {
		t.Errorf("paid debt: %v %v", rows, err)
	}
}

func TestPaymentFor(t *testing.T) {
	if got := PaymentFor(100, 0, RateMV, 3); got != 34 {
		t.Errorf("no interest: %d", got)
	}
	if got := PaymentFor(1000, 1, RateMV, 2); got != 508 {
		t.Errorf("with interest: %d", got)
	}
	if got := PaymentFor(50, 1, RateMV, 0); got != 50 {
		t.Errorf("no cuotas left: %d", got)
	}
}
