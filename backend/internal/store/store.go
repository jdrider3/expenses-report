package store

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"time"

	"finanzas/internal/summary"
)

var ErrNotFound = errors.New("not found")
var ErrInvalid = errors.New("invalid input")

// ErrConflict means the request is valid but not allowed in the current state (for example, a closed month).
var ErrConflict = errors.New("conflict")

type Store struct {
	DB *sql.DB
	// Now is the clock used for session expiry; tests replace it. Nil means time.Now.
	Now     func() time.Time
	wakeups chan struct{}
}

func New(d *sql.DB) *Store { return &Store{DB: d, wakeups: make(chan struct{}, 1)} }

// Wake receives a signal when a board is shared or a month is closed or reopened. It is sent for any grantee and never
// blocks, so sharing takes the same time whether or not the person has an account.
func (s *Store) Wake() <-chan struct{} { return s.wakeups }

func (s *Store) wakeUp() {
	select {
	case s.wakeups <- struct{}{}:
	default:
	}
}

type env struct {
	clock func() time.Time
	wake  func()
}

func (s *Store) env() env { return env{clock: s.now, wake: s.wakeUp} }

func (e env) now() time.Time { return nowFrom(e.clock) }

func (e env) wakeUp() {
	if e.wake != nil {
		e.wake()
	}
}

func (e env) afterWrite(err error) error {
	if err == nil {
		e.wakeUp()
	}
	return err
}

func nowFrom(clock func() time.Time) time.Time {
	if clock != nil {
		return clock()
	}
	return time.Now()
}

// Ping reports whether the database answers.
func (s *Store) Ping(ctx context.Context) error { return s.DB.PingContext(ctx) }

// Scope is one board's financial data (months, entries, plantillas, settings, debts). Every query it runs is filtered
// by the board, and a row of another board behaves as if it did not exist (ErrNotFound). The only way to get one is
// Account.Board, which checks that the signed-in user owns the board or it is shared with them.
type Scope struct {
	// ReadOnly marks a board shared for viewing only.
	ReadOnly bool
	DB       *sql.DB
	board    int64
	env
}

func inList(v string, allowed ...string) bool {
	for _, a := range allowed {
		if v == a {
			return true
		}
	}
	return false
}

