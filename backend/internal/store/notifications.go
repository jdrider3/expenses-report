package store

import (
	"context"
	"database/sql"
	"fmt"
	"strconv"
	"strings"
	"time"
)

const (
	NotifDueSoon      = "due_soon"
	NotifDueToday     = "due_today"
	NotifOverdue      = "overdue"
	NotifReadyToClose = "ready_to_close"
	NotifMonthClosed  = "month_closed"
	NotifShared       = "shared"

	SevInfo    = "info"
	SevWarning = "warning"
	SevDanger  = "danger"

	notifWarnDays      = 3
	notifRecentClosure = 7 * 24 * time.Hour
	notifReadKeep      = 30 * 24 * time.Hour
	notifLimit         = 100

	dueKinds    = "'" + NotifDueSoon + "','" + NotifDueToday + "','" + NotifOverdue + "'"
	windowKinds = "'" + NotifDueSoon + "','" + NotifDueToday + "'"
)

// Colombia has no daylight saving time, so a fixed offset is exact and needs no tz database.
var bogota = time.FixedZone("America/Bogota", -5*60*60)

var monthNames = [...]string{"enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"}

type Notification struct {
	ID        int64  `json:"id"`
	Kind      string `json:"kind"`
	Severity  string `json:"severity"`
	Title     string `json:"title"`
	Detail    string `json:"detail"`
	BoardID   int64  `json:"boardId"`
	BoardName string `json:"boardName"`
	MonthID   *int64 `json:"monthId,omitempty"`
	DebtID    *int64 `json:"debtId,omitempty"`
	CreatedAt int64  `json:"createdAt"`
	Read      bool   `json:"read"`
}

func shareColumn(byUsername bool) string {
	if byUsername {
		return "username"
	}
	return "email"
}

// canSee is the one access rule of the inbox, used by every read and by the sweep. A viewer keeps only the shared notice.
func canSee(n, user string, byUsername bool) string {
	return `EXISTS (SELECT 1 FROM boards b WHERE b.id=` + n + `.board_id AND (b.user_id=` + user + ` OR EXISTS
		(SELECT 1 FROM board_shares s JOIN users u ON u.id=` + user + ` AND s.grantee=u.` + shareColumn(byUsername) + `
		 WHERE s.board_id=b.id AND (s.mode='edit' OR ` + n + `.kind='` + NotifShared + `'))))`
}

const noPending = `EXISTS (SELECT 1 FROM fixed_expenses f WHERE f.month_id=m.id AND f.status<>'N/A')
	AND NOT EXISTS (SELECT 1 FROM fixed_expenses f WHERE f.month_id=m.id AND f.status='Pendiente')`

// A ready-to-close row outlives a month that gets a Pendiente expense again, so it is only shown while the month is ready.
func (a *Account) visible() string {
	return `n.user_id=?1 AND n.dismissed_at IS NULL AND (n.read_at IS NULL OR n.read_at>?2) AND ` + canSee("n", "?1", a.ByUsername) + `
		AND (n.kind<>'` + NotifReadyToClose + `' OR EXISTS (SELECT 1 FROM months m WHERE m.id=n.month_id AND m.closed_at IS NULL AND ` + noPending + `))`
}

