package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

// nextMonth is the calendar month that follows (year, month).
func nextMonth(year, month int) (int, int) {
	if month == 12 {
		return year + 1, 1
	}
	return year, month + 1
}

var errClosed = fmt.Errorf("%w: el mes está cerrado; reábrelo para editarlo", ErrConflict)

// ensureOpen returns ErrNotFound when the month does not exist or belongs to another user, and ErrConflict
// when it is closed.
func ensureOpen(q execer, board, monthID int64) error {
	var closed bool
	err := q.QueryRow(`SELECT closed_at IS NOT NULL FROM months WHERE id=? AND board_id=?`, monthID, board).Scan(&closed)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if closed {
		return errClosed
	}
	return nil
}

// ensureWritable checks that the month owning a row is open. For a new row (id 0) the month is monthID;
// otherwise it is the month of the stored row. table is only ever one of the package's own table-name
// constants (never user input), so concatenating it is safe.
func ensureWritable(q execer, board int64, table string, id, monthID int64) error {
	if id == 0 {
		return ensureOpen(q, board, monthID)
	}
	var closed bool
	err := q.QueryRow(`SELECT m.closed_at IS NOT NULL FROM months m JOIN `+table+` t ON t.month_id=m.id WHERE t.id=? AND m.board_id=?`, id, board).Scan(&closed)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if closed {
		return errClosed
	}
	return nil
}

// inOpenMonth runs fn in a transaction after checking that the month it writes to is open (see ensureWritable;
// table "" with rowID 0 checks monthID itself). Check and write share the transaction, and the single SQLite
// connection serializes it with CloseMonth, so a month cannot be closed in between.
func (s *Scope) inOpenMonth(table string, rowID, monthID int64, fn func(tx *sql.Tx) error) error {
	tx, err := s.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := ensureWritable(tx, s.board, table, rowID, monthID); err != nil {
		return err
	}
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit()
}

// nextMonthOf looks up the calendar month after m. found is false when it does not exist yet.
func nextMonthOf(ctx context.Context, tx *sql.Tx, board int64, m Month) (id int64, closed, found bool, err error) {
	ny, nm := nextMonth(m.Year, m.Month)
	err = tx.QueryRowContext(ctx, `SELECT id,closed_at IS NOT NULL FROM months WHERE board_id=? AND year=? AND month=?`, board, ny, nm).Scan(&id, &closed)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, false, false, nil
	}
	return id, closed, err == nil, err
}

type execer interface {
	Exec(query string, args ...any) (sql.Result, error)
	QueryRow(query string, args ...any) *sql.Row
}

// applyCarryTo adds the "Saldo del mes anterior" income to the month (year, month) when the calendar
// month before it was closed sending its Saldo to the next month. It does nothing otherwise.
func applyCarryTo(q execer, board, monthID int64, year, month int) error {
	py, pm := year, month-1
	if pm == 0 {
		py, pm = year-1, 12
	}
	var prevID int64
	var snapshot string
	err := q.QueryRow(`SELECT id,close_snapshot FROM months WHERE board_id=? AND year=? AND month=? AND closed_at IS NOT NULL AND close_destination=?`,
		board, py, pm, DestSiguiente).Scan(&prevID, &snapshot)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	var r CloseReport
	if err := json.Unmarshal([]byte(snapshot), &r); err != nil {
		return fmt.Errorf("read close report: %w", err)
	}
	return insertCarry(q, monthID, prevID, r.Summary.SaldoMes)
}

func insertCarry(q execer, monthID, fromMonthID int64, amount int) error {
	if amount == 0 {
		return nil
	}
	_, err := q.Exec(`INSERT INTO incomes(month_id,template_id,source,amount,status,carry_from_month_id) VALUES(?,NULL,?,?,'Recibido',?)`,
		monthID, CarrySource, amount, fromMonthID)
	return err
}

