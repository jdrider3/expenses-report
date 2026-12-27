package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"finanzas/internal/loan"
)

// What reducing the debt with an abono extraordinario changes.
const (
	ReducePlazo = "plazo" // same cuota, fewer cuotas
	ReduceCuota = "cuota" // same number of cuotas, lower cuota
)

// Limits that keep the arithmetic exact and the input sensible.
const (
	maxDebtAmount = 1_000_000_000_000
	maxRate       = 200
)

// DebtInput is what the user enters about a debt: its current state as the latest statement shows it.
type DebtInput struct {
	Name           string  `json:"name"`
	Entity         string  `json:"entity"`
	OriginalAmount int     `json:"originalAmount"`
	Balance        int     `json:"balance"`
	Rate           float64 `json:"rate"`
	RateType       string  `json:"rateType"`
	Payment        int     `json:"payment"`
	Insurance      int     `json:"insurance"`
	NextNumber     int     `json:"nextNumber"`
	TotalCuotas    int     `json:"totalCuotas"`
	DueDay         int     `json:"dueDay"`
	// NextMonth ("YYYY-MM") is the month the next cuota falls in. Empty means the current month for a new debt and
	// no change for an existing one.
	NextMonth string `json:"nextMonth"`
}

// Debt is a stored debt plus what its schedule says.
type Debt struct {
	ID int64 `json:"id"`
	DebtInput
	Paid bool `json:"paid"`
	// NextPayment, NextDate, EndDate and LastNumber are empty once the debt is paid.
	NextPayment int    `json:"nextPayment"`
	NextDate    string `json:"nextDate"`
	EndDate     string `json:"endDate"`
	LastNumber  int    `json:"lastNumber"`
	// Mismatch warns that the schedule ends more than one cuota away from TotalCuotas.
	Mismatch bool `json:"mismatch"`
}

// DebtRow is a remaining cuota with its due date.
type DebtRow struct {
	Date string `json:"date"`
	loan.Row
}

// DebtEntry is a cuota or abono already registered.
type DebtEntry struct {
	ID       int64  `json:"id"`
	Kind     string `json:"kind"`
	Date     string `json:"date"`
	Number   int    `json:"number"`
	Amount   int    `json:"amount"`
	Interest int    `json:"interest"`
	Strategy string `json:"strategy"`
}

// DebtDetail is one debt with its remaining cuotas and history.
type DebtDetail struct {
	Debt     Debt        `json:"debt"`
	Schedule []DebtRow   `json:"schedule"`
	History  []DebtEntry `json:"history"` // newest first
	CanUndo  bool        `json:"canUndo"`
}

// DebtList is every debt with the totals of the ones still being paid.
type DebtList struct {
	Debts         []Debt `json:"debts"`
	TotalBalance  int    `json:"totalBalance"`
	TotalOriginal int    `json:"totalOriginal"`
	TotalMonthly  int    `json:"totalMonthly"`
}

func (in DebtInput) terms() loan.Terms {
	return loan.Terms{
		Balance: in.Balance, Rate: in.Rate, RateType: in.RateType, Payment: in.Payment,
		Insurance: in.Insurance, NextNumber: in.NextNumber, Total: in.TotalCuotas,
	}
}

func invalid(msg string) error { return fmt.Errorf("%w: %s", ErrInvalid, msg) }