func checkRows(res sql.Result, err error) error {
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func daysIn(year, month int) int {
	switch month {
	case 4, 6, 9, 11:
		return 30
	case 2:
		if year%4 == 0 && (year%100 != 0 || year%400 == 0) {
			return 29
		}
		return 28
	}
	return 31
}

// ---------- Months ----------

func (s *Scope) ListMonths() ([]Month, error) {
	rows, err := s.DB.Query(`SELECT id,year,month,savings_base,COALESCE(closed_at,'') FROM months WHERE board_id=? ORDER BY year DESC, month DESC`, s.board)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Month{}
	for rows.Next() {
		var m Month
		if err := rows.Scan(&m.ID, &m.Year, &m.Month, &m.SavingsBase, &m.ClosedAt); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (s *Scope) DeleteMonth(id int64) error {
	return s.inOpenMonth("", 0, id, func(tx *sql.Tx) error {
		return checkRows(tx.Exec(`DELETE FROM months WHERE id=? AND board_id=?`, id, s.board))
	})
}

// CreateMonth creates a month from the active templates. If copyPrevious is set,
// amounts come from the most recent earlier month (matched by template id).
// fund is the budget for Gastos del día a día: Quincenal creates two contributions, Mensual one.
// The contributions are set here and never edited afterwards.
func (s *Scope) CreateMonth(year, month int, copyPrevious bool, fund FundSettings) (int64, error) {
	return s.CreateMonthWithSavings(context.Background(), year, month, copyPrevious, fund, nil)
}

// SetSavings changes the fixed Ahorro and the savings goal of an open month; a nil amount is left as it is.
func (s *Scope) SetSavings(ctx context.Context, month int64, base, goal *int) error {
	if (base != nil && *base < 0) || (goal != nil && *goal < 0) {
		return fmt.Errorf("%w: el ahorro fijo y la meta no pueden ser negativos", ErrInvalid)
	}
	return s.inOpenMonth("", 0, month, func(tx *sql.Tx) error {
		if err := checkRows(tx.ExecContext(ctx, `UPDATE months SET savings_base=COALESCE(?,savings_base), savings_goal=COALESCE(?,savings_goal) WHERE id=? AND board_id=?`,
			base, goal, month, s.board)); err != nil {
			return err
		}
		if base == nil {
			return nil
		}
		return savingsFit(tx, s.board, month)
	})
}

// CreateMonthWithSavings is CreateMonth with the month's fixed Ahorro. A nil savingsBase uses the default from the
// savings plantilla. The month's savings goal always starts as the plantilla's; both can be changed while it is open.
func (s *Scope) CreateMonthWithSavings(ctx context.Context, year, month int, copyPrevious bool, fund FundSettings, savingsBase *int) (int64, error) {
	if month < 1 || month > 12 || year < 2000 || year > 2100 {
		return 0, ErrInvalid
	}
	if savingsBase != nil && *savingsBase < 0 {
		return 0, fmt.Errorf("%w: el ahorro fijo no puede ser negativo", ErrInvalid)
	}
	fund, err := fund.normalized()
	if err != nil {
		return 0, err
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()

	var base, goal int
	if err := tx.QueryRowContext(ctx, `SELECT default_base,goal FROM savings_settings WHERE board_id=?`, s.board).Scan(&base, &goal); err != nil && !errors.Is(err, sql.ErrNoRows) {
		return 0, fmt.Errorf("read savings default: %w", err)
	}
	if savingsBase != nil {
		base = *savingsBase
	}
	res, err := tx.ExecContext(ctx, `INSERT INTO months(board_id,year,month,savings_base,savings_goal) VALUES(?,?,?,?,?)`, s.board, year, month, base, goal)
	if err != nil {
		return 0, fmt.Errorf("%w: el mes ya existe", ErrInvalid)
	}
	id, _ := res.LastInsertId()

	var prevID sql.NullInt64
	if copyPrevious {
		_ = tx.QueryRowContext(ctx, `SELECT id FROM months WHERE board_id=? AND (year,month) < (?,?) ORDER BY year DESC, month DESC LIMIT 1`, s.board, year, month).Scan(&prevID)
	}

	// fixed expenses
	trows, err := tx.QueryContext(ctx, `SELECT id,category,concept,due_day,default_amount FROM fixed_templates WHERE board_id=? AND active=1 ORDER BY sort_order,id`, s.board)
	if err != nil {
		return 0, err
	}
	type fixedTpl struct {
		id           int64
		cat, concept string
		day, amount  int
	}
	var fts []fixedTpl
	for trows.Next() {
		var t fixedTpl
		if err := trows.Scan(&t.id, &t.cat, &t.concept, &t.day, &t.amount); err != nil {
			trows.Close()
			return 0, err
		}
		fts = append(fts, t)
	}
	trows.Close()
	for _, t := range fts {
		amount := t.amount
		if prevID.Valid {
			var a int
			if tx.QueryRowContext(ctx, `SELECT amount FROM fixed_expenses WHERE month_id=? AND template_id=?`, prevID.Int64, t.id).Scan(&a) == nil {
				amount = a
			}
		}
		day := t.day
		if dm := daysIn(year, month); day > dm {
			day = dm
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO fixed_expenses(month_id,template_id,category,concept,due_date,amount,status) VALUES(?,?,?,?,?,?, 'Pendiente')`,
			id, t.id, t.cat, t.concept, fmt.Sprintf("%04d-%02d-%02d", year, month, day), amount); err != nil {
			return 0, err
		}
	}

	// incomes
	irows, err := tx.QueryContext(ctx, `SELECT id,source,default_amount FROM income_templates WHERE board_id=? AND active=1 ORDER BY sort_order,id`, s.board)
	if err != nil {
		return 0, err
	}
	type incomeTpl struct {
		id     int64
		source string
		amount int
	}
	var its []incomeTpl
	for irows.Next() {
		var t incomeTpl
		if err := irows.Scan(&t.id, &t.source, &t.amount); err != nil {
			irows.Close()
			return 0, err
		}
		its = append(its, t)
	}
	irows.Close()
	for _, t := range its {
		amount := t.amount
		if prevID.Valid {
			var a int
			if tx.QueryRowContext(ctx, `SELECT amount FROM incomes WHERE month_id=? AND template_id=?`, prevID.Int64, t.id).Scan(&a) == nil {
				amount = a
			}
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO incomes(month_id,template_id,source,amount,status) VALUES(?,?,?,?, 'Pendiente')`,
			id, t.id, t.source, amount); err != nil {
			return 0, err
		}
	}

	if err := syncDebts(ctx, tx, func(m string) bool { return m == fmt.Sprintf("%04d-%02d", year, month) }, boardDebts, s.board); err != nil {
		return 0, err
	}

	// Saldo carried over from a closed previous month.
	if err := applyCarryTo(tx, s.board, id, year, month); err != nil {
		return 0, err
	}

	// fund contributions
	amounts := [2]int{fund.Aporte1, fund.Aporte2}
	count := 2
	if fund.Frequency == Mensual {
		count = 1
	}
	for q := 1; q <= count; q++ {
		if _, err := tx.ExecContext(ctx, `INSERT INTO fund_contributions(month_id,quincena,amount) VALUES(?,?,?)`, id, q, amounts[q-1]); err != nil {
			return 0, err
		}
	}
	if err := savingsFit(tx, s.board, id); err != nil {
		return 0, err
	}
	return id, s.afterWrite(tx.Commit())
}

// savingsFit refuses a fixed Ahorro that the month's income could never cover together with its fixed expenses and the
// budget for Gastos del día a día: there is a ceiling, and the message gives the numbers behind it.
func savingsFit(q queryer, board, month int64) error {
	d, err := getMonth(q, board, month)
	if err != nil {
		return err
	}
	if s := d.Summary; s.AhorroPlaneado > s.AhorroMaximo {
		return fmt.Errorf("%w: el ahorro fijo no puede superar %s, lo que queda de los ingresos (%s) después de los gastos fijos (%s) y del presupuesto para Gastos del día a día (%s). Baja el ahorro fijo (también el del Plan Mensual) o agrega ingresos",
			ErrInvalid, pesos(s.AhorroMaximo), pesos(s.IngresosEsperados), pesos(s.GastosFijos), pesos(s.PresupuestoFondo))
	}
	return nil
}

// pesos writes an amount the way the app shows it: $ 3.573.400.
func pesos(n int) string {
	digits, sign := strconv.Itoa(n), ""
	if n < 0 {
		sign, digits = "-", digits[1:]
	}
	for i := len(digits) - 3; i > 0; i -= 3 {
		digits = digits[:i] + "." + digits[i:]
	}
	return sign + "$ " + digits
}

func (s *Scope) GetMonth(id int64) (*MonthDetail, error) { return getMonth(s.DB, s.board, id) }

// queryer is satisfied by *sql.DB and *sql.Tx, so a month can be read inside a transaction.
type queryer interface {
	Query(query string, args ...any) (*sql.Rows, error)
	QueryRow(query string, args ...any) *sql.Row
}

func getMonth(q queryer, board, id int64) (*MonthDetail, error) {
	d := &MonthDetail{Fixed: []FixedExpense{}, Incomes: []Income{}, Contributions: []Contribution{}, Variable: []VariableExpense{}}
	var snapshot string
	if err := q.QueryRow(`SELECT id,year,month,savings_base,savings_goal,COALESCE(closed_at,''),COALESCE(close_snapshot,'') FROM months WHERE id=? AND board_id=?`, id, board).
		Scan(&d.Month.ID, &d.Month.Year, &d.Month.Month, &d.Month.SavingsBase, &d.SavingsGoal, &d.Month.ClosedAt, &snapshot); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	if snapshot != "" {
		d.Report = &CloseReport{}
		if err := json.Unmarshal([]byte(snapshot), d.Report); err != nil {
			return nil, fmt.Errorf("read close report: %w", err)
		}
	}
	var sumFixed, sumInc []summary.Item
	var sumContrib, sumVar []int

	rows, err := q.Query(`SELECT id,month_id,category,concept,due_date,amount,status,COALESCE(debt_id,0) FROM fixed_expenses WHERE month_id=? ORDER BY due_date,id`, id)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var e FixedExpense
		if err := rows.Scan(&e.ID, &e.MonthID, &e.Category, &e.Concept, &e.DueDate, &e.Amount, &e.Status, &e.DebtID); err != nil {
			rows.Close()
			return nil, err
		}
		d.Fixed = append(d.Fixed, e)
		sumFixed = append(sumFixed, summary.Item{Amount: e.Amount, Status: e.Status})
	}
	rows.Close()

	rows, err = q.Query(`SELECT id,month_id,source,amount,status,carry_from_month_id IS NOT NULL FROM incomes WHERE month_id=? ORDER BY id`, id)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var e Income
		if err := rows.Scan(&e.ID, &e.MonthID, &e.Source, &e.Amount, &e.Status, &e.Carry); err != nil {
			rows.Close()
			return nil, err
		}
		d.Incomes = append(d.Incomes, e)
		sumInc = append(sumInc, summary.Item{Amount: e.Amount, Status: e.Status})
	}
	rows.Close()

	rows, err = q.Query(`SELECT id,month_id,quincena,amount FROM fund_contributions WHERE month_id=? ORDER BY quincena`, id)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var e Contribution
		if err := rows.Scan(&e.ID, &e.MonthID, &e.Quincena, &e.Amount); err != nil {
			rows.Close()
			return nil, err
		}
		d.Contributions = append(d.Contributions, e)
		sumContrib = append(sumContrib, e.Amount)
	}
	rows.Close()

	rows, err = q.Query(`SELECT id,month_id,date,concept,category,amount FROM variable_expenses WHERE month_id=? ORDER BY date,id`, id)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var e VariableExpense
		if err := rows.Scan(&e.ID, &e.MonthID, &e.Date, &e.Concept, &e.Category, &e.Amount); err != nil {
			rows.Close()
			return nil, err
		}
		d.Variable = append(d.Variable, e)
		sumVar = append(sumVar, e.Amount)
	}
	rows.Close()

	d.Summary = summary.Calculate(sumInc, sumFixed, sumContrib, sumVar, d.Month.SavingsBase, d.SavingsGoal)
	// A closed month keeps the numbers it was closed with, also when the way of calculating them has changed since.
	if d.Report != nil {
		d.Summary = d.Report.withSavings()
	}
	return d, nil
}

