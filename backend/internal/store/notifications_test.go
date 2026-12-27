package store

import (
	"errors"
	"strings"
	"testing"
	"time"
)

type notifFixture struct {
	s                 *Store
	alice, bob, carol *Account
	aliceID, bobID    int64
	carolID, board    int64
	month, expense    int64
}

func (f *notifFixture) at(t *testing.T, date string) {
	t.Helper()
	d, err := time.ParseInLocation(time.DateOnly, date, bogota)
	if err != nil {
		t.Fatal(err)
	}
	f.s.Now = func() time.Time { return d.Add(12 * time.Hour) }
}

func (f *notifFixture) generate(t *testing.T) {
	t.Helper()
	if err := f.s.GenerateNotifications(ctxS, false); err != nil {
		t.Fatal(err)
	}
}

func (f *notifFixture) exec(t *testing.T, q string, args ...any) {
	t.Helper()
	if _, err := f.s.DB.Exec(q, args...); err != nil {
		t.Fatal(err)
	}
}

func newNotifFixture(t *testing.T) *notifFixture {
	t.Helper()
	s, alice, bob, board := sharing(t)
	carolID := newUser(t, s, "carol")
	f := &notifFixture{s: s, alice: alice, bob: bob, carol: s.As(carolID), board: board, carolID: carolID,
		aliceID: alice.uid, bobID: bob.uid}
	share(t, alice, board, "bob@example.com", AccessEdit)
	share(t, alice, board, "carol@example.com", AccessView)
	sc, err := alice.Board(ctxS, board)
	if err != nil {
		t.Fatal(err)
	}
	f.month = newMonth(t, sc, 2026, 3)
	// One expense is enough: the example plantillas made several, so keep a single one with a known date.
	f.exec(t, `DELETE FROM fixed_expenses WHERE month_id=?`, f.month)
	if err := s.DB.QueryRow(`INSERT INTO fixed_expenses(month_id,category,concept,due_date,amount,status) VALUES(?,?,?,?,?,?) RETURNING id`,
		f.month, "Vivienda", "Arriendo", "2026-03-10", 1800000, "Pendiente").Scan(&f.expense); err != nil {
		t.Fatal(err)
	}
	f.at(t, "2026-03-01")
	return f
}

func titles(t *testing.T, a *Account) []string {
	t.Helper()
	list, err := a.Notifications(ctxS)
	if err != nil {
		t.Fatal(err)
	}
	out := []string{}
	for _, n := range list {
		out = append(out, n.Kind+": "+n.Title)
	}
	return out
}

func hasKind(t *testing.T, a *Account, kind string) *Notification {
	t.Helper()
	list, err := a.Notifications(ctxS)
	if err != nil {
		t.Fatal(err)
	}
	for _, n := range list {
		if n.Kind == kind {
			return &n
		}
	}
	return nil
}

func TestExpenseDueTomorrowIsAmberAndDueTodayIsRed(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-09")
	f.generate(t)
	n := hasKind(t, f.alice, NotifDueSoon)
	if n == nil || n.Severity != SevWarning || !strings.Contains(n.Title, "Arriendo vence mañana") || !strings.Contains(n.Detail, "$ 1.800.000") {
		t.Fatalf("day before: %+v", n)
	}
	if n.MonthID == nil || *n.MonthID != f.month || n.BoardID != f.board {
		t.Fatalf("link: %+v", n)
	}

	f.at(t, "2026-03-10")
	f.generate(t)
	if hasKind(t, f.alice, NotifDueSoon) != nil {
		t.Fatalf("the amber notice must give way to the red one: %v", titles(t, f.alice))
	}
	if n := hasKind(t, f.alice, NotifDueToday); n == nil || n.Severity != SevDanger {
		t.Fatalf("due day: %+v", n)
	}
}

func TestGeneratingTwiceDoesNotRepeatNotifications(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-09")
	f.generate(t)
	before := titles(t, f.alice)
	f.generate(t)
	f.generate(t)
	if after := titles(t, f.alice); len(after) != len(before) {
		t.Fatalf("before %v, after %v", before, after)
	}
}

func TestPayingTheExpenseRemovesItsNotifications(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-10")
	f.generate(t)
	if hasKind(t, f.alice, NotifDueToday) == nil {
		t.Fatal("expected a due notice")
	}
	f.exec(t, `UPDATE fixed_expenses SET status='Pagado' WHERE id=?`, f.expense)
	f.generate(t)
	if hasKind(t, f.alice, NotifDueToday) != nil || hasKind(t, f.bob, NotifDueToday) != nil {
		t.Fatal("a paid expense must leave the inbox")
	}
}