func (in *DebtInput) validate() error {
	in.Name, in.Entity = strings.TrimSpace(in.Name), strings.TrimSpace(in.Entity)
	switch {
	case in.Name == "" || len(in.Name) > 200 || len(in.Entity) > 200:
		return invalid("escribe un nombre de máximo 200 caracteres")
	case in.OriginalAmount <= 0 || in.OriginalAmount > maxDebtAmount:
		return invalid("el monto original debe ser mayor que cero")
	case in.Balance < 0 || in.Balance > maxDebtAmount:
		return invalid("el saldo no puede ser negativo")
	case in.Rate < 0 || in.Rate > maxRate:
		return invalid("la tasa de interés debe estar entre 0 y 200")
	case !inList(in.RateType, loan.RateEA, loan.RateMV):
		return invalid("tipo de tasa desconocido")
	case in.Payment <= 0 || in.Payment > maxDebtAmount:
		return invalid("la cuota debe ser mayor que cero")
	case in.Insurance < 0 || in.Insurance >= in.Payment:
		return invalid("los seguros y otros cargos deben ser menores que la cuota")
	case in.TotalCuotas < 1 || in.TotalCuotas > 600:
		return invalid("el total de cuotas debe estar entre 1 y 600")
	case in.NextNumber < 1 || in.NextNumber > 1200 || (in.Balance > 0 && in.NextNumber > in.TotalCuotas):
		return invalid("la cuota actual debe estar entre 1 y el total de cuotas")
	case in.DueDay < 1 || in.DueDay > 31:
		return invalid("el día de pago debe estar entre 1 y 31")
	}
	if _, err := loan.Schedule(in.terms()); err != nil {
		return invalid(err.Error())
	}
	return nil
}

const monthLayout = "2006-01"

// dueDate is the due day within month ("YYYY-MM") plus offset months, clamped to the length of that month.
func dueDate(month string, offset, day int) string {
	m, err := time.Parse(monthLayout, month)
	if err != nil {
		return ""
	}
	m = m.AddDate(0, offset, 0)
	return fmt.Sprintf("%s-%02d", m.Format(monthLayout), min(day, daysIn(m.Year(), int(m.Month()))))
}

func addMonth(month string) string {
	m, err := time.Parse(monthLayout, month)
	if err != nil {
		return month
	}
	return m.AddDate(0, 1, 0).Format(monthLayout)
}

func monthOf(t time.Time) string { return t.In(bogota).Format(monthLayout) }

// startMonth checks a month chosen for the next cuota: the current one or the one after it.
func startMonth(month string, today time.Time) (string, error) {
	current := monthOf(today)
	switch month {
	case "":
		return current, nil
	case current, addMonth(current):
		return month, nil
	}
	return "", invalid("el próximo pago debe ser este mes o el siguiente")
}

// describe fills what follows from the schedule and returns the remaining cuotas.
func (d *Debt) describe() ([]DebtRow, error) {
	rows, err := loan.Schedule(d.terms())
	if err != nil {
		return nil, fmt.Errorf("schedule of debt %d: %w", d.ID, err)
	}
	out := make([]DebtRow, len(rows))
	for i, r := range rows {
		out[i] = DebtRow{Date: dueDate(d.NextMonth, i, d.DueDay), Row: r}
	}
	d.Paid = len(out) == 0
	if !d.Paid {
		last := out[len(out)-1]
		d.NextPayment, d.NextDate = out[0].Payment, out[0].Date
		d.EndDate, d.LastNumber = last.Date, last.Number
		d.Mismatch = last.Number-d.TotalCuotas > 1 || d.TotalCuotas-last.Number > 1
	}
	return out, nil
}

const debtColumns = `id,name,entity,original_amount,balance,rate,rate_type,payment,insurance,next_number,total_installments,due_day,next_month`

func scanDebt(row interface{ Scan(...any) error }) (Debt, error) {
	var d Debt
	err := row.Scan(&d.ID, &d.Name, &d.Entity, &d.OriginalAmount, &d.Balance, &d.Rate, &d.RateType, &d.Payment,
		&d.Insurance, &d.NextNumber, &d.TotalCuotas, &d.DueDay, &d.NextMonth)
	if errors.Is(err, sql.ErrNoRows) {
		return d, ErrNotFound
	}
	return d, err
}

func loadDebt(ctx context.Context, tx *sql.Tx, board, id int64) (Debt, error) {
	return scanDebt(tx.QueryRowContext(ctx, `SELECT `+debtColumns+` FROM debts WHERE id=? AND board_id=?`, id, board))
}