// withSavings is the report's summary. A report written before the fixed Ahorro came off the Saldo has none of the savings
// fields: its Saldo never had the Ahorro taken off, so the fixed Ahorro and the goal it was closed with (kept beside the
// summary) plus that Saldo give the same progress the panel shows for any month.
func (r *CloseReport) withSavings() summary.Summary {
	s := r.Summary
	if s.AhorroPlaneado != 0 || s.AhorroFijo != 0 || s.MetaAhorro != 0 || (r.AhorroBase == 0 && r.AhorroMeta == 0) {
		return s
	}
	s.AhorroFijo, s.AhorroPlaneado, s.MetaAhorro = r.AhorroBase, r.AhorroBase, r.AhorroMeta
	s.AhorroPosible = max(0, s.AhorroFijo+s.SaldoMes)
	if s.MetaAhorro > 0 {
		s.PorcentajeMeta = (100*s.AhorroPosible + s.MetaAhorro/2) / s.MetaAhorro
	}
	return s
}

// ---------- Fixed expenses ----------

func (s *Scope) SaveFixed(e *FixedExpense) error {
	if e.Concept == "" || e.DueDate == "" || !inList(e.Status, "Pendiente", "Pagado", "N/A") {
		return ErrInvalid
	}
	return s.afterWrite(s.inOpenMonth("fixed_expenses", e.ID, e.MonthID, func(tx *sql.Tx) error {
		if e.ID == 0 {
			res, err := tx.Exec(`INSERT INTO fixed_expenses(month_id,category,concept,due_date,amount,status) VALUES(?,?,?,?,?,?)`,
				e.MonthID, e.Category, e.Concept, e.DueDate, e.Amount, e.Status)
			if err != nil {
				return fmt.Errorf("%w: %v", ErrInvalid, err)
			}
			e.ID, _ = res.LastInsertId()
			return nil
		}
		var debt int64
		var month, status string
		if err := tx.QueryRow(`SELECT COALESCE(f.debt_id,0),f.status,`+monthKey+` FROM fixed_expenses f JOIN months m ON m.id=f.month_id WHERE f.id=?`, e.ID).
			Scan(&debt, &status, &month); err != nil {
			return fmt.Errorf("read fixed expense: %w", err)
		}
		if debt != 0 {
			return s.setCuotaStatus(context.Background(), tx, debt, month, status, e.Status)
		}
		return checkRows(tx.Exec(`UPDATE fixed_expenses SET category=?,concept=?,due_date=?,amount=?,status=? WHERE id=?`,
			e.Category, e.Concept, e.DueDate, e.Amount, e.Status, e.ID))
	}))
}

