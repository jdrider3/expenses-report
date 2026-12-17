package api

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"finanzas/internal/store"
)

func TestNotificationRoutes(t *testing.T) {
	h, s := newServer(t)
	if w := do(t, h, "GET", "/api/notifications", ""); w.Code != 200 || strings.TrimSpace(w.Body.String()) != "[]" {
		t.Fatalf("empty inbox: %d %s", w.Code, w.Body)
	}
	if w := do(t, h, "GET", "/api/notifications/count", ""); w.Code != 200 || !strings.Contains(w.Body.String(), `"unread":0`) {
		t.Fatalf("empty count: %d %s", w.Code, w.Body)
	}

	// An expense due today, in Bogotá's calendar.
	month := createMonth(t, h, 2026, 3)
	if _, err := s.DB.Exec(`DELETE FROM fixed_expenses WHERE month_id=?`, month.Month.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.DB.Exec(`INSERT INTO fixed_expenses(month_id,category,concept,due_date,amount,status) VALUES(?,?,?,?,?,?)`,
		month.Month.ID, "Vivienda", "Arriendo", "2026-03-10", 1800000, "Pendiente"); err != nil {
		t.Fatal(err)
	}
	s.Now = func() time.Time { return time.Date(2026, 3, 10, 17, 0, 0, 0, time.UTC) }
	if err := s.GenerateNotifications(t.Context(), true); err != nil {
		t.Fatal(err)
	}

	w := do(t, h, "GET", "/api/notifications", "")
	list := decodeBody[[]store.Notification](t, w)
	if w.Code != 200 || len(list) != 1 || list[0].Kind != store.NotifDueToday || list[0].Severity != "danger" ||
		list[0].Title != "Arriendo vence hoy" || list[0].BoardName != "Personal" || list[0].MonthID == nil || list[0].Read {
		t.Fatalf("inbox: %d %s", w.Code, w.Body)
	}
	if w := do(t, h, "GET", "/api/notifications/count", ""); !strings.Contains(w.Body.String(), `"unread":1`) {
		t.Fatalf("count: %s", w.Body)
	}

	id := "/api/notifications/" + itoa(int(list[0].ID))
	if w := do(t, h, "POST", id+"/read", `{}`); w.Code != http.StatusNoContent {
		t.Fatalf("read: %d %s", w.Code, w.Body)
	}
	if w := do(t, h, "GET", "/api/notifications/count", ""); !strings.Contains(w.Body.String(), `"unread":0`) {
		t.Fatalf("count after read: %s", w.Body)
	}
	if w := do(t, h, "POST", id+"/dismiss", `{}`); w.Code != http.StatusNoContent {
		t.Fatalf("dismiss: %d %s", w.Code, w.Body)
	}
	if w := do(t, h, "GET", "/api/notifications", ""); strings.TrimSpace(w.Body.String()) != "[]" {
		t.Fatalf("dismissed item still listed: %s", w.Body)
	}
}

func TestNotificationsOfAnotherUserAreNotFound(t *testing.T) {
	h, s := newServer(t)
	other, err := s.CreateUser(t.Context(), store.NewUser{Username: "other", Email: "other@example.com", Role: store.RoleUser, PasswordHash: "unused"})
	if err != nil {
		t.Fatal(err)
	}
	boards, err := s.As(other.ID).ListBoards(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	var nid int64
	if err := s.DB.QueryRow(`INSERT INTO notifications(user_id,board_id,kind,severity,title,dedupe_key,created_at) VALUES(?,?,?,?,?,?,?) RETURNING id`,
		other.ID, boards[0].ID, "shared", "info", "x", "k", 1).Scan(&nid); err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct{ method, path string }{
		{"POST", "/api/notifications/" + itoa(int(nid)) + "/read"},
		{"POST", "/api/notifications/" + itoa(int(nid)) + "/dismiss"},
		{"POST", "/api/notifications/999/read"},
	} {
		t.Run(c.method+" "+c.path, func(t *testing.T) {
			if w := do(t, h, c.method, c.path, `{}`); w.Code != http.StatusNotFound {
				t.Errorf("%d %s", w.Code, w.Body)
			}
		})
	}
	if w := do(t, h, "GET", "/api/notifications", ""); strings.TrimSpace(w.Body.String()) != "[]" {
		t.Fatalf("the signed-in user sees %s", w.Body)
	}
}