// onDebt runs fn in a transaction on the user's debt with that id and then brings its fixed expenses up to date.
func (s *Scope) onDebt(ctx context.Context, id int64, fn func(*sql.Tx, Debt) error) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	d, err := loadDebt(ctx, tx, s.board, id)
	if err != nil {
		return err
	}
	if err := fn(tx, d); err != nil {
		return err
	}
	if err := syncDebt(ctx, tx, s.board, id, fromMonth(monthOf(s.now()))); err != nil {
		return err
	}
	return s.afterWrite(tx.Commit())
}

// ListDebts returns every debt of the user; the totals count only the unpaid ones.
func (s *Scope) ListDebts(ctx context.Context) (DebtList, error) {
	out := DebtList{Debts: []Debt{}}
	rows, err := s.DB.QueryContext(ctx, `SELECT `+debtColumns+` FROM debts WHERE board_id=? ORDER BY id`, s.board)
	if err != nil {
		return out, fmt.Errorf("list debts: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		d, err := scanDebt(rows)
		if err != nil {
			return out, fmt.Errorf("list debts: %w", err)
		}
		if _, err := d.describe(); err != nil {
			return out, err
		}
		if !d.Paid {
			out.TotalBalance += d.Balance
			out.TotalOriginal += d.OriginalAmount
			out.TotalMonthly += d.NextPayment
		}
		out.Debts = append(out.Debts, d)
	}
	return out, rows.Err()
}

// GetDebt returns one debt with its schedule and history.
func (s *Scope) GetDebt(ctx context.Context, id int64) (*DebtDetail, error) {
	d, err := scanDebt(s.DB.QueryRowContext(ctx, `SELECT `+debtColumns+` FROM debts WHERE id=? AND board_id=?`, id, s.board))
	if err != nil {
		return nil, err
	}
	schedule, err := d.describe()
	if err != nil {
		return nil, err
	}
	out := &DebtDetail{Debt: d, Schedule: schedule, History: []DebtEntry{}}
	rows, err := s.DB.QueryContext(ctx, `SELECT id,kind,date,number,amount,interest,strategy,locked FROM debt_entries WHERE debt_id=? ORDER BY id DESC`, id)
	if err != nil {
		return nil, fmt.Errorf("debt history: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var e DebtEntry
		var locked bool
		if err := rows.Scan(&e.ID, &e.Kind, &e.Date, &e.Number, &e.Amount, &e.Interest, &e.Strategy, &locked); err != nil {
			return nil, fmt.Errorf("debt history: %w", err)
		}
		if len(out.History) == 0 {
			out.CanUndo = !locked
		}
		out.History = append(out.History, e)
	}
	return out, rows.Err()
}

// CreateDebt adds a debt and puts its cuota in the open months from the current one on.
func (s *Scope) CreateDebt(ctx context.Context, in DebtInput, today time.Time) (int64, error) {
	if err := in.validate(); err != nil {
		return 0, err
	}
	month, err := startMonth(in.NextMonth, today)
	if err != nil {
		return 0, err
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return 0, fmt.Errorf("create debt: %w", err)
	}
	defer tx.Rollback()
	res, err := tx.ExecContext(ctx, `INSERT INTO debts(board_id,name,entity,original_amount,balance,rate,rate_type,payment,insurance,next_number,total_installments,due_day,next_month)
		VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`, s.board, in.Name, in.Entity, in.OriginalAmount, in.Balance, in.Rate, in.RateType,
		in.Payment, in.Insurance, in.NextNumber, in.TotalCuotas, in.DueDay, month)
	if err != nil {
		return 0, fmt.Errorf("create debt: %w", err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return 0, fmt.Errorf("create debt: %w", err)
	}
	if err := syncDebt(ctx, tx, s.board, id, fromMonth(monthOf(today))); err != nil {
		return 0, err
	}
	return id, s.afterWrite(tx.Commit())
}

// UpdateDebt corrects a debt. If anything that drives the schedule changes, the new values are the starting point
// and the earlier history can no longer be undone.
func (s *Scope) UpdateDebt(ctx context.Context, id int64, in DebtInput) error {
	if err := in.validate(); err != nil {
		return err
	}
	return s.onDebt(ctx, id, func(tx *sql.Tx, old Debt) error {
		month := old.NextMonth
		if in.NextMonth != "" && in.NextMonth != old.NextMonth {
			chosen, err := startMonth(in.NextMonth, s.now())
			if err != nil {
				return err
			}
			var paid string
			if err := tx.QueryRowContext(ctx, `SELECT COALESCE(MAX(prev_next_month),'') FROM debt_entries WHERE debt_id=? AND kind='cuota'`, id).Scan(&paid); err != nil {
				return fmt.Errorf("update debt: %w", err)
			}
			if chosen <= paid {
				return invalid("la cuota de ese mes ya está pagada")
			}
			month = chosen
		}
		if _, err := tx.ExecContext(ctx, `UPDATE debts SET name=?,entity=?,original_amount=?,balance=?,rate=?,rate_type=?,payment=?,insurance=?,next_number=?,total_installments=?,due_day=?,next_month=?
			WHERE id=?`, in.Name, in.Entity, in.OriginalAmount, in.Balance, in.Rate, in.RateType, in.Payment,
			in.Insurance, in.NextNumber, in.TotalCuotas, in.DueDay, month, id); err != nil {
			return fmt.Errorf("update debt: %w", err)
		}
		if old.terms() == in.terms() && old.NextMonth == month {
			return nil
		}
		if _, err := tx.ExecContext(ctx, `UPDATE debt_entries SET locked=1 WHERE debt_id=?`, id); err != nil {
			return fmt.Errorf("lock debt history: %w", err)
		}
		return nil
	})
}

// DeleteDebt removes a debt, its history and its unpaid fixed expenses. Paid ones stay as ordinary fixed expenses.
func (s *Scope) DeleteDebt(ctx context.Context, id int64) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("delete debt: %w", err)
	}
	defer tx.Rollback()
	if _, err := loadDebt(ctx, tx, s.board, id); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM fixed_expenses WHERE debt_id=? AND status='Pendiente'`, id); err != nil {
		return fmt.Errorf("delete debt: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM debts WHERE id=?`, id); err != nil {
		return fmt.Errorf("delete debt: %w", err)
	}
	return s.afterWrite(tx.Commit())
}