func TestChangingTheDueDateReplacesTheNotification(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-10")
	f.generate(t)
	f.exec(t, `UPDATE fixed_expenses SET due_date='2026-03-20' WHERE id=?`, f.expense)
	f.generate(t)
	if hasKind(t, f.alice, NotifDueToday) != nil {
		t.Fatal("the notice of the old date must go")
	}
}

func TestEditorsGetTheSameNoticesAsTheOwnerAndViewersOnlyTheShare(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-09")
	f.generate(t)
	for name, a := range map[string]*Account{"owner": f.alice, "editor": f.bob} {
		t.Run(name, func(t *testing.T) {
			if hasKind(t, a, NotifDueSoon) == nil {
				t.Errorf("misses the payment notice: %v", titles(t, a))
			}
		})
	}
	if got := titles(t, f.carol); len(got) != 1 || !strings.HasPrefix(got[0], NotifShared) {
		t.Fatalf("viewer sees %v, want only the share", got)
	}
	if n := hasKind(t, f.bob, NotifShared); n == nil || !strings.Contains(n.Detail, "puedes editarlo") || !strings.Contains(n.Title, "«") {
		t.Fatalf("share notice: %+v", n)
	}
	if hasKind(t, f.alice, NotifShared) != nil {
		t.Fatal("the owner must not be told about their own share")
	}
}

func TestSharingWritesNothingAndAnswersTheSameForAnyone(t *testing.T) {
	f := newNotifFixture(t)
	real, err := f.alice.ShareBoard(ctxS, f.board, "dave@example.com", AccessEdit)
	if err != nil {
		t.Fatal(err)
	}
	newUser(t, f.s, "erin")
	known, err := f.alice.ShareBoard(ctxS, f.board, "erin@example.com", AccessEdit)
	if err != nil {
		t.Fatal(err)
	}
	if real.Mode != known.Mode || real.ID == 0 || known.ID == 0 {
		t.Fatalf("answers differ: %+v %+v", real, known)
	}
	var n int
	if err := f.s.DB.QueryRow(`SELECT COUNT(*) FROM notifications`).Scan(&n); err != nil || n != 0 {
		t.Fatalf("sharing must not write notifications, got %d (%v)", n, err)
	}
	late := f.s.As(newUser(t, f.s, "dave"))
	f.generate(t)
	if hasKind(t, late, NotifShared) == nil {
		t.Fatalf("late sign-up: %v", titles(t, late))
	}
}

func TestSharesByUsernameMatchOnlyTheUsername(t *testing.T) {
	f := newNotifFixture(t)
	f.exec(t, `DELETE FROM board_shares`)
	share(t, f.alice, f.board, "erin@example.com", AccessEdit)
	erin := f.s.As(newUser(t, f.s, "erin"))
	erin.ByUsername = true
	if err := f.s.GenerateNotifications(ctxS, true); err != nil {
		t.Fatal(err)
	}
	if got := titles(t, erin); len(got) != 0 {
		t.Fatalf("an email share must not reach a username-mode account: %v", got)
	}
}

func TestRevokingAShareHidesAndDeletesTheNotifications(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-09")
	f.generate(t)
	// Removed behind the store's back, so nothing has been swept yet.
	f.exec(t, `DELETE FROM board_shares WHERE grantee='bob@example.com'`)
	if got := titles(t, f.bob); len(got) != 0 {
		t.Fatalf("after losing access bob still sees %v", got)
	}
	if n, err := f.bob.UnreadNotifications(ctxS); err != nil || n != 0 {
		t.Fatalf("unread %d (%v)", n, err)
	}
	f.generate(t)
	var rows int
	if err := f.s.DB.QueryRow(`SELECT COUNT(*) FROM notifications WHERE user_id=?`, f.bobID).Scan(&rows); err != nil || rows != 0 {
		t.Fatalf("the sweep must delete bob's rows, got %d (%v)", rows, err)
	}
}

func TestUnshareAndLeaveDeleteTheirNotificationsAtOnce(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-09")
	f.generate(t)
	shares, err := f.alice.ListShares(ctxS, f.board)
	if err != nil {
		t.Fatal(err)
	}
	for _, sh := range shares {
		if sh.Email == "bob@example.com" {
			if err := f.alice.Unshare(ctxS, f.board, sh.ID); err != nil {
				t.Fatal(err)
			}
		}
	}
	var rows int
	if err := f.s.DB.QueryRow(`SELECT COUNT(*) FROM notifications WHERE user_id=?`, f.bobID).Scan(&rows); err != nil || rows != 0 {
		t.Fatalf("bob keeps %d rows after being unshared (%v)", rows, err)
	}
	if err := f.carol.LeaveBoard(ctxS, f.board); err != nil {
		t.Fatal(err)
	}
	if err := f.s.DB.QueryRow(`SELECT COUNT(*) FROM notifications WHERE user_id=?`, f.carolID).Scan(&rows); err != nil || rows != 0 {
		t.Fatalf("carol keeps %d rows after leaving (%v)", rows, err)
	}
	if got := titles(t, f.alice); len(got) == 0 {
		t.Fatal("the owner's notifications must stay")
	}
}