func (a *Account) Notifications(ctx context.Context) ([]Notification, error) {
	rows, err := a.DB.QueryContext(ctx, `SELECT n.id,n.kind,n.severity,n.title,n.detail,n.board_id,
		(SELECT name FROM boards WHERE id=n.board_id),n.month_id,n.debt_id,n.created_at,n.read_at IS NOT NULL
		FROM notifications n WHERE `+a.visible()+` ORDER BY n.created_at DESC, n.id DESC LIMIT ?3`,
		a.uid, a.now().Add(-notifReadKeep).Unix(), notifLimit)
	if err != nil {
		return nil, fmt.Errorf("list notifications: %w", err)
	}
	defer rows.Close()
	out := []Notification{}
	for rows.Next() {
		var n Notification
		var month, debt sql.NullInt64
		if err := rows.Scan(&n.ID, &n.Kind, &n.Severity, &n.Title, &n.Detail, &n.BoardID, &n.BoardName, &month, &debt, &n.CreatedAt, &n.Read); err != nil {
			return nil, fmt.Errorf("list notifications: %w", err)
		}
		if month.Valid {
			n.MonthID = &month.Int64
		}
		if debt.Valid {
			n.DebtID = &debt.Int64
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

func (a *Account) UnreadNotifications(ctx context.Context) (int, error) {
	var n int
	err := a.DB.QueryRowContext(ctx, `SELECT COUNT(*) FROM notifications n WHERE n.read_at IS NULL AND `+a.visible(),
		a.uid, a.now().Add(-notifReadKeep).Unix()).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("count notifications: %w", err)
	}
	return n, nil
}

func (a *Account) MarkNotificationRead(ctx context.Context, id int64) error {
	return a.touch(ctx, "read_at", id)
}

func (a *Account) DismissNotification(ctx context.Context, id int64) error {
	return a.touch(ctx, "dismissed_at", id)
}

func (a *Account) touch(ctx context.Context, column string, id int64) error {
	return checkRows(a.DB.ExecContext(ctx, `UPDATE notifications AS n SET `+column+`=COALESCE(n.`+column+`,?1) WHERE n.id=?2 AND n.user_id=?3 AND `+
		canSee("n", "?3", a.ByUsername), a.now().Unix(), id, a.uid))
}

type recipient struct {
	user  int64
	edits bool
}

type boardInfo struct {
	name       string
	recipients []recipient
}

type namedShare struct {
	share, board, user int64
	mode, owner        string
}

func (r namedShare) note(boardName string) note {
	what := "solo puedes verlo"
	if r.mode == AccessEdit {
		what = "puedes editarlo"
	}
	return note{kind: NotifShared, severity: SevInfo, boardID: r.board, key: "shared:" + strconv.FormatInt(r.share, 10),
		title: "Compartieron el tablero «" + boardName + "» contigo", detail: r.owner + " · " + what}
}

type note struct {
	kind, severity, title, detail, key, dueOn string
	boardID                                   int64
	month, debt, expense                      sql.NullInt64
}

func nullID(v int64) sql.NullInt64 { return sql.NullInt64{Int64: v, Valid: true} }

type generator struct {
	ctx        context.Context
	tx         *sql.Tx
	now        time.Time
	day        time.Time // today in Bogotá, as a date at 00:00 UTC
	byUsername bool
	boards     map[int64]*boardInfo
	named      []namedShare
}

func (g *generator) today() string { return g.day.Format(time.DateOnly) }

func (g *generator) lastWarning() string {
	return g.day.AddDate(0, 0, notifWarnDays).Format(time.DateOnly)
}

func (g *generator) daysLeft(date string) int {
	due, err := time.Parse(time.DateOnly, date)
	if err != nil {
		return -1
	}
	return int(due.Sub(g.day).Hours() / 24)
}

// The amber key does not change from day to day, so it is one notice whose text counts down.
func (g *generator) dueNote(n note, what, key string) (note, bool) {
	switch days := g.daysLeft(n.dueOn); {
	case days == 0:
		n.kind, n.severity, n.title = NotifDueToday, SevDanger, what+" vence hoy"
	case days == 1:
		n.kind, n.severity, n.title = NotifDueSoon, SevWarning, what+" vence mañana"
	case days > 1 && days <= notifWarnDays:
		n.kind, n.severity, n.title = NotifDueSoon, SevWarning, fmt.Sprintf("%s vence en %d días", what, days)
	case days == -1:
		n.kind, n.severity, n.title = NotifOverdue, SevDanger, what+" venció ayer"
	case days < -1:
		n.kind, n.severity, n.title = NotifOverdue, SevDanger, fmt.Sprintf("%s venció hace %d días", what, -days)
	default:
		return n, false
	}
	n.key = fmt.Sprintf("%s:%s:%s", n.kind, key, n.dueOn)
	return n, true
}

// Shares are matched to accounts here and never when a board is shared, so sharing answers the same whether or not the
// person has an account.
func (s *Store) GenerateNotifications(ctx context.Context, byUsername bool) error {
	now := s.now()
	local := now.In(bogota)
	g := &generator{ctx: ctx, now: now, byUsername: byUsername,
		day: time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, time.UTC)}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("generate notifications: %w", err)
	}
	defer tx.Rollback() //nolint:errcheck
	g.tx = tx
	steps := []func() error{g.loadBoards, g.expenses, g.debts, g.readyToClose, g.closures, g.shares, g.sweep}
	for _, step := range steps {
		if err := step(); err != nil {
			return fmt.Errorf("generate notifications: %w", err)
		}
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("generate notifications: %w", err)
	}
	return nil
}