// record stores the entry with the state before it, then moves the debt to its new state.
func record(ctx context.Context, tx *sql.Tx, before, after Debt, e DebtEntry) error {
	if _, err := tx.ExecContext(ctx, `INSERT INTO debt_entries(debt_id,kind,date,number,amount,interest,strategy,prev_balance,prev_payment,prev_next_number,prev_total,prev_next_month)
		VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, before.ID, e.Kind, e.Date, e.Number, e.Amount, e.Interest, e.Strategy,
		before.Balance, before.Payment, before.NextNumber, before.TotalCuotas, before.NextMonth); err != nil {
		return fmt.Errorf("record debt entry: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE debts SET balance=?,payment=?,next_number=?,total_installments=?,next_month=? WHERE id=?`,
		after.Balance, after.Payment, after.NextNumber, after.TotalCuotas, after.NextMonth, before.ID); err != nil {
		return fmt.Errorf("move debt: %w", err)
	}
	return nil
}

var errDebtPaid = fmt.Errorf("%w: la deuda ya está pagada", ErrConflict)

// PayInstallment registers the next cuota as paid today. number is the cuota the caller saw as next; a different
// one means it was already registered (a double click or another window).
func (s *Scope) PayInstallment(ctx context.Context, id int64, number int, today time.Time) error {
	return s.onDebt(ctx, id, func(tx *sql.Tx, d Debt) error {
		if !d.Paid && d.Balance > 0 && number != d.NextNumber {
			return fmt.Errorf("%w: esa cuota ya no es la siguiente; actualiza la página", ErrConflict)
		}
		return payNext(ctx, tx, d, today)
	})
}