func TestAViewerLoopholeIsClosedWhenTheModeDropsToView(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-09")
	f.generate(t)
	share(t, f.alice, f.board, "bob@example.com", AccessView)
	if hasKind(t, f.bob, NotifDueSoon) != nil {
		t.Fatalf("a viewer must not read payment notices: %v", titles(t, f.bob))
	}
}

func TestReadyToCloseAndMonthClosed(t *testing.T) {
	f := newNotifFixture(t)
	f.exec(t, `UPDATE fixed_expenses SET status='Pagado' WHERE id=?`, f.expense)
	f.at(t, "2026-03-15")
	f.generate(t)
	if n := hasKind(t, f.bob, NotifReadyToClose); n == nil || n.Title != "Ya puedes cerrar marzo 2026" || n.Severity != SevInfo {
		t.Fatalf("ready: %+v", n)
	}
	sc, err := f.alice.Board(ctxS, f.board)
	if err != nil {
		t.Fatal(err)
	}
	if err := sc.CloseMonth(ctxS, f.month, DestAhorro); err != nil {
		t.Fatal(err)
	}
	f.s.Now = nil // closed_at comes from the database's clock
	f.generate(t)
	if hasKind(t, f.alice, NotifReadyToClose) != nil {
		t.Fatal("a closed month is no longer ready to close")
	}
	for name, a := range map[string]*Account{"owner": f.alice, "editor": f.bob} {
		t.Run(name, func(t *testing.T) {
			if n := hasKind(t, a, NotifMonthClosed); n == nil || n.Title != "Se cerró marzo 2026" || n.Detail != "Destino: Ahorro" {
				t.Errorf("got %+v", n)
			}
		})
	}
	if err := sc.ReopenMonth(ctxS, f.month); err != nil {
		t.Fatal(err)
	}
	f.generate(t)
	if hasKind(t, f.alice, NotifMonthClosed) != nil {
		t.Fatal("a reopened month has no closure notice")
	}
}

func TestNoReadyNoticeWhileSomethingIsPendingOrForFutureMonths(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-15")
	f.generate(t)
	if hasKind(t, f.alice, NotifReadyToClose) != nil {
		t.Fatal("a Pendiente expense blocks closing")
	}
	f.exec(t, `UPDATE fixed_expenses SET status='Pagado' WHERE id=?`, f.expense)
	f.at(t, "2026-02-15")
	f.generate(t)
	if hasKind(t, f.alice, NotifReadyToClose) != nil {
		t.Fatal("a month that has not started is not announced")
	}
}

func TestOldClosuresAreNotAnnounced(t *testing.T) {
	f := newNotifFixture(t)
	f.exec(t, `UPDATE fixed_expenses SET status='Pagado' WHERE id=?`, f.expense)
	f.exec(t, `UPDATE months SET closed_at='2026-01-01 10:00:00', close_destination='Ahorro' WHERE id=?`, f.month)
	f.at(t, "2026-03-15")
	f.generate(t)
	if hasKind(t, f.alice, NotifMonthClosed) != nil {
		t.Fatal("closures older than a week are not announced")
	}
}

func (f *notifFixture) addDueDebt(t *testing.T) (*Scope, int64) {
	t.Helper()
	sc, err := f.alice.Board(ctxS, f.board)
	if err != nil {
		t.Fatal(err)
	}
	id := addDebt(t, sc, sampleDebt())
	f.exec(t, `UPDATE debts SET due_day=10, next_month='2026-03', payment=640000 WHERE id=?`, id)
	// Without its fixed expense the debt announces the cuota itself; debtlink_test.go covers the linked one.
	f.exec(t, `DELETE FROM fixed_expenses WHERE debt_id=?`, id)
	return sc, id
}

func debtNotice(t *testing.T, a *Account) *Notification {
	t.Helper()
	list, err := a.Notifications(ctxS)
	if err != nil {
		t.Fatal(err)
	}
	for i := range list {
		if list[i].DebtID != nil {
			return &list[i]
		}
	}
	return nil
}