// A due-soon notice that counts down comes back unread and at the top each day; a dismissed one stays dismissed.
func (g *generator) add(n note) error {
	b := g.boards[n.boardID]
	if b == nil {
		return nil
	}
	for _, r := range b.recipients {
		if r.edits {
			if err := g.insert(r.user, n); err != nil {
				return err
			}
		}
	}
	return nil
}

func (g *generator) insert(user int64, n note) error {
	_, err := g.tx.ExecContext(g.ctx, `INSERT INTO notifications(user_id,board_id,kind,severity,title,detail,month_id,debt_id,expense_id,due_on,dedupe_key,created_at)
		VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,dedupe_key) DO UPDATE SET
			read_at=CASE WHEN notifications.kind='`+NotifDueSoon+`' AND notifications.title<>excluded.title THEN NULL ELSE notifications.read_at END,
			created_at=CASE WHEN notifications.kind='`+NotifDueSoon+`' AND notifications.title<>excluded.title THEN excluded.created_at ELSE notifications.created_at END,
			title=excluded.title, detail=excluded.detail`,
		user, n.boardID, n.kind, n.severity, n.title, n.detail, n.month, n.debt, n.expense, n.dueOn, n.key, g.now.Unix())
	return err
}

// collect reads all the rows before adding any note: the transaction cannot write while a query is open.
func (g *generator) collect(query string, args []any, build func(*sql.Rows) (note, bool, error)) error {
	rows, err := g.tx.QueryContext(g.ctx, query, args...)
	if err != nil {
		return err
	}
	var notes []note
	for rows.Next() {
		n, ok, err := build(rows)
		if err != nil {
			rows.Close()
			return err
		}
		if ok {
			notes = append(notes, n)
		}
	}
	if err := rows.Close(); err != nil {
		return err
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for _, n := range notes {
		if err := g.add(n); err != nil {
			return err
		}
	}
	return nil
}

func (g *generator) loadBoards() error {
	g.boards = map[int64]*boardInfo{}
	rows, err := g.tx.QueryContext(g.ctx, `SELECT b.id,b.name,b.user_id FROM boards b JOIN users u ON u.id=b.user_id WHERE u.role='user' AND u.active=1`)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var bid, owner int64
		var name string
		if err := rows.Scan(&bid, &name, &owner); err != nil {
			return err
		}
		g.boards[bid] = &boardInfo{name: name, recipients: []recipient{{owner, true}}}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	shared, err := g.tx.QueryContext(g.ctx, `SELECT s.id,s.board_id,u.id,s.mode,COALESCE(o.email,o.username)
		FROM board_shares s JOIN boards b ON b.id=s.board_id JOIN users o ON o.id=b.user_id
		JOIN users u ON u.`+shareColumn(g.byUsername)+`=s.grantee AND u.id<>b.user_id
		WHERE u.role='user' AND u.active=1 ORDER BY s.id`)
	if err != nil {
		return err
	}
	defer shared.Close()
	for shared.Next() {
		var r namedShare
		if err := shared.Scan(&r.share, &r.board, &r.user, &r.mode, &r.owner); err != nil {
			return err
		}
		if b := g.boards[r.board]; b != nil {
			g.named = append(g.named, r)
			b.recipients = append(b.recipients, recipient{r.user, r.mode == AccessEdit})
		}
	}
	return shared.Err()
}

func (g *generator) shares() error {
	for _, r := range g.named {
		if err := g.insert(r.user, r.note(g.boards[r.board].name)); err != nil {
			return err
		}
	}
	return nil
}

// The text of a notice is fixed when it is written, so this is a second copy of the frontend's formatCOP.
func copFormat(n int) string {
	s := strconv.Itoa(n)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "." + s[i:]
	}
	return "$ " + s
}