func payNext(ctx context.Context, tx *sql.Tx, d Debt, today time.Time) error {
	rows, err := d.describe()
	if err != nil {
		return err
	}
	if len(rows) == 0 {
		return errDebtPaid
	}
	next := rows[0]
	after := d
	after.Balance, after.NextNumber, after.NextMonth = next.Balance, d.NextNumber+1, addMonth(d.NextMonth)
	// A schedule longer than the lender stated keeps its numbering valid.
	if after.Balance > 0 {
		after.TotalCuotas = max(d.TotalCuotas, after.NextNumber)
	}
	return record(ctx, tx, d, after, DebtEntry{
		Kind: "cuota", Date: today.Format(time.DateOnly), Number: next.Number, Amount: next.Payment, Interest: next.Interest,
	})
}

// PayExtra registers an abono extraordinario to capital.
func (s *Scope) PayExtra(ctx context.Context, id int64, amount int, date, strategy string) error {
	if _, err := time.Parse(time.DateOnly, date); err != nil {
		return invalid("fecha inválida")
	}
	if !inList(strategy, ReducePlazo, ReduceCuota) {
		return invalid("elige reducir plazo o reducir cuota")
	}
	return s.onDebt(ctx, id, func(tx *sql.Tx, d Debt) error {
		rows, err := d.describe()
		if err != nil {
			return err
		}
		if len(rows) == 0 {
			return errDebtPaid
		}
		if amount <= 0 || amount > d.Balance {
			return invalid("el abono debe ser mayor que cero y no superar el saldo")
		}
		after := d
		after.Balance -= amount
		if after.Balance > 0 {
			if strategy == ReduceCuota {
				after.Payment = loan.PaymentFor(after.Balance, d.Rate, d.RateType, len(rows)) + d.Insurance
				after.TotalCuotas = d.NextNumber + len(rows) - 1
			}
			left, err := loan.Schedule(after.terms())
			if err != nil {
				return invalid(err.Error())
			}
			after.TotalCuotas = left[len(left)-1].Number
		}
		return record(ctx, tx, d, after, DebtEntry{Kind: "abono", Date: date, Amount: amount, Strategy: strategy})
	})
}

// UndoDebtEntry removes the latest entry and restores the debt as it was before it.
func (s *Scope) UndoDebtEntry(ctx context.Context, id int64) error {
	return s.onDebt(ctx, id, func(tx *sql.Tx, d Debt) error {
		return s.undoLast(ctx, tx, d)
	})
}

func (s *Scope) undoLast(ctx context.Context, tx *sql.Tx, d Debt) error {
	var entry int64
	var locked bool
	var kind string
	err := tx.QueryRowContext(ctx, `SELECT id,kind,locked,prev_balance,prev_payment,prev_next_number,prev_total,prev_next_month
		FROM debt_entries WHERE debt_id=? ORDER BY id DESC LIMIT 1`, d.ID).
		Scan(&entry, &kind, &locked, &d.Balance, &d.Payment, &d.NextNumber, &d.TotalCuotas, &d.NextMonth)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && locked) {
		return fmt.Errorf("%w: no hay nada que deshacer", ErrConflict)
	}
	if err != nil {
		return fmt.Errorf("read last entry: %w", err)
	}
	if kind == "cuota" {
		var closed bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM fixed_expenses f JOIN months m ON m.id=f.month_id
			WHERE f.debt_id=? AND m.closed_at IS NOT NULL AND `+monthKey+`=?)`, d.ID, d.NextMonth).Scan(&closed); err != nil {
			return fmt.Errorf("check closed month: %w", err)
		}
		if closed {
			return fmt.Errorf("%w: ese pago está en un mes cerrado; reábrelo primero", ErrConflict)
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE debts SET balance=?,payment=?,next_number=?,total_installments=?,next_month=? WHERE id=?`,
		d.Balance, d.Payment, d.NextNumber, d.TotalCuotas, d.NextMonth, d.ID); err != nil {
		return fmt.Errorf("restore debt: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM debt_entries WHERE id=?`, entry); err != nil {
		return fmt.Errorf("delete entry: %w", err)
	}
	return nil
}