func TestDebtCuotaNotices(t *testing.T) {
	for _, tc := range []struct {
		date, title, kind, severity string
	}{
		{"2026-03-06", "", "", ""},
		{"2026-03-07", "La cuota de Carro vence en 3 días", NotifDueSoon, SevWarning},
		{"2026-03-09", "La cuota de Carro vence mañana", NotifDueSoon, SevWarning},
		{"2026-03-10", "La cuota de Carro vence hoy", NotifDueToday, SevDanger},
		{"2026-03-11", "La cuota de Carro venció ayer", NotifOverdue, SevDanger},
		{"2026-03-14", "La cuota de Carro venció hace 4 días", NotifOverdue, SevDanger},
	} {
		t.Run(tc.date, func(t *testing.T) {
			f := newNotifFixture(t)
			_, id := f.addDueDebt(t)
			f.at(t, tc.date)
			f.generate(t)
			for name, a := range map[string]*Account{"owner": f.alice, "editor": f.bob} {
				n := debtNotice(t, a)
				if tc.title == "" {
					if n != nil {
						t.Errorf("%s: unexpected %+v", name, n)
					}
					continue
				}
				if n == nil || n.Title != tc.title || n.Kind != tc.kind || n.Severity != tc.severity || n.Detail != "Cuota 3 · $ 640.000" || *n.DebtID != id {
					t.Errorf("%s: got %+v", name, n)
				}
			}
		})
	}
}

func TestPayingTheCuotaRemovesItsNotice(t *testing.T) {
	f := newNotifFixture(t)
	sc, id := f.addDueDebt(t)
	f.at(t, "2026-03-10")
	f.generate(t)
	if debtNotice(t, f.alice) == nil {
		t.Fatal("expected a notice")
	}
	if err := sc.PayInstallment(ctxS, id, 3, debtToday); err != nil {
		t.Fatal(err)
	}
	f.generate(t)
	if n := debtNotice(t, f.alice); n != nil {
		t.Fatalf("paid cuota still notified: %+v", n)
	}
}

func TestReadDismissAndAgeing(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-09")
	f.generate(t)
	list, err := f.alice.Notifications(ctxS)
	if err != nil || len(list) == 0 {
		t.Fatalf("%v %v", list, err)
	}
	unread, _ := f.alice.UnreadNotifications(ctxS)
	if err := f.alice.MarkNotificationRead(ctxS, list[0].ID); err != nil {
		t.Fatal(err)
	}
	if now, _ := f.alice.UnreadNotifications(ctxS); now != unread-1 {
		t.Fatalf("unread %d -> %d", unread, now)
	}
	if err := f.alice.DismissNotification(ctxS, list[0].ID); err != nil {
		t.Fatal(err)
	}
	if got, _ := f.alice.Notifications(ctxS); len(got) != len(list)-1 {
		t.Fatalf("dismissed item still listed: %d of %d", len(got), len(list))
	}
	f.generate(t)
	if got, _ := f.alice.Notifications(ctxS); len(got) != len(list)-1 {
		t.Fatalf("dismissed item came back: %d", len(got))
	}
	f.exec(t, `UPDATE notifications SET read_at=? WHERE user_id=?`, f.s.Now().Add(-31*24*time.Hour).Unix(), f.aliceID)
	if got, _ := f.alice.Notifications(ctxS); len(got) != 0 {
		t.Fatalf("old read items are still shown: %v", got)
	}
}

func TestNotificationsOfOtherUsersAreNotFound(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-09")
	f.generate(t)
	list, _ := f.alice.Notifications(ctxS)
	other := f.s.As(newUser(t, f.s, "mallory"))
	if got, _ := other.Notifications(ctxS); len(got) != 0 {
		t.Fatalf("mallory sees %v", got)
	}
	if n, _ := other.UnreadNotifications(ctxS); n != 0 {
		t.Fatalf("mallory counts %d", n)
	}
	if err := other.MarkNotificationRead(ctxS, list[0].ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("read: %v", err)
	}
	if err := other.DismissNotification(ctxS, list[0].ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("dismiss: %v", err)
	}
	if got, _ := f.alice.Notifications(ctxS); len(got) != len(list) {
		t.Fatal("the owner's notices must survive the attempts")
	}
}

func TestBogotaDecidesWhatTodayIs(t *testing.T) {
	f := newNotifFixture(t)
	// 02:00 UTC on the 10th is still 21:00 on the 9th in Bogotá: the expense due on the 10th is due "tomorrow".
	f.s.Now = func() time.Time { return time.Date(2026, 3, 10, 2, 0, 0, 0, time.UTC) }
	f.generate(t)
	if hasKind(t, f.alice, NotifDueSoon) == nil || hasKind(t, f.alice, NotifDueToday) != nil {
		t.Fatalf("got %v", titles(t, f.alice))
	}
}

func TestCopFormat(t *testing.T) {
	for in, want := range map[int]string{0: "$ 0", 999: "$ 999", 1000: "$ 1.000", 1800000: "$ 1.800.000", 12345678: "$ 12.345.678"} {
		t.Run(want, func(t *testing.T) {
			if got := copFormat(in); got != want {
				t.Errorf("copFormat(%d)=%q want %q", in, got, want)
			}
		})
	}
}

