// Package loan holds the pure math of a fixed-cuota (French system) debt. It knows nothing about storage.
// Amounts are whole pesos; only the interest rate is a floating point number.
package loan

import (
	"errors"
	"math"
)

// How a rate is quoted.
const (
	RateEA = "EA" // E.A.
	RateMV = "MV" // mensual (mes vencido)
)

// maxRows bounds a schedule (50 years of monthly cuotas).
const maxRows = 600

var (
	// ErrPaymentTooLow means the cuota does not cover the interest and the other charges, so the debt never ends.
	ErrPaymentTooLow = errors.New("la cuota no cubre los intereses y los otros cargos")
	// ErrTooLong means the debt would take more than 50 years to pay.
	ErrTooLong = errors.New("con esa cuota la deuda tardaría más de 50 años en pagarse")
)

// Terms is the current state of a debt.
type Terms struct {
	Balance    int     // saldo before the next cuota
	Rate       float64 // percent, quoted as RateType says
	RateType   string
	Payment    int // cuota, including Insurance
	Insurance  int // seguros y otros cargos inside the cuota
	NextNumber int // number of the next cuota
	Total      int // cuotas the lender states
}

// Row is one remaining cuota.
type Row struct {
	Number    int `json:"number"`
	Interest  int `json:"interest"`
	Principal int `json:"principal"`
	Insurance int `json:"insurance"`
	Payment   int `json:"payment"`
	Balance   int `json:"balance"` // saldo after paying this cuota
}

// MonthlyRate converts a percent rate to the monthly fraction.
func MonthlyRate(rate float64, rateType string) float64 {
	if rateType == RateEA {
		return math.Pow(1+rate/100, 1.0/12) - 1
	}
	return rate / 100
}

// Schedule lists the remaining cuotas. The table follows the saldo, rate and cuota, so it may end before or after
// Total. A remainder smaller than half a cuota at cuota Total is absorbed by it (rounding differences).
func Schedule(t Terms) ([]Row, error) {
	rows := []Row{}
	r := MonthlyRate(t.Rate, t.RateType)
	available := t.Payment - t.Insurance
	balance := t.Balance
	for n := t.NextNumber; balance > 0; n++ {
		if len(rows) == maxRows {
			return nil, ErrTooLong
		}
		interest := int(math.Round(float64(balance) * r))
		principal := available - interest
		if principal <= 0 {
			return nil, ErrPaymentTooLow
		}
		if principal >= balance || (n == t.Total && balance-principal < available/2) {
			principal = balance
		}
		balance -= principal
		rows = append(rows, Row{
			Number: n, Interest: interest, Principal: principal, Insurance: t.Insurance,
			Payment: interest + principal + t.Insurance, Balance: balance,
		})
	}
	return rows, nil
}

// PaymentFor is the cuota (without insurance) that pays balance in n cuotas, rounded up.
func PaymentFor(balance int, rate float64, rateType string, n int) int {
	if n < 1 {
		return balance
	}
	r := MonthlyRate(rate, rateType)
	if r == 0 {
		return (balance + n - 1) / n
	}
	return int(math.Ceil(float64(balance) * r / (1 - math.Pow(1+r, float64(-n)))))
}
