package store

import (
	"context"
	"database/sql"
	"fmt"
	"strconv"
	"time"
)

// Kinds of notification, and how serious each is.
const (
	NotifDueSoon      = "due_soon"       // from three days before a payment is due
	NotifDueToday     = "due_today"      // the due day, and still Pendiente
	NotifReadyToClose = "ready_to_close" // a month with nothing Pendiente left
	NotifMonthClosed  = "month_closed"   // a month was closed
	NotifShared       = "shared"         // a board was shared with the person

	SevInfo    = "info"
	SevWarning = "warning" // before the due day
	SevDanger  = "danger"  // the due day

	notifWarnDays      = 3                  // a payment is announced from this many days before it is due
	notifRecentClosure = 7 * 24 * time.Hour // older closures are not announced
	notifReadKeep      = 30 * 24 * time.Hour
	notifLimit         = 100
)

// bogota is Colombia's clock: "the day before" and "the due day" follow it, whatever the server's zone is. Colombia has
// no daylight saving time, so a fixed offset is exact.
var bogota = time.FixedZone("America/Bogota", -5*60*60)

var monthNames = [...]string{"enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"}

// Notification is one item of a person's inbox.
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

// shareColumn is the account column that shares name people by: the email, or the username without a provider.
func shareColumn(byUsername bool) string {
	if byUsername {
		return "username"
	}
	return "email"
}

// canSee is the SQL that says the account user (an expression such as "?1") still has the board of notification n (its
// table or alias): they own it, or a share names them and lets them edit (a viewer keeps only the notice of the share
// itself). It is the one access rule of the inbox, used on every read and by the generator's sweep.
func canSee(n, user string, byUsername bool) string {
	return `EXISTS (SELECT 1 FROM boards b WHERE b.id=` + n + `.board_id AND (b.user_id=` + user + ` OR EXISTS
		(SELECT 1 FROM board_shares s JOIN users u ON u.id=` + user + ` AND s.grantee=u.` + shareColumn(byUsername) + `
		 WHERE s.board_id=b.id AND (s.mode='edit' OR ` + n + `.kind='shared'))))`
}

// noPending is the SQL for a month (alias m) that has fixed expenses and none is Pendiente.
const noPending = `EXISTS (SELECT 1 FROM fixed_expenses f WHERE f.month_id=m.id AND f.status<>'N/A')
	AND NOT EXISTS (SELECT 1 FROM fixed_expenses f WHERE f.month_id=m.id AND f.status='Pendiente')`

// visible is the WHERE clause of what the user may see (alias n, ?1 the user, ?2 the time before which read items
// have left the inbox): their own, not dismissed, of a board they still have, and a "ready to close" only while the
// month still is. Access is checked here on every read, so a revoked share hides its notifications at once, before the
// generator deletes them.
func (a *Account) visible() string {
	return `n.user_id=?1 AND n.dismissed_at IS NULL AND (n.read_at IS NULL OR n.read_at>?2) AND ` + canSee("n", "?1", a.ByUsername) + `
		AND (n.kind<>'ready_to_close' OR EXISTS (SELECT 1 FROM months m WHERE m.id=n.month_id AND m.closed_at IS NULL AND ` + noPending + `))`
}

func (a *Account) clock() time.Time {
	if a.now != nil {
		return a.now()
	}
	return time.Now()
}

// Notifications returns the user's inbox, newest first.
func (a *Account) Notifications(ctx context.Context) ([]Notification, error) {
	rows, err := a.DB.QueryContext(ctx, `SELECT n.id,n.kind,n.severity,n.title,n.detail,n.board_id,
		(SELECT name FROM boards WHERE id=n.board_id),n.month_id,n.debt_id,n.created_at,n.read_at IS NOT NULL
		FROM notifications n WHERE `+a.visible()+` ORDER BY n.created_at DESC, n.id DESC LIMIT ?3`,
		a.uid, a.clock().Add(-notifReadKeep).Unix(), notifLimit)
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

// UnreadNotifications counts what the bell shows.
func (a *Account) UnreadNotifications(ctx context.Context) (int, error) {
	var n int
	err := a.DB.QueryRowContext(ctx, `SELECT COUNT(*) FROM notifications n WHERE n.read_at IS NULL AND `+a.visible(),
		a.uid, a.clock().Add(-notifReadKeep).Unix()).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("count notifications: %w", err)
	}
	return n, nil
}