func TestInactiveOwnersAreNotNotified(t *testing.T) {
	f := newNotifFixture(t)
	f.exec(t, `UPDATE users SET active=0 WHERE id=?`, f.aliceID)
	f.at(t, "2026-03-09")
	f.generate(t)
	var n int
	if err := f.s.DB.QueryRow(`SELECT COUNT(*) FROM notifications`).Scan(&n); err != nil || n != 0 {
		t.Fatalf("rows %d (%v)", n, err)
	}
}

func TestADismissedReadyNoticeStaysDismissedWhenTheMonthIsReadyAgain(t *testing.T) {
	f := newNotifFixture(t)
	f.exec(t, `UPDATE fixed_expenses SET status='Pagado' WHERE id=?`, f.expense)
	f.at(t, "2026-03-15")
	f.generate(t)
	n := hasKind(t, f.alice, NotifReadyToClose)
	if n == nil {
		t.Fatal("expected a ready notice")
	}
	if err := f.alice.DismissNotification(ctxS, n.ID); err != nil {
		t.Fatal(err)
	}
	f.exec(t, `UPDATE fixed_expenses SET status='Pendiente' WHERE id=?`, f.expense)
	f.generate(t)
	f.exec(t, `UPDATE fixed_expenses SET status='Pagado' WHERE id=?`, f.expense)
	f.generate(t)
	if hasKind(t, f.alice, NotifReadyToClose) != nil {
		t.Fatal("a dismissed notice came back")
	}
}

func TestAReadyNoticeIsHiddenWhileSomethingIsPendingAgain(t *testing.T) {
	f := newNotifFixture(t)
	f.exec(t, `UPDATE fixed_expenses SET status='Pagado' WHERE id=?`, f.expense)
	f.at(t, "2026-03-15")
	f.generate(t)
	f.exec(t, `UPDATE fixed_expenses SET status='Pendiente' WHERE id=?`, f.expense)
	if hasKind(t, f.alice, NotifReadyToClose) != nil {
		t.Fatal("the month is no longer ready to close")
	}
	if n, _ := f.alice.UnreadNotifications(ctxS); n != 0 {
		t.Fatalf("unread %d", n)
	}
	f.exec(t, `UPDATE fixed_expenses SET status='Pagado' WHERE id=?`, f.expense)
	if hasKind(t, f.alice, NotifReadyToClose) == nil {
		t.Fatal("ready again")
	}
}

func TestChangingAShareRefreshesItsText(t *testing.T) {
	f := newNotifFixture(t)
	f.generate(t)
	if n := hasKind(t, f.carol, NotifShared); n == nil || !strings.Contains(n.Detail, "solo puedes verlo") {
		t.Fatalf("before: %+v", n)
	}
	share(t, f.alice, f.board, "carol@example.com", AccessEdit)
	f.generate(t)
	if n := hasKind(t, f.carol, NotifShared); n == nil || !strings.Contains(n.Detail, "puedes editarlo") {
		t.Fatalf("after: %+v", n)
	}
	if got := titles(t, f.carol); len(got) != 1 {
		t.Fatalf("the notice must be refreshed, not repeated: %v", got)
	}
}

func TestReadingOrDismissingWithoutAccessIsNotFound(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-09")
	f.generate(t)
	n := hasKind(t, f.bob, NotifDueSoon)
	if n == nil {
		t.Fatal("expected a notice")
	}
	f.exec(t, `DELETE FROM board_shares WHERE grantee='bob@example.com'`)
	for name, call := range map[string]func() error{
		"read":    func() error { return f.bob.MarkNotificationRead(ctxS, n.ID) },
		"dismiss": func() error { return f.bob.DismissNotification(ctxS, n.ID) },
	} {
		t.Run(name, func(t *testing.T) {
			if err := call(); !errors.Is(err, ErrNotFound) {
				t.Fatalf("got %v", err)
			}
		})
	}
}

func TestOldHandledDueNoticesAreDeletedButRecentOnesStay(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-09")
	f.generate(t)
	f.exec(t, `UPDATE notifications SET read_at=1 WHERE kind='due_soon'`)
	f.generate(t)
	var n int
	if err := f.s.DB.QueryRow(`SELECT COUNT(*) FROM notifications WHERE kind='due_soon'`).Scan(&n); err != nil || n == 0 {
		t.Fatalf("a recent read notice must stay: %d (%v)", n, err)
	}
	f.at(t, "2026-04-19")
	f.generate(t)
	if err := f.s.DB.QueryRow(`SELECT COUNT(*) FROM notifications WHERE kind IN ('due_soon','due_today')`).Scan(&n); err != nil || n != 0 {
		t.Fatalf("old handled notices remain: %d (%v)", n, err)
	}
}