// CloseMonth closes the month: it checks the preconditions, stores the report and sends the whole final
// Saldo to destination (DestAhorro or DestSiguiente). A closed month is read-only until ReopenMonth.
//
// It fails with ErrInvalid while any fixed expense is Pendiente, or when DestAhorro is chosen with a Saldo that is
// not positive, and with ErrConflict when the month is already closed or the next month is closed (and the Saldo
// is going to it). Everything, including reading the month, happens in one transaction: with the single SQLite
// connection no write can slip in between the checks and the close.
func (s *Scope) CloseMonth(ctx context.Context, id int64, destination string) error {
	if destination != DestAhorro && destination != DestSiguiente {
		return fmt.Errorf("%w: destino desconocido %q", ErrInvalid, destination)
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("close month: %w", err)
	}
	defer tx.Rollback()
	d, err := getMonth(tx, s.board, id)
	if err != nil {
		return err
	}
	if d.Month.ClosedAt != "" {
		return fmt.Errorf("%w: el mes ya está cerrado", ErrConflict)
	}
	var open []string
	for _, f := range d.Fixed {
		if f.Status == "Pendiente" {
			open = append(open, f.Concept)
		}
	}
	if len(open) > 0 {
		return fmt.Errorf("%w: hay gastos fijos pendientes: %s", ErrInvalid, strings.Join(open, ", "))
	}
	saldo := d.Summary.SaldoMes
	if destination == DestAhorro && saldo <= 0 {
		return fmt.Errorf("%w: solo se puede enviar a Ahorro un saldo positivo", ErrInvalid)
	}
	report := CloseReport{
		Summary: d.Summary, Destination: destination,
		AhorroBase: d.Summary.AhorroFijo, AhorroCierre: d.Summary.AhorroFijo, AhorroMeta: d.SavingsGoal,
		PendingIncomes: []string{},
	}
	if destination == DestAhorro {
		report.AhorroCierre += saldo
	}
	for _, in := range d.Incomes {
		if in.Status == "Pendiente" {
			report.PendingIncomes = append(report.PendingIncomes, in.Source)
		}
	}
	snapshot, err := json.Marshal(report)
	if err != nil {
		return fmt.Errorf("close month: %w", err)
	}

	if destination == DestSiguiente {
		// If the next month does not exist yet, the carry is applied when it is created.
		nextID, nextClosed, found, err := nextMonthOf(ctx, tx, s.board, d.Month)
		if err != nil {
			return fmt.Errorf("close month: %w", err)
		}
		if found {
			if nextClosed {
				return fmt.Errorf("%w: el mes siguiente ya está cerrado", ErrConflict)
			}
			if err := insertCarry(tx, nextID, id, saldo); err != nil {
				return fmt.Errorf("close month: %w", err)
			}
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE months SET closed_at=datetime('now'), close_destination=?, close_snapshot=? WHERE id=?`,
		destination, string(snapshot), id); err != nil {
		return fmt.Errorf("close month: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("close month: %w", err)
	}
	s.wakeUp()
	return nil
}

// ReopenMonth undoes CloseMonth. If the Saldo went to the next month, the carried income is removed, which
// is only allowed while that month is open and the income is as it was created (same amount, still Recibido).
func (s *Scope) ReopenMonth(ctx context.Context, id int64) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("reopen month: %w", err)
	}
	defer tx.Rollback()
	d, err := getMonth(tx, s.board, id)
	if err != nil {
		return err
	}
	if d.Month.ClosedAt == "" || d.Report == nil {
		return fmt.Errorf("%w: el mes no está cerrado", ErrConflict)
	}
	if d.Report.Destination == DestSiguiente {
		nextID, nextClosed, found, err := nextMonthOf(ctx, tx, s.board, d.Month)
		if err != nil {
			return fmt.Errorf("reopen month: %w", err)
		}
		if found {
			if nextClosed {
				return fmt.Errorf("%w: el mes siguiente está cerrado", ErrConflict)
			}
			if err := removeCarry(ctx, tx, nextID, id, d.Report.Summary.SaldoMes); err != nil {
				return err
			}
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE months SET closed_at=NULL, close_destination=NULL, close_snapshot=NULL WHERE id=?`, id); err != nil {
		return fmt.Errorf("reopen month: %w", err)
	}
	if err := syncDebts(ctx, tx, fromMonth(monthOf(s.now())), boardDebts, s.board); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("reopen month: %w", err)
	}
	s.wakeUp()
	return nil
}

// removeCarry deletes the income that month fromID carried into nextID, unless it was modified.
func removeCarry(ctx context.Context, tx *sql.Tx, nextID, fromID int64, saldo int) error {
	var carryID int64
	var amount int
	var status string
	err := tx.QueryRowContext(ctx, `SELECT id,amount,status FROM incomes WHERE month_id=? AND carry_from_month_id=?`, nextID, fromID).Scan(&carryID, &amount, &status)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		return nil
	case err != nil:
		return fmt.Errorf("reopen month: %w", err)
	case amount != saldo || status != "Recibido":
		return fmt.Errorf("%w: el ingreso %q del mes siguiente fue modificado", ErrConflict, CarrySource)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM incomes WHERE id=?`, carryID); err != nil {
		return fmt.Errorf("reopen month: %w", err)
	}
	return nil
}