func (s *Scope) DeleteFixed(id int64) error {
	return s.afterWrite(s.inOpenMonth("fixed_expenses", id, 0, func(tx *sql.Tx) error {
		var linked bool
		if err := tx.QueryRow(`SELECT debt_id IS NOT NULL FROM fixed_expenses WHERE id=?`, id).Scan(&linked); err != nil {
			return fmt.Errorf("read fixed expense: %w", err)
		}
		if linked {
			return fmt.Errorf("%w: la cuota de una deuda se cambia desde Deudas", ErrConflict)
		}
		return checkRows(tx.Exec(`DELETE FROM fixed_expenses WHERE id=?`, id))
	}))
}

// ---------- Incomes ----------

func (s *Scope) SaveIncome(e *Income) error {
	if e.Source == "" || !inList(e.Status, "Pendiente", "Recibido", "N/A") {
		return ErrInvalid
	}
	return s.inOpenMonth("incomes", e.ID, e.MonthID, func(tx *sql.Tx) error {
		if e.ID == 0 {
			res, err := tx.Exec(`INSERT INTO incomes(month_id,source,amount,status) VALUES(?,?,?,?)`, e.MonthID, e.Source, e.Amount, e.Status)
			if err != nil {
				return fmt.Errorf("%w: %v", ErrInvalid, err)
			}
			e.ID, _ = res.LastInsertId()
			return nil
		}
		return checkRows(tx.Exec(`UPDATE incomes SET source=?,amount=?,status=? WHERE id=?`, e.Source, e.Amount, e.Status, e.ID))
	})
}