func TestNoticesGoWhenTheOwnerBecomesAnAdminOrIsDeactivated(t *testing.T) {
	for name, change := range map[string]func(*notifFixture, *testing.T){
		"role change": func(f *notifFixture, t *testing.T) {
			admin := RoleAdmin
			actor := Actor{ID: f.carolID, Name: "root"}
			if _, err := f.s.AdminUpdateUser(ctxS, actor, f.aliceID, UserUpdate{Role: &admin, Email: new(string)}); err != nil {
				t.Fatal(err)
			}
		},
		"deactivated": func(f *notifFixture, t *testing.T) { f.exec(t, `UPDATE users SET active=0 WHERE id=?`, f.aliceID) },
	} {
		t.Run(name, func(t *testing.T) {
			f := newNotifFixture(t)
			f.at(t, "2026-03-09")
			f.generate(t)
			change(f, t)
			f.generate(t)
			var n int
			if err := f.s.DB.QueryRow(`SELECT COUNT(*) FROM notifications WHERE user_id=?`, f.aliceID).Scan(&n); err != nil || n != 0 {
				t.Fatalf("alice keeps %d rows (%v)", n, err)
			}
		})
	}
}

func TestChangingTheRoleDeletesTheNoticesAtOnce(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-09")
	f.generate(t)
	admin := RoleAdmin
	if _, err := f.s.AdminUpdateUser(ctxS, Actor{ID: f.carolID, Name: "root"}, f.aliceID, UserUpdate{Role: &admin, Email: new(string)}); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := f.s.DB.QueryRow(`SELECT COUNT(*) FROM notifications WHERE user_id=?`, f.aliceID).Scan(&n); err != nil || n != 0 {
		t.Fatalf("alice keeps %d rows without a generator run (%v)", n, err)
	}
}

func drain(s *Store) { woken(s) }

func woken(s *Store) bool {
	select {
	case <-s.Wake():
		return true
	default:
		return false
	}
}

func TestSharingAnswersTheSameSignalForAnyoneAndSignalsCollapse(t *testing.T) {
	s, alice, _, board := sharing(t)
	newUser(t, s, "erin")
	drain(s)
	for _, who := range []string{"nobody@example.com", "erin@example.com"} {
		t.Run(who, func(t *testing.T) {
			share(t, alice, board, who, AccessEdit)
			if !woken(s) {
				t.Fatal("no signal after sharing")
			}
			if woken(s) {
				t.Fatal("one share must leave one signal")
			}
		})
	}
	share(t, alice, board, "a@example.com", AccessView)
	share(t, alice, board, "b@example.com", AccessView)
	if !woken(s) || woken(s) {
		t.Fatal("two shares in a row collapse into one signal")
	}
	if _, err := alice.ShareBoard(ctxS, board, "not an email", AccessView); err == nil {
		t.Fatal("expected an invalid share")
	}
	if woken(s) {
		t.Fatal("a refused share must not signal")
	}
}

func TestClosingAndReopeningAMonthSignalTheGenerator(t *testing.T) {
	f := newNotifFixture(t)
	f.exec(t, `UPDATE fixed_expenses SET status='Pagado' WHERE id=?`, f.expense)
	sc, err := f.alice.Board(ctxS, f.board)
	if err != nil {
		t.Fatal(err)
	}
	drain(f.s)
	if err := sc.CloseMonth(ctxS, f.month, DestAhorro); err != nil {
		t.Fatal(err)
	}
	if !woken(f.s) {
		t.Fatal("no signal after closing")
	}
	if err := sc.CloseMonth(ctxS, f.month, DestAhorro); err == nil {
		t.Fatal("expected a conflict closing twice")
	}
	if woken(f.s) {
		t.Fatal("a refused close must not signal")
	}
	if err := sc.ReopenMonth(ctxS, f.month); err != nil {
		t.Fatal(err)
	}
	if !woken(f.s) {
		t.Fatal("no signal after reopening")
	}
}

func TestAnAccountOrScopeWithoutAStoreCanStillAct(t *testing.T) {
	_, alice, _, board := sharing(t)
	bare := &Account{DB: alice.DB, uid: alice.uid}
	if _, err := bare.ShareBoard(ctxS, board, "x@example.com", AccessView); err != nil {
		t.Fatal(err)
	}
}