func (g *generator) expenses() error {
	return g.collect(`SELECT f.id,f.concept,f.amount,f.due_date,m.id,m.board_id,f.debt_id IS NOT NULL FROM fixed_expenses f JOIN months m ON m.id=f.month_id
		WHERE f.status='Pendiente' AND m.closed_at IS NULL AND f.due_date<=?`, []any{g.lastWarning()},
		func(rows *sql.Rows) (note, bool, error) {
			var fid, month, board int64
			var concept, due string
			var amount int
			var linked bool
			if err := rows.Scan(&fid, &concept, &amount, &due, &month, &board, &linked); err != nil {
				return note{}, false, err
			}
			what := concept
			if linked {
				what = cuotaOf + concept
			}
			n, ok := g.dueNote(note{boardID: board, month: nullID(month), expense: nullID(fid), dueOn: due, detail: concept + " · " + copFormat(amount)},
				what, fmt.Sprintf("expense:%d", fid))
			return n, ok, nil
		})
}

func (g *generator) debts() error {
	return g.collect(`SELECT id,board_id,name,payment,next_number,due_day,next_month FROM debts WHERE balance>0 AND next_number<=total_installments AND NOT `+cuotaInMonth("debts.id"), nil,
		func(rows *sql.Rows) (note, bool, error) {
			var did, board int64
			var name, month string
			var payment, number, day int
			if err := rows.Scan(&did, &board, &name, &payment, &number, &day, &month); err != nil {
				return note{}, false, err
			}
			n, ok := g.dueNote(note{boardID: board, debt: nullID(did), dueOn: dueDate(month, 0, day), detail: fmt.Sprintf("Cuota %d · %s", number, copFormat(payment))},
				cuotaOf+name, fmt.Sprintf("debt:%d", did))
			return n, ok, nil
		})
}

const cuotaOf = "La cuota de "

// cuotaInMonth is true when the debt's next cuota is a fixed expense of an open month, which then carries its notice.
// id names a column of the debts row; the next_month beside it belongs to the same row.
func cuotaInMonth(id string) string {
	table := strings.TrimSuffix(id, ".id")
	return `EXISTS(SELECT 1 FROM fixed_expenses f JOIN months m ON m.id=f.month_id WHERE f.debt_id=` + id +
		` AND m.closed_at IS NULL AND ` + monthKey + `=` + table + `.next_month)`
}

func labelOf(month string) string {
	t, err := time.Parse(monthLayout, month)
	if err != nil {
		return month
	}
	return monthLabel(t.Year(), int(t.Month()))
}

func monthLabel(year, month int) string {
	return monthNames[month-1] + " " + strconv.Itoa(year)
}

func (g *generator) readyToClose() error {
	return g.collect(`SELECT m.id,m.board_id,m.year,m.month FROM months m
		WHERE m.closed_at IS NULL AND m.year*12+m.month<=? AND `+noPending, []any{g.day.Year()*12 + int(g.day.Month())},
		func(rows *sql.Rows) (note, bool, error) {
			var mid, board int64
			var year, month int
			if err := rows.Scan(&mid, &board, &year, &month); err != nil {
				return note{}, false, err
			}
			return note{kind: NotifReadyToClose, severity: SevInfo, boardID: board, month: nullID(mid), key: "ready:" + strconv.FormatInt(mid, 10),
				title: "Ya puedes cerrar " + monthLabel(year, month), detail: "No quedan gastos fijos pendientes"}, true, nil
		})
}