func (s *Scope) DeleteIncome(id int64) error {
	return s.inOpenMonth("incomes", id, 0, func(tx *sql.Tx) error {
		return checkRows(tx.Exec(`DELETE FROM incomes WHERE id=?`, id))
	})
}

// ---------- Variable expenses ----------

func (s *Scope) SaveVariable(e *VariableExpense) error {
	if e.Concept == "" || e.Date == "" {
		return ErrInvalid
	}
	return s.inOpenMonth("variable_expenses", e.ID, e.MonthID, func(tx *sql.Tx) error {
		if e.ID == 0 {
			res, err := tx.Exec(`INSERT INTO variable_expenses(month_id,date,concept,category,amount) VALUES(?,?,?,?,?)`,
				e.MonthID, e.Date, e.Concept, e.Category, e.Amount)
			if err != nil {
				return fmt.Errorf("%w: %v", ErrInvalid, err)
			}
			e.ID, _ = res.LastInsertId()
			return nil
		}
		return checkRows(tx.Exec(`UPDATE variable_expenses SET date=?,concept=?,category=?,amount=? WHERE id=?`,
			e.Date, e.Concept, e.Category, e.Amount, e.ID))
	})
}

func (s *Scope) DeleteVariable(id int64) error {
	return s.inOpenMonth("variable_expenses", id, 0, func(tx *sql.Tx) error {
		return checkRows(tx.Exec(`DELETE FROM variable_expenses WHERE id=?`, id))
	})
}