func TestPaymentsAreAnnouncedFromThreeDaysBefore(t *testing.T) {
	for _, tc := range []struct {
		date, kind, severity, expense, cuota string
		count                                int
	}{
		{"2026-03-06", "", "", "", "", 0},
		{"2026-03-07", NotifDueSoon, SevWarning, "Arriendo vence en 3 días", "La cuota de Carro vence en 3 días", 2},
		{"2026-03-08", NotifDueSoon, SevWarning, "Arriendo vence en 2 días", "La cuota de Carro vence en 2 días", 2},
		{"2026-03-09", NotifDueSoon, SevWarning, "Arriendo vence mañana", "La cuota de Carro vence mañana", 2},
		{"2026-03-10", NotifDueToday, SevDanger, "Arriendo vence hoy", "La cuota de Carro vence hoy", 2},
		{"2026-03-11", NotifOverdue, SevDanger, "Arriendo venció ayer", "La cuota de Carro venció ayer", 2},
		{"2026-03-14", NotifOverdue, SevDanger, "Arriendo venció hace 4 días", "La cuota de Carro venció hace 4 días", 2},
	} {
		t.Run(tc.date, func(t *testing.T) {
			f := newNotifFixture(t)
			f.addDueDebt(t)
			f.at(t, tc.date)
			f.generate(t)
			list, err := f.alice.Notifications(ctxS)
			if err != nil {
				t.Fatal(err)
			}
			if len(list) != tc.count {
				t.Fatalf("%d notices, want %d: %v", len(list), tc.count, titles(t, f.alice))
			}
			for _, n := range list {
				want := tc.expense
				if n.DebtID != nil {
					want = tc.cuota
				}
				if n.Title != want || n.Kind != tc.kind || n.Severity != tc.severity {
					t.Errorf("got %+v, want %q %s %s", n, want, tc.kind, tc.severity)
				}
			}
		})
	}
}

func TestEachCountdownStepBringsTheNoticeBackUnreadAtTheTop(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-07")
	f.generate(t)
	first := hasKind(t, f.alice, NotifDueSoon)
	if first == nil {
		t.Fatal("expected the first warning")
	}
	for _, date := range []string{"2026-03-08", "2026-03-09"} {
		t.Run(date, func(t *testing.T) {
			prev := hasKind(t, f.alice, NotifDueSoon)
			if err := f.alice.MarkNotificationRead(ctxS, prev.ID); err != nil {
				t.Fatal(err)
			}
			f.at(t, date)
			f.generate(t)
			n := hasKind(t, f.alice, NotifDueSoon)
			if n == nil || n.ID != first.ID || n.Read || n.Title == prev.Title || n.CreatedAt <= prev.CreatedAt {
				t.Fatalf("got %+v after %+v", n, prev)
			}
		})
	}
}

func TestADismissedWarningStaysDismissedThroughTheCountdown(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-07")
	f.generate(t)
	if err := f.alice.DismissNotification(ctxS, hasKind(t, f.alice, NotifDueSoon).ID); err != nil {
		t.Fatal(err)
	}
	f.at(t, "2026-03-08")
	f.generate(t)
	if n := hasKind(t, f.alice, NotifDueSoon); n != nil {
		t.Fatalf("a dismissed warning came back: %+v", n)
	}
	f.at(t, "2026-03-10")
	f.generate(t)
	if hasKind(t, f.alice, NotifDueToday) == nil {
		t.Fatal("the red notice of the due day is a new one")
	}
}

func TestEveryNotificationKindIsAllowedBySchemaAndOnlyThose(t *testing.T) {
	f := newNotifFixture(t)
	insert := func(kind, severity string) error {
		_, err := f.s.DB.Exec(`INSERT INTO notifications(user_id,board_id,kind,severity,title,dedupe_key,created_at) VALUES(?,?,?,?,?,?,1)`,
			f.aliceID, f.board, kind, severity, "x", kind+severity)
		return err
	}
	for _, kind := range []string{NotifDueSoon, NotifDueToday, NotifReadyToClose, NotifMonthClosed, NotifShared} {
		t.Run(kind, func(t *testing.T) {
			if err := insert(kind, SevInfo); err != nil {
				t.Fatal(err)
			}
		})
	}
	for _, sev := range []string{SevInfo, SevWarning, SevDanger} {
		t.Run(sev, func(t *testing.T) {
			if err := insert("probe", sev); err == nil {
				t.Fatal("an unknown kind must be refused")
			}
			if err := insert(NotifShared, sev); err != nil && sev != SevInfo {
				t.Fatal(err)
			}
		})
	}
	if err := insert(NotifShared, "loud"); err == nil {
		t.Fatal("an unknown severity must be refused")
	}
}

