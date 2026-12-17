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
	NotifDueSoon       = "due_soon"         // the day before a payment is due
	NotifDueToday      = "due_today"        // the due day, and still Pendiente
	NotifReadyToClose  = "ready_to_close"   // a month with nothing Pendiente left
	NotifMonthClosed   = "month_closed"     // a month was closed
	NotifShared        = "shared"           // a board was shared with the person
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

// visible is the WHERE clause of what the user may see (alias n, ?1 the user, ?2 the time before which read items
// have left the inbox): their own, not dismissed, and only of boards they still have. Access is checked here on every
// read, so a revoked share hides its notifications at once, before the generator deletes them. Viewers only keep the
// notice of the share itself.
func (a *Account) visible() string {
	return `n.user_id=?1 AND n.dismissed_at IS NULL AND (n.read_at IS NULL OR n.read_at>?2)
		AND EXISTS (SELECT 1 FROM boards b WHERE b.id=n.board_id AND (b.user_id=?1 OR EXISTS
			(SELECT 1 FROM board_shares s JOIN users u ON u.id=?1 AND s.grantee=u.` + a.shareColumn() + `
			 WHERE s.board_id=b.id AND (s.mode='edit' OR n.kind='shared'))))`
}

func (a *Account) shareColumn() string {
	if a.ByUsername {
		return "username"
	}
	return "email"
}

// Notifications returns the user's inbox, newest first.
func (a *Account) Notifications(ctx context.Context) ([]Notification, error) {
	rows, err := a.DB.QueryContext(ctx, `SELECT n.id,n.kind,n.severity,n.title,n.detail,n.board_id,
		(SELECT name FROM boards WHERE id=n.board_id),n.month_id,n.debt_id,n.created_at,n.read_at IS NOT NULL
		FROM notifications n WHERE `+a.visible()+` ORDER BY n.created_at DESC, n.id DESC LIMIT ?3`,
		a.uid, time.Now().Add(-notifReadKeep).Unix(), notifLimit)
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
		a.uid, time.Now().Add(-notifReadKeep).Unix()).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("count notifications: %w", err)
	}
	return n, nil
}

// MarkNotificationRead marks one of the user's notifications as read; one of anyone else's is ErrNotFound.
func (a *Account) MarkNotificationRead(ctx context.Context, id int64) error {
	return checkRows(a.DB.ExecContext(ctx, `UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE id=? AND user_id=?`,
		time.Now().Unix(), id, a.uid))
}