// ---------- Fund settings (plantilla of the budget for Gastos del día a día) ----------

// normalized validates the settings; an empty frequency means Quincenal, and Mensual ignores Aporte2.
func (f FundSettings) normalized() (FundSettings, error) {
	if f.Frequency == "" {
		f.Frequency = Quincenal
	}
	if f.Frequency != Quincenal && f.Frequency != Mensual {
		return f, fmt.Errorf("%w: frecuencia desconocida %q", ErrInvalid, f.Frequency)
	}
	if f.Aporte1 < 0 || f.Aporte2 < 0 {
		return f, fmt.Errorf("%w: los aportes no pueden ser negativos", ErrInvalid)
	}
	if f.Frequency == Mensual {
		f.Aporte2 = 0
	}
	return f, nil
}

func (s *Scope) GetFundSettings(ctx context.Context) (FundSettings, error) {
	var f FundSettings
	err := s.DB.QueryRowContext(ctx, `SELECT frequency,aporte1,aporte2 FROM fund_settings WHERE board_id=?`, s.board).Scan(&f.Frequency, &f.Aporte1, &f.Aporte2)
	if errors.Is(err, sql.ErrNoRows) {
		return FundSettings{Frequency: Quincenal}, nil
	}
	if err != nil {
		return f, fmt.Errorf("get fund settings: %w", err)
	}
	return f, nil
}

func (s *Scope) SaveFundSettings(ctx context.Context, f FundSettings) error {
	f, err := f.normalized()
	if err != nil {
		return err
	}
	if _, err := s.DB.ExecContext(ctx, `INSERT INTO fund_settings(board_id,frequency,aporte1,aporte2) VALUES(?,?,?,?)
		ON CONFLICT(board_id) DO UPDATE SET frequency=excluded.frequency, aporte1=excluded.aporte1, aporte2=excluded.aporte2`, s.board, f.Frequency, f.Aporte1, f.Aporte2); err != nil {
		return fmt.Errorf("save fund settings: %w", err)
	}
	return nil
}

// ---------- Savings settings (plantilla of Ahorro) ----------

func (s *Scope) GetSavingsSettings(ctx context.Context) (SavingsSettings, error) {
	var v SavingsSettings
	err := s.DB.QueryRowContext(ctx, `SELECT default_base,goal FROM savings_settings WHERE board_id=?`, s.board).Scan(&v.DefaultBase, &v.Goal)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return v, fmt.Errorf("get savings settings: %w", err)
	}
	return v, nil
}

func (s *Scope) SaveSavingsSettings(ctx context.Context, v SavingsSettings) error {
	if v.DefaultBase < 0 || v.Goal < 0 {
		return fmt.Errorf("%w: el ahorro y la meta no pueden ser negativos", ErrInvalid)
	}
	if _, err := s.DB.ExecContext(ctx, `INSERT INTO savings_settings(board_id,default_base,goal) VALUES(?,?,?)
		ON CONFLICT(board_id) DO UPDATE SET default_base=excluded.default_base, goal=excluded.goal`, s.board, v.DefaultBase, v.Goal); err != nil {
		return fmt.Errorf("save savings settings: %w", err)
	}
	return nil
}

