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

// ensureOpen returns ErrConflict when the month exists and is closed. A missing month is not an error here:
// the caller's own statement reports it.
func (s *Store) ensureOpen(monthID int64) error {
	var closed bool
	err := s.DB.QueryRow(`SELECT closed_at IS NOT NULL FROM months WHERE id=?`, monthID).Scan(&closed)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if closed {
		return fmt.Errorf("%w: el mes está cerrado; reábrelo para editarlo", ErrConflict)
	}
	return nil
}

// ensureWritable checks that the month owning a row is open. For a new row (id 0) the month is monthID;
// otherwise it is the month of the stored row. table is always one of the package's own table names.
func (s *Store) ensureWritable(table string, id, monthID int64) error {
	if id == 0 {
		return s.ensureOpen(monthID)
	}
	var closed bool
	err := s.DB.QueryRow(`SELECT m.closed_at IS NOT NULL FROM months m JOIN `+table+` t ON t.month_id=m.id WHERE t.id=?`, id).Scan(&closed)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if closed {
		return fmt.Errorf("%w: el mes está cerrado; reábrelo para editarlo", ErrConflict)
	}
	return nil
}

type execer interface {
	Exec(query string, args ...any) (sql.Result, error)
	QueryRow(query string, args ...any) *sql.Row
}

// applyCarryTo adds the "Saldo del mes anterior" income to the month (year, month) when the calendar
// month before it was closed sending its Saldo to the next month. It does nothing otherwise.
func applyCarryTo(q execer, monthID int64, year, month int) error {
	py, pm := year, month-1
	if pm == 0 {
		py, pm = year-1, 12
	}
	var prevID int64
	var snapshot string
	err := q.QueryRow(`SELECT id,close_snapshot FROM months WHERE year=? AND month=? AND closed_at IS NOT NULL AND close_destination=?`,
		py, pm, DestSiguiente).Scan(&prevID, &snapshot)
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
// is going to it).
func (s *Store) CloseMonth(ctx context.Context, id int64, destination string) error {
	if destination != DestAhorro && destination != DestSiguiente {
		return fmt.Errorf("%w: destino desconocido %q", ErrInvalid, destination)
	}
	d, err := s.GetMonth(id)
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
		AhorroBase: d.Month.SavingsBase, AhorroCierre: d.Month.SavingsBase, AhorroMeta: d.SavingsGoal,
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

	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("close month: %w", err)
	}
	defer tx.Rollback()
	if destination == DestSiguiente {
		ny, nm := nextMonth(d.Month.Year, d.Month.Month)
		var nextID int64
		var nextClosed bool
		err := tx.QueryRowContext(ctx, `SELECT id,closed_at IS NOT NULL FROM months WHERE year=? AND month=?`, ny, nm).Scan(&nextID, &nextClosed)
		switch {
		case errors.Is(err, sql.ErrNoRows):
			// The carry is applied when the next month is created.
		case err != nil:
			return fmt.Errorf("close month: %w", err)
		case nextClosed:
			return fmt.Errorf("%w: el mes siguiente ya está cerrado", ErrConflict)
		default:
			if err := insertCarry(tx, nextID, id, saldo); err != nil {
				return fmt.Errorf("close month: %w", err)
			}
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE months SET closed_at=datetime('now'), close_destination=?, close_snapshot=? WHERE id=?`,
		destination, string(snapshot), id); err != nil {
		return fmt.Errorf("close month: %w", err)
	}
	return tx.Commit()
}

// ReopenMonth undoes CloseMonth. If the Saldo went to the next month, the carried income is removed, which
// is only allowed while that month is open and the income is as it was created (same amount, still Recibido).
func (s *Store) ReopenMonth(ctx context.Context, id int64) error {
	d, err := s.GetMonth(id)
	if err != nil {
		return err
	}
	if d.Month.ClosedAt == "" || d.Report == nil {
		return fmt.Errorf("%w: el mes no está cerrado", ErrConflict)
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("reopen month: %w", err)
	}
	defer tx.Rollback()
	if d.Report.Destination == DestSiguiente {
		ny, nm := nextMonth(d.Month.Year, d.Month.Month)
		var nextID int64
		var nextClosed bool
		err := tx.QueryRowContext(ctx, `SELECT id,closed_at IS NOT NULL FROM months WHERE year=? AND month=?`, ny, nm).Scan(&nextID, &nextClosed)
		switch {
		case errors.Is(err, sql.ErrNoRows):
		case err != nil:
			return fmt.Errorf("reopen month: %w", err)
		case nextClosed:
			return fmt.Errorf("%w: el mes siguiente está cerrado", ErrConflict)
		default:
			var carryID int64
			var amount int
			var status string
			err := tx.QueryRowContext(ctx, `SELECT id,amount,status FROM incomes WHERE month_id=? AND carry_from_month_id=?`, nextID, id).Scan(&carryID, &amount, &status)
			switch {
			case errors.Is(err, sql.ErrNoRows):
			case err != nil:
				return fmt.Errorf("reopen month: %w", err)
			case amount != d.Report.Summary.SaldoMes || status != "Recibido":
				return fmt.Errorf("%w: el ingreso %q del mes siguiente fue modificado", ErrConflict, CarrySource)
			default:
				if _, err := tx.ExecContext(ctx, `DELETE FROM incomes WHERE id=?`, carryID); err != nil {
					return fmt.Errorf("reopen month: %w", err)
				}
			}
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE months SET closed_at=NULL, close_destination=NULL, close_snapshot=NULL WHERE id=?`, id); err != nil {
		return fmt.Errorf("reopen month: %w", err)
	}
	return tx.Commit()
}