// DismissNotification hides one of the user's notifications for good. The row stays so the generator does not add it again.
func (a *Account) DismissNotification(ctx context.Context, id int64) error {
	return checkRows(a.DB.ExecContext(ctx, `UPDATE notifications SET dismissed_at=COALESCE(dismissed_at,?) WHERE id=? AND user_id=?`,
		time.Now().Unix(), id, a.uid))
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

// GenerateNotifications adds the notices that are due now and removes the ones that no longer apply. It is idempotent:
// the server runs it at startup and every hour. byUsername says how shares name people, as in Account.ByUsername.
// Shares are matched to accounts here, by what the owner typed, and never when the share is made, so sharing a board
// answers the same whether or not the person has an account.
func (s *Store) GenerateNotifications(ctx context.Context, byUsername bool) error {
	now := s.now()
	g := &generator{ctx: ctx, now: now, local: now.In(bogota), byUsername: byUsername}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback() //nolint:errcheck
	g.tx = tx
	steps := []func() error{g.loadBoards, g.expenses, g.debts, g.readyToClose, g.closures, g.shares, g.sweep}
	for _, step := range steps {
		if err := step(); err != nil {
			return fmt.Errorf("generate notifications: %w", err)
		}
	}
	return tx.Commit()
}

type generator struct {
	ctx        context.Context
	tx         *sql.Tx
	now        time.Time
	local      time.Time
	byUsername bool
	boards     map[int64]*boardInfo
	granted    []grant
}

// grant is a share that names an account.
type grant struct {
	share, board, user int64
	mode, owner        string
}

func (g *generator) today() string    { return g.local.Format(time.DateOnly) }
func (g *generator) tomorrow() string { return g.local.AddDate(0, 0, 1).Format(time.DateOnly) }

// note is a notification before it is given to each recipient.
type note struct {
	kind, severity, title, detail, key, dueOn string
	board                                     int64
	month, debt, expense                      sql.NullInt64
}

func id(v int64) sql.NullInt64 { return sql.NullInt64{Int64: v, Valid: true} }

// add gives the note to everyone who can act on the board, once.
func (g *generator) add(n note) error {
	b := g.boards[n.board]
	if b == nil {
		return nil
	}
	for _, r := range b.recipients {
		if !r.edits {
			continue
		}
		if err := g.insert(r.user, n); err != nil {
			return err
		}
	}
	return nil
}

func (g *generator) insert(user int64, n note) error {
	_, err := g.tx.ExecContext(g.ctx, `INSERT INTO notifications(user_id,board_id,kind,severity,title,detail,month_id,debt_id,expense_id,due_on,dedupe_key,created_at)
		VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,dedupe_key) DO NOTHING`,
		user, n.board, n.kind, n.severity, n.title, n.detail, n.month, n.debt, n.expense, n.dueOn, n.key, g.now.Unix())
	return err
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
	column := "email"
	if g.byUsername {
		column = "username"
	}
	shared, err := g.tx.QueryContext(g.ctx, `SELECT s.id,s.board_id,u.id,s.mode,COALESCE(o.email,o.username)
		FROM board_shares s JOIN boards b ON b.id=s.board_id JOIN users o ON o.id=b.user_id
		JOIN users u ON u.`+column+`=s.grantee AND u.id<>b.user_id
		WHERE u.role='user' AND u.active=1 ORDER BY s.id`)
	if err != nil {
		return err
	}
	defer shared.Close()
	for shared.Next() {
		var r grant
		if err := shared.Scan(&r.share, &r.board, &r.user, &r.mode, &r.owner); err != nil {
			return err
		}
		if b := g.boards[r.board]; b != nil {
			g.granted = append(g.granted, r)
			b.recipients = append(b.recipients, recipient{r.user, r.mode == AccessEdit})
		}
	}
	return shared.Err()
}

// shares tells each person a board was shared with them, in the mode they got.
func (g *generator) shares() error {
	for _, r := range g.granted {
		what := "solo puedes verlo"
		if r.mode == AccessEdit {
			what = "puedes editarlo"
		}
		if err := g.insert(r.user, note{kind: NotifShared, severity: "info", board: r.board, key: "shared:" + strconv.FormatInt(r.share, 10),
			title: "Compartieron el tablero «" + g.boards[r.board].name + "» contigo", detail: r.owner + " · " + what}); err != nil {
			return err
		}
	}
	return nil
}

func copFormat(n int) string {
	s := strconv.Itoa(n)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "." + s[i:]
	}
	return "$ " + s
}