// MarkNotificationRead marks one of the user's notifications as read. One of anyone else's, or of a board the user no
// longer has, is ErrNotFound.
func (a *Account) MarkNotificationRead(ctx context.Context, id int64) error {
	return checkRows(a.DB.ExecContext(ctx, `UPDATE notifications AS n SET read_at=COALESCE(n.read_at,?1) WHERE n.id=?2 AND n.user_id=?3 AND `+
		canSee("n", "?3", a.ByUsername), a.clock().Unix(), id, a.uid))
}

// DismissNotification hides one of the user's notifications for good, with the same limits as MarkNotificationRead.
// The row stays so the generator does not add it again.
func (a *Account) DismissNotification(ctx context.Context, id int64) error {
	return checkRows(a.DB.ExecContext(ctx, `UPDATE notifications AS n SET dismissed_at=COALESCE(n.dismissed_at,?1) WHERE n.id=?2 AND n.user_id=?3 AND `+
		canSee("n", "?3", a.ByUsername), a.clock().Unix(), id, a.uid))
}

// recipient is an account that is told about a board.
type recipient struct {
	user  int64
	edits bool // the owner or someone who can edit: payments and months concern them; viewers only get "shared"
}

type boardInfo struct {
	name       string
	recipients []recipient
}

// namedShare is a share that names an account.
type namedShare struct {
	share, board, user int64
	mode, owner        string
}

// note is a notification before it is given to each recipient.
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
	local      time.Time
	byUsername bool
	boards     map[int64]*boardInfo
	named      []namedShare
}

func (g *generator) today() string { return g.local.Format(time.DateOnly) }
func (g *generator) lastWarning() string {
	return g.local.AddDate(0, 0, notifWarnDays).Format(time.DateOnly)
}

// daysLeft is how many days from today (Bogotá) until the date, or -1 if it is not a date.
func (g *generator) daysLeft(date string) int {
	due, err := time.Parse(time.DateOnly, date)
	if err != nil {
		return -1
	}
	today, _ := time.Parse(time.DateOnly, g.today())
	return int(due.Sub(today).Hours() / 24)
}

// dueNote is the notice for something due on due: red on the due day, amber from three days before (one notice, whose
// text counts the days down each time the generator runs), none otherwise.
func (g *generator) dueNote(due, what, detail, key string, n note) (note, bool) {
	n.dueOn, n.detail = due, detail
	switch days := g.daysLeft(due); {
	case days == 0:
		n.kind, n.severity, n.title = NotifDueToday, SevDanger, what+" vence hoy"
	case days == 1:
		n.kind, n.severity, n.title = NotifDueSoon, SevWarning, what+" vence mañana"
	case days > 1 && days <= notifWarnDays:
		n.kind, n.severity, n.title = NotifDueSoon, SevWarning, fmt.Sprintf("%s vence en %d días", what, days)
	default:
		return n, false
	}
	n.key = fmt.Sprintf("%s:%s:%s", n.kind, key, due)
	return n, true
}