// ---------- Templates ----------

func (s *Scope) ListFixedTemplates() ([]FixedTemplate, error) {
	rows, err := s.DB.Query(`SELECT id,category,concept,due_day,default_amount,active FROM fixed_templates WHERE board_id=? ORDER BY due_day,sort_order,id`, s.board)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []FixedTemplate{}
	for rows.Next() {
		var t FixedTemplate
		if err := rows.Scan(&t.ID, &t.Category, &t.Concept, &t.DueDay, &t.DefaultAmount, &t.Active); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	if err := errors.Join(rows.Err(), rows.Close()); err != nil {
		return nil, err
	}
	debts, err := s.ListDebts(context.Background())
	if err != nil {
		return nil, err
	}
	for _, d := range debts.Debts {
		if !d.Paid {
			out = append(out, FixedTemplate{DebtID: d.ID, Category: DebtCategory, Concept: d.Name, DueDay: d.DueDay, DefaultAmount: d.NextPayment, Active: true})
		}
	}
	slices.SortStableFunc(out, func(a, b FixedTemplate) int { return cmp.Compare(a.DueDay, b.DueDay) })
	return out, nil
}

func (s *Scope) SaveFixedTemplate(t *FixedTemplate) error {
	if t.Concept == "" || t.DueDay < 1 || t.DueDay > 31 {
		return ErrInvalid
	}
	if t.ID == 0 {
		res, err := s.DB.Exec(`INSERT INTO fixed_templates(board_id,category,concept,due_day,default_amount,active,sort_order)
			VALUES(?,?,?,?,?,?,(SELECT COALESCE(MAX(sort_order),0)+1 FROM fixed_templates WHERE board_id=?))`,
			s.board, t.Category, t.Concept, t.DueDay, t.DefaultAmount, t.Active, s.board)
		if err != nil {
			return err
		}
		t.ID, _ = res.LastInsertId()
		return nil
	}
	return checkRows(s.DB.Exec(`UPDATE fixed_templates SET category=?,concept=?,due_day=?,default_amount=?,active=? WHERE id=? AND board_id=?`,
		t.Category, t.Concept, t.DueDay, t.DefaultAmount, t.Active, t.ID, s.board))
}

func (s *Scope) DeleteFixedTemplate(id int64) error {
	return checkRows(s.DB.Exec(`DELETE FROM fixed_templates WHERE id=? AND board_id=?`, id, s.board))
}

func (s *Scope) ListIncomeTemplates() ([]IncomeTemplate, error) {
	rows, err := s.DB.Query(`SELECT id,source,default_amount,active FROM income_templates WHERE board_id=? ORDER BY sort_order,id`, s.board)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []IncomeTemplate{}
	for rows.Next() {
		var t IncomeTemplate
		if err := rows.Scan(&t.ID, &t.Source, &t.DefaultAmount, &t.Active); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

func (s *Scope) SaveIncomeTemplate(t *IncomeTemplate) error {
	if t.Source == "" {
		return ErrInvalid
	}
	if t.ID == 0 {
		res, err := s.DB.Exec(`INSERT INTO income_templates(board_id,source,default_amount,active,sort_order)
			VALUES(?,?,?,?,(SELECT COALESCE(MAX(sort_order),0)+1 FROM income_templates WHERE board_id=?))`, s.board, t.Source, t.DefaultAmount, t.Active, s.board)
		if err != nil {
			return err
		}
		t.ID, _ = res.LastInsertId()
		return nil
	}
	return checkRows(s.DB.Exec(`UPDATE income_templates SET source=?,default_amount=?,active=? WHERE id=? AND board_id=?`,
		t.Source, t.DefaultAmount, t.Active, t.ID, s.board))
}

func (s *Scope) DeleteIncomeTemplate(id int64) error {
	return checkRows(s.DB.Exec(`DELETE FROM income_templates WHERE id=? AND board_id=?`, id, s.board))
}