// expenses warns about the fixed expenses due tomorrow (amber) and today (red) that are still Pendiente.
func (g *generator) expenses() error {
	rows, err := g.tx.QueryContext(g.ctx, `SELECT f.id,f.concept,f.amount,f.due_date,m.id,m.board_id FROM fixed_expenses f JOIN months m ON m.id=f.month_id
		WHERE f.status='Pendiente' AND m.closed_at IS NULL AND f.due_date IN (?,?)`, g.today(), g.tomorrow())
	if err != nil {
		return err
	}
	var notes []note
	for rows.Next() {
		var fid, month, board int64
		var concept, due string
		var amount int
		if err := rows.Scan(&fid, &concept, &amount, &due, &month, &board); err != nil {
			rows.Close()
			return err
		}
		n := note{board: board, month: id(month), expense: id(fid), dueOn: due, detail: concept + " · " + copFormat(amount)}
		if due == g.today() {
			n.kind, n.severity, n.title = NotifDueToday, "danger", concept+" vence hoy"
		} else {
			n.kind, n.severity, n.title = NotifDueSoon, "warning", concept+" vence mañana"
		}
		n.key = fmt.Sprintf("%s:expense:%d:%s", n.kind, fid, due)
		notes = append(notes, n)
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

// debts does the same for the next cuota of each debt that is not paid off.
func (g *generator) debts() error {
	rows, err := g.tx.QueryContext(g.ctx, `SELECT id,board_id,name,payment,next_number,due_day,next_month FROM debts WHERE balance>0 AND next_number<=total_installments`)
	if err != nil {
		return err
	}
	var notes []note
	for rows.Next() {
		var did, board int64
		var name, month string
		var payment, number, day int
		if err := rows.Scan(&did, &board, &name, &payment, &number, &day, &month); err != nil {
			rows.Close()
			return err
		}
		due := dueDate(month, 0, day)
		if due != g.today() && due != g.tomorrow() {
			continue
		}
		n := note{board: board, debt: id(did), dueOn: due, detail: fmt.Sprintf("Cuota %d · %s", number, copFormat(payment))}
		if due == g.today() {
			n.kind, n.severity, n.title = NotifDueToday, "danger", "La cuota de "+name+" vence hoy"
		} else {
			n.kind, n.severity, n.title = NotifDueSoon, "warning", "La cuota de "+name+" vence mañana"
		}
		n.key = fmt.Sprintf("%s:debt:%d:%s", n.kind, did, due)
		notes = append(notes, n)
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

// noPending is the SQL for a month (alias m) that has fixed expenses and none is Pendiente.
const noPending = `EXISTS (SELECT 1 FROM fixed_expenses f WHERE f.month_id=m.id AND f.status<>'N/A')
	AND NOT EXISTS (SELECT 1 FROM fixed_expenses f WHERE f.month_id=m.id AND f.status='Pendiente')`

func monthLabel(year, month int) string {
	return monthNames[month-1] + " " + strconv.Itoa(year)
}

// readyToClose announces the open months, up to the current one, with nothing Pendiente left.
func (g *generator) readyToClose() error {
	rows, err := g.tx.QueryContext(g.ctx, `SELECT m.id,m.board_id,m.year,m.month FROM months m
		WHERE m.closed_at IS NULL AND m.year*12+m.month<=? AND `+noPending, g.local.Year()*12+int(g.local.Month()))
	if err != nil {
		return err
	}
	var notes []note
	for rows.Next() {
		var mid, board int64
		var year, month int
		if err := rows.Scan(&mid, &board, &year, &month); err != nil {
			rows.Close()
			return err
		}
		label := monthLabel(year, month)
		notes = append(notes, note{kind: NotifReadyToClose, severity: "info", board: board, month: id(mid),
			key: "ready:" + strconv.FormatInt(mid, 10), title: "Ya puedes cerrar " + label, detail: "No quedan gastos fijos pendientes"})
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

// closures announces the months closed in the last week, to everyone who can edit the board.
func (g *generator) closures() error {
	rows, err := g.tx.QueryContext(g.ctx, `SELECT id,board_id,year,month,closed_at,COALESCE(close_destination,'') FROM months WHERE closed_at>=?`,
		g.now.Add(-notifRecentClosure).UTC().Format(time.DateTime))
	if err != nil {
		return err
	}
	var notes []note
	for rows.Next() {
		var mid, board int64
		var year, month int
		var closedAt, dest string
		if err := rows.Scan(&mid, &board, &year, &month, &closedAt, &dest); err != nil {
			rows.Close()
			return err
		}
		detail := ""
		if dest != "" {
			detail = "Destino: " + dest
		}
		notes = append(notes, note{kind: NotifMonthClosed, severity: "info", board: board, month: id(mid),
			key: fmt.Sprintf("closed:%d:%s", mid, closedAt), title: "Se cerró " + monthLabel(year, month), detail: detail})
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

// sweep deletes the notices that no longer apply: the expense was paid, changed or deleted, the cuota was paid, the
// month was closed or reopened, access to the board ended, or a closure is old.
func (g *generator) sweep() error {
	column := "email"
	if g.byUsername {
		column = "username"
	}
	stale := []struct {
		sql  string
		args []any
	}{
		// The red notice replaces the amber one on the due day.
		{`DELETE FROM notifications WHERE kind='due_soon' AND due_on<=?`, []any{g.today()}},
		{`DELETE FROM notifications WHERE kind IN ('due_soon','due_today') AND expense_id IS NOT NULL AND NOT EXISTS
			(SELECT 1 FROM fixed_expenses f JOIN months m ON m.id=f.month_id
			 WHERE f.id=notifications.expense_id AND f.status='Pendiente' AND m.closed_at IS NULL AND f.due_date=notifications.due_on)`, nil},
		{`DELETE FROM notifications WHERE kind='ready_to_close' AND NOT EXISTS
			(SELECT 1 FROM months m WHERE m.id=notifications.month_id AND m.closed_at IS NULL AND ` + noPending + `)`, nil},
		{`DELETE FROM notifications WHERE kind='month_closed' AND (created_at<? OR NOT EXISTS
			(SELECT 1 FROM months m WHERE m.id=notifications.month_id AND m.closed_at IS NOT NULL))`, []any{g.now.Add(-notifReadKeep).Unix()}},
		{`DELETE FROM notifications WHERE NOT EXISTS (SELECT 1 FROM boards b WHERE b.id=notifications.board_id AND (b.user_id=notifications.user_id
			OR EXISTS (SELECT 1 FROM board_shares s JOIN users u ON u.id=notifications.user_id AND s.grantee=u.` + column + `
			WHERE s.board_id=b.id AND (s.mode='edit' OR notifications.kind='shared'))))`, nil},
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
