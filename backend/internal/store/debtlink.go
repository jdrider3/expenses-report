package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

// DebtCategory is the category of the fixed expenses that are debt cuotas.
const DebtCategory = "Deudas"

// monthKey is a month of the table aliased m in the form of debts.next_month.
const monthKey = `printf('%04d-%02d',m.year,m.month)`

// fromMonth lets a debt gain rows in the given month and later ones: earlier months may already hold the cuota as the
// person typed it by hand.
func fromMonth(first string) func(string) bool {
	return func(month string) bool { return month >= first }
}

type cuota struct {
	amount int
	status string
}

type linkedMonth struct {
	id      int64
	month   string
	expense sql.NullInt64
	status  sql.NullString
}

// cuotasByMonth is what the debt's fixed expense of each month should say: the registered payments and, after them,
// the remaining schedule.
func cuotasByMonth(ctx context.Context, tx *sql.Tx, d Debt) (map[string]cuota, error) {
	rows, err := d.describe()
	if err != nil {
		return nil, err
	}
	out := map[string]cuota{}
	for _, r := range rows {
		out[r.Date[:len(monthLayout)]] = cuota{r.Payment, "Pendiente"}
	}
	paid, err := tx.QueryContext(ctx, `SELECT prev_next_month,amount FROM debt_entries WHERE debt_id=? AND kind='cuota'`, d.ID)
	if err != nil {
		return nil, fmt.Errorf("paid cuotas: %w", err)
	}
	defer paid.Close()
	for paid.Next() {
		var month string
		c := cuota{status: "Pagado"}
		if err := paid.Scan(&month, &c.amount); err != nil {
			return nil, fmt.Errorf("paid cuotas: %w", err)
		}
		out[month] = c
	}
	return out, paid.Err()
}

func openMonths(ctx context.Context, tx *sql.Tx, board, debt int64) ([]linkedMonth, error) {
	rows, err := tx.QueryContext(ctx, `SELECT m.id,`+monthKey+`,f.id,f.status FROM months m
		LEFT JOIN fixed_expenses f ON f.month_id=m.id AND f.debt_id=? WHERE m.board_id=? AND m.closed_at IS NULL`, debt, board)
	if err != nil {
		return nil, fmt.Errorf("open months: %w", err)
	}
	defer rows.Close()
	var out []linkedMonth
	for rows.Next() {
		var m linkedMonth
		if err := rows.Scan(&m.id, &m.month, &m.expense, &m.status); err != nil {
			return nil, fmt.Errorf("open months: %w", err)
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

// syncDebt makes the debt's fixed expenses in the open months say what the debt says. Closed months never change, a
// paid row keeps what it was paid with, and a month only gains a row when mayAdd says so.
func syncDebt(ctx context.Context, tx *sql.Tx, board, id int64, mayAdd func(month string) bool) error {
	d, err := loadDebt(ctx, tx, board, id)
	if err != nil {
		return err
	}
	cuotas, err := cuotasByMonth(ctx, tx, d)
	if err != nil {
		return err
	}
	months, err := openMonths(ctx, tx, board, id)
	if err != nil {
		return err
	}
	for _, m := range months {
		c, due := cuotas[m.month]
		date := dueDate(m.month, 0, d.DueDay)
		switch {
		case !m.expense.Valid && due && mayAdd(m.month):
			_, err = tx.ExecContext(ctx, `INSERT INTO fixed_expenses(month_id,debt_id,category,concept,due_date,amount,status) VALUES(?,?,?,?,?,?,?)`,
				m.id, id, DebtCategory, d.Name, date, c.amount, c.status)
		case m.expense.Valid && !due:
			_, err = tx.ExecContext(ctx, `DELETE FROM fixed_expenses WHERE id=?`, m.expense.Int64)
		case m.expense.Valid && (c.status != "Pagado" || m.status.String != "Pagado"):
			_, err = tx.ExecContext(ctx, `UPDATE fixed_expenses SET concept=?,due_date=?,amount=?,status=? WHERE id=?`,
				d.Name, date, c.amount, c.status, m.expense.Int64)
		}
		if err != nil {
			return fmt.Errorf("sync debt %d: %w", id, err)
		}
	}
	return nil
}

// syncDebts runs syncDebt on the debts that query selects as (id, board_id).
func syncDebts(ctx context.Context, tx *sql.Tx, mayAdd func(string) bool, query string, args ...any) error {
	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		return fmt.Errorf("list debts to sync: %w", err)
	}
	defer rows.Close()
	var debts [][2]int64
	for rows.Next() {
		var id, board int64
		if err := rows.Scan(&id, &board); err != nil {
			return fmt.Errorf("list debts to sync: %w", err)
		}
		debts = append(debts, [2]int64{id, board})
	}
	if err := errors.Join(rows.Err(), rows.Close()); err != nil {
		return fmt.Errorf("list debts to sync: %w", err)
	}
	for _, d := range debts {
		if err := syncDebt(ctx, tx, d[1], d[0], mayAdd); err != nil {
			return err
		}
	}
	return nil
}

const boardDebts = `SELECT id,board_id FROM debts WHERE board_id=?`

// SyncDebts links every debt to the open months from the current one on. It is safe to run again; the server runs it
// at start so that debts from before they were linked show up.
func (s *Store) SyncDebts(ctx context.Context) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("sync debts: %w", err)
	}
	defer tx.Rollback()
	if err := syncDebts(ctx, tx, fromMonth(monthOf(s.now())), `SELECT id,board_id FROM debts`); err != nil {
		return err
	}
	return tx.Commit()
}

// setCuotaStatus is a status change on a debt's fixed expense: paying it registers the debt's next cuota and setting it
// back to Pendiente undoes that payment.
func (s *Scope) setCuotaStatus(ctx context.Context, tx *sql.Tx, debt int64, month, from, to string) error {
	if to == "N/A" {
		return invalid("la cuota de una deuda no se puede marcar como N/A")
	}
	if from == to {
		return nil
	}
	d, err := loadDebt(ctx, tx, s.board, debt)
	if err != nil {
		return err
	}
	if to == "Pagado" {
		if month != d.NextMonth {
			return fmt.Errorf("%w: primero paga la cuota de %s", ErrConflict, labelOf(d.NextMonth))
		}
		err = payNext(ctx, tx, d, s.now().In(bogota))
	} else {
		var latest bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM debt_entries WHERE kind='cuota' AND prev_next_month=?1
			AND id=(SELECT MAX(id) FROM debt_entries WHERE debt_id=?2))`, month, debt).Scan(&latest); err != nil {
			return fmt.Errorf("read last entry: %w", err)
		}
		if !latest {
			return fmt.Errorf("%w: solo se puede deshacer el último pago de la deuda", ErrConflict)
		}
		err = s.undoLast(ctx, tx, d)
	}
	if err != nil {
		return err
	}
	return syncDebt(ctx, tx, s.board, debt, fromMonth(monthOf(s.now())))
}