func (g *generator) closures() error {
	return g.collect(`SELECT id,board_id,year,month,closed_at,COALESCE(close_destination,'') FROM months WHERE closed_at>=?`,
		[]any{g.now.Add(-notifRecentClosure).UTC().Format(time.DateTime)},
		func(rows *sql.Rows) (note, bool, error) {
			var mid, board int64
			var year, month int
			var closedAt, dest string
			if err := rows.Scan(&mid, &board, &year, &month, &closedAt, &dest); err != nil {
				return note{}, false, err
			}
			detail := ""
			if dest != "" {
				detail = "Destino: " + dest
			}
			return note{kind: NotifMonthClosed, severity: SevInfo, boardID: board, month: nullID(mid), key: fmt.Sprintf("closed:%d:%s", mid, closedAt),
				title: "Se cerró " + monthLabel(year, month), detail: detail}, true, nil
		})
}

// A ready-to-close row stays while its month is open so that dismissing it sticks. Handled due notices older than 30
// days cannot come back: only the next three days are announced.
func (g *generator) sweep() error {
	stale := []struct {
		sql  string
		args []any
	}{
		{`DELETE FROM notifications WHERE kind='` + NotifDueSoon + `' AND due_on<=?`, []any{g.today()}},
		{`DELETE FROM notifications WHERE kind IN (` + dueKinds + `) AND expense_id IS NOT NULL AND NOT EXISTS
			(SELECT 1 FROM fixed_expenses f JOIN months m ON m.id=f.month_id
			 WHERE f.id=notifications.expense_id AND f.status='Pendiente' AND m.closed_at IS NULL AND f.due_date=notifications.due_on)`, nil},
		{`DELETE FROM notifications WHERE kind IN (` + dueKinds + `) AND debt_id IS NOT NULL AND EXISTS
			(SELECT 1 FROM debts d WHERE d.id=notifications.debt_id AND ` + cuotaInMonth("d.id") + `)`, nil},
		{`DELETE FROM notifications WHERE kind='` + NotifDueToday + `' AND due_on<?`, []any{g.today()}},
		{`DELETE FROM notifications WHERE kind IN (` + windowKinds + `) AND due_on<? AND (read_at IS NOT NULL OR dismissed_at IS NOT NULL)`,
			[]any{g.day.Add(-notifReadKeep).Format(time.DateOnly)}},
		{`DELETE FROM notifications WHERE kind='` + NotifReadyToClose + `' AND NOT EXISTS
			(SELECT 1 FROM months m WHERE m.id=notifications.month_id AND m.closed_at IS NULL)`, nil},
		{`DELETE FROM notifications WHERE kind='` + NotifMonthClosed + `' AND (created_at<? OR NOT EXISTS
			(SELECT 1 FROM months m WHERE m.id=notifications.month_id AND m.closed_at IS NOT NULL))`, []any{g.now.Add(-notifReadKeep).Unix()}},
		{`DELETE FROM notifications WHERE NOT ` + canSee("notifications", "notifications.user_id", g.byUsername), nil},
		{`DELETE FROM notifications WHERE user_id IN (SELECT id FROM users WHERE role<>'user' OR active=0)`, nil},
	}
	for _, st := range stale {
		if _, err := g.tx.ExecContext(g.ctx, st.sql, st.args...); err != nil {
			return err
		}
	}
	return g.sweepDebts()
}

func (g *generator) sweepDebts() error {
	rows, err := g.tx.QueryContext(g.ctx, `SELECT n.id,n.due_on,d.balance,d.next_number,d.total_installments,d.due_day,d.next_month
		FROM notifications n JOIN debts d ON d.id=n.debt_id WHERE n.kind IN (`+dueKinds+`)`)
	if err != nil {
		return err
	}
	var gone []int64
	for rows.Next() {
		var nid int64
		var due, month string
		var balance, number, total, day int
		if err := rows.Scan(&nid, &due, &balance, &number, &total, &day, &month); err != nil {
			rows.Close()
			return err
		}
		if balance <= 0 || number > total || dueDate(month, 0, day) != due {
			gone = append(gone, nid)
		}
	}
	if err := rows.Close(); err != nil {
		return err
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for _, nid := range gone {
		if _, err := g.tx.ExecContext(g.ctx, `DELETE FROM notifications WHERE id=?`, nid); err != nil {
			return err
		}
	}
	return nil
}