// GenerateNotifications adds the notices that are due now and removes the ones that no longer apply. It is idempotent:
// the server runs it at startup and every hour. byUsername says how shares name people, as in Account.ByUsername.
// Shares are matched to accounts here, by what the owner typed, and never when the share is made, so sharing a board
// answers the same whether or not the person has an account.
func (s *Store) GenerateNotifications(ctx context.Context, byUsername bool) error {
	now := s.now()
	g := &generator{ctx: ctx, now: now, local: now.In(bogota), byUsername: byUsername}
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

// add gives the note to everyone who can act on the board, once. A notice that already exists keeps its read and
// dismissed state and only gets its text refreshed (an amount or a share's mode may have changed).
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
		VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,dedupe_key) DO UPDATE SET title=excluded.title, detail=excluded.detail`,
		user, n.boardID, n.kind, n.severity, n.title, n.detail, n.month, n.debt, n.expense, n.dueOn, n.key, g.now.Unix())
	return err
}

// collect runs a query, turns each row into a note (the builder says false to skip the row) and adds them. The rows are
// read before anything is written, as the transaction cannot do both at once.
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

// loadBoards finds, for every board, the regular active accounts that own it or can edit it, and the shares that name an account.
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

// shares tells each person a board was shared with them, in the mode they got.
func (g *generator) shares() error {
	for _, r := range g.named {
		what := "solo puedes verlo"
		if r.mode == AccessEdit {
			what = "puedes editarlo"
		}
		if err := g.insert(r.user, note{kind: NotifShared, severity: SevInfo, boardID: r.board, key: "shared:" + strconv.FormatInt(r.share, 10),
			title: "Compartieron el tablero «" + g.boards[r.board].name + "» contigo", detail: r.owner + " · " + what}); err != nil {
			return err
		}
	}
	return nil
}

// copFormat writes pesos the way the app shows them. The text of a notice is fixed when it is written, so the backend
// needs its own copy of the frontend's formatCOP.
func copFormat(n int) string {
	s := strconv.Itoa(n)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "." + s[i:]
	}
	return "$ " + s
}

// expenses warns about the fixed expenses due within three days (amber) and today (red) that are still Pendiente.
func (g *generator) expenses() error {
	return g.collect(`SELECT f.id,f.concept,f.amount,f.due_date,m.id,m.board_id FROM fixed_expenses f JOIN months m ON m.id=f.month_id
		WHERE f.status='Pendiente' AND m.closed_at IS NULL AND f.due_date BETWEEN ? AND ?`, []any{g.today(), g.lastWarning()},
		func(rows *sql.Rows) (note, bool, error) {
			var fid, month, board int64
			var concept, due string
			var amount int
			if err := rows.Scan(&fid, &concept, &amount, &due, &month, &board); err != nil {
				return note{}, false, err
			}
			n, ok := g.dueNote(due, concept, concept+" · "+copFormat(amount), fmt.Sprintf("expense:%d", fid),
				note{boardID: board, month: nullID(month), expense: nullID(fid)})
			return n, ok, nil
		})
}

// debts does the same for the next cuota of each debt that is not paid off.
func (g *generator) debts() error {
	return g.collect(`SELECT id,board_id,name,payment,next_number,due_day,next_month FROM debts WHERE balance>0 AND next_number<=total_installments`, nil,
		func(rows *sql.Rows) (note, bool, error) {
			var did, board int64
			var name, month string
			var payment, number, day int
			if err := rows.Scan(&did, &board, &name, &payment, &number, &day, &month); err != nil {
				return note{}, false, err
			}
			n, ok := g.dueNote(dueDate(month, 0, day), "La cuota de "+name, fmt.Sprintf("Cuota %d · %s", number, copFormat(payment)),
				fmt.Sprintf("debt:%d", did), note{boardID: board, debt: nullID(did)})
			return n, ok, nil
		})
}

func monthLabel(year, month int) string {
	return monthNames[month-1] + " " + strconv.Itoa(year)
}

// readyToClose announces the open months, up to the current one, with nothing Pendiente left.
func (g *generator) readyToClose() error {
	return g.collect(`SELECT m.id,m.board_id,m.year,m.month FROM months m
		WHERE m.closed_at IS NULL AND m.year*12+m.month<=? AND `+noPending, []any{g.local.Year()*12 + int(g.local.Month())},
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

// closures announces the months closed in the last week, to everyone who can edit the board.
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

// sweep deletes the notices that no longer apply: the expense was paid, changed or deleted, the cuota was paid, the
// month was closed or reopened, access to the board ended, the person is no longer a regular active account, or the
// notice is old. A "ready to close" row stays while its month is open (it is hidden while something is Pendiente, see
// Account.visible), so dismissing it sticks.
func (g *generator) sweep() error {
	stale := []struct {
		sql  string
		args []any
	}{
		// The red notice replaces the amber one on the due day.
		{`DELETE FROM notifications WHERE kind='due_soon' AND due_on<=?`, []any{g.today()}},
		{`DELETE FROM notifications WHERE kind IN ('due_soon','due_today') AND expense_id IS NOT NULL AND NOT EXISTS
			(SELECT 1 FROM fixed_expenses f JOIN months m ON m.id=f.month_id
			 WHERE f.id=notifications.expense_id AND f.status='Pendiente' AND m.closed_at IS NULL AND f.due_date=notifications.due_on)`, nil},
		// What was read or dismissed more than 30 days after its due day cannot come back: only today and tomorrow are announced.
		{`DELETE FROM notifications WHERE kind IN ('due_soon','due_today') AND due_on<? AND (read_at IS NOT NULL OR dismissed_at IS NOT NULL)`,
			[]any{g.local.Add(-notifReadKeep).Format(time.DateOnly)}},
		{`DELETE FROM notifications WHERE kind='ready_to_close' AND NOT EXISTS
			(SELECT 1 FROM months m WHERE m.id=notifications.month_id AND m.closed_at IS NULL)`, nil},
		{`DELETE FROM notifications WHERE kind='month_closed' AND (created_at<? OR NOT EXISTS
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

// sweepDebts deletes the cuota notices whose cuota was paid or changed.
func (g *generator) sweepDebts() error {
	rows, err := g.tx.QueryContext(g.ctx, `SELECT n.id,n.due_on,d.balance,d.next_number,d.total_installments,d.due_day,d.next_month
		FROM notifications n JOIN debts d ON d.id=n.debt_id WHERE n.kind IN ('due_soon','due_today')`)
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