func TestWritesThatChangeWhatIsDueWakeTheGenerator(t *testing.T) {
	f := newNotifFixture(t)
	sc, err := f.alice.Board(ctxS, f.board)
	if err != nil {
		t.Fatal(err)
	}
	debt := addDebt(t, sc, sampleDebt())
	extra := &FixedExpense{MonthID: f.month, Category: "Otros", Concept: "Gimnasio", DueDate: "2026-03-12", Amount: 90000, Status: "Pendiente"}
	writes := []struct {
		name  string
		write func() error
	}{
		{"create expense", func() error { extra.ID = 0; return sc.SaveFixed(extra) }},
		{"edit expense", func() error { extra.Status = "Pagado"; return sc.SaveFixed(extra) }},
		{"delete expense", func() error { return sc.DeleteFixed(extra.ID) }},
		{"create month", func() error { _, err := sc.CreateMonth(2026, 4, false, FundSettings{}); return err }},
		{"create debt", func() error { _, err := sc.CreateDebt(ctxS, sampleDebt(), debtToday); return err }},
		{"edit debt", func() error { in := sampleDebt(); in.Name = "Moto"; return sc.UpdateDebt(ctxS, debt, in) }},
		{"pay cuota", func() error { return sc.PayInstallment(ctxS, debt, 3, debtToday) }},
		{"pay extra", func() error { return sc.PayExtra(ctxS, debt, 50, "2026-03-01", "plazo") }},
		{"undo", func() error { return sc.UndoDebtEntry(ctxS, debt) }},
		{"delete debt", func() error { return sc.DeleteDebt(ctxS, debt) }},
	}
	for _, w := range writes {
		t.Run(w.name, func(t *testing.T) {
			drain(f.s)
			if err := w.write(); err != nil {
				t.Fatal(err)
			}
			if !woken(f.s) {
				t.Fatal("no signal")
			}
		})
	}
	t.Run("refused write", func(t *testing.T) {
		drain(f.s)
		if err := sc.DeleteDebt(ctxS, 9999); err == nil {
			t.Fatal("expected not found")
		}
		if woken(f.s) {
			t.Fatal("a refused write must not signal")
		}
	})
}

func TestAnUnpaidExpenseTurnsOverdueAndTheDueDayNoticeGivesWay(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-10")
	f.generate(t)
	f.at(t, "2026-03-11")
	f.generate(t)
	if hasKind(t, f.alice, NotifDueToday) != nil {
		t.Fatalf("\"vence hoy\" must not outlive the day: %v", titles(t, f.alice))
	}
	if n := hasKind(t, f.alice, NotifOverdue); n == nil || n.Read {
		t.Fatalf("overdue: %+v", n)
	}
}

func TestOverdueKeepsItsReadStateWhileTheDaysGoUp(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-11")
	f.generate(t)
	first := hasKind(t, f.alice, NotifOverdue)
	if first == nil {
		t.Fatal("expected an overdue notice")
	}
	if err := f.alice.MarkNotificationRead(ctxS, first.ID); err != nil {
		t.Fatal(err)
	}
	f.at(t, "2026-03-13")
	f.generate(t)
	n := hasKind(t, f.alice, NotifOverdue)
	if n == nil || n.ID != first.ID || !n.Read || n.Title != "Arriendo venció hace 3 días" {
		t.Fatalf("got %+v", n)
	}
}

func TestOverdueGoesWhenPaidAndStaysGoneWhenDismissed(t *testing.T) {
	for name, handle := range map[string]func(*notifFixture, *testing.T){
		"paid": func(f *notifFixture, t *testing.T) {
			f.exec(t, `UPDATE fixed_expenses SET status='Pagado' WHERE id=?`, f.expense)
		},
		"dismissed": func(f *notifFixture, t *testing.T) {
			if err := f.alice.DismissNotification(ctxS, hasKind(t, f.alice, NotifOverdue).ID); err != nil {
				t.Fatal(err)
			}
		},
	} {
		t.Run(name, func(t *testing.T) {
			f := newNotifFixture(t)
			f.at(t, "2026-03-11")
			f.generate(t)
			handle(f, t)
			f.at(t, "2026-03-20")
			f.generate(t)
			if n := hasKind(t, f.alice, NotifOverdue); n != nil {
				t.Fatalf("still there: %+v", n)
			}
		})
	}
}

func TestOverdueIsNotShownToViewersOrForClosedMonths(t *testing.T) {
	f := newNotifFixture(t)
	f.at(t, "2026-03-11")
	f.generate(t)
	if hasKind(t, f.carol, NotifOverdue) != nil {
		t.Fatal("a viewer must not read payment notices")
	}
	f.exec(t, `UPDATE months SET closed_at='2026-03-11 10:00:00' WHERE id=?`, f.month)
	f.generate(t)
	if hasKind(t, f.alice, NotifOverdue) != nil {
		t.Fatal("a closed month has nothing overdue")
	}
}
