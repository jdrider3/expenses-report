package api

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"finanzas/internal/store"
)

func TestShareRoutes(t *testing.T) {
	h, s := newServer(t)
	ctx := context.Background()

	// The signed-in user shares their first board (without a provider, by username).
	w := do(t, h, "PUT", "/api/boards/1/shares", `{"email":"nobody","mode":"edit"}`)
	if w.Code != http.StatusOK {
		t.Fatalf("share with an unknown name: %d %s", w.Code, w.Body)
	}
	id := itoa(int(decodeBody[store.Share](t, w).ID))
	if w := do(t, h, "GET", "/api/boards/1/shares", ""); w.Code != 200 || !strings.Contains(w.Body.String(), `"email":"nobody"`) {
		t.Fatalf("list: %d %s", w.Code, w.Body)
	}

	// Someone else shares a board with the signed-in user, first to view only.
	other, err := s.CreateUser(ctx, store.NewUser{Username: "other", Email: "other@example.com", Role: store.RoleUser, PasswordHash: "unused"})
	if err != nil {
		t.Fatal(err)
	}
	me := decodeBody[store.User](t, do(t, h, "GET", "/api/auth/me", ""))
	theirs, err := s.As(other.ID).ListBoards(ctx)
	if err != nil {
		t.Fatal(err)
	}
	board := theirs[0].ID
	path := "/api/boards/" + itoa(int(board))
	set := func(mode string) {
		t.Helper()
		them := s.As(other.ID)
		them.ByUsername = true
		if _, err := them.ShareBoard(ctx, board, me.Username, mode); err != nil {
			t.Fatal(err)
		}
	}
	check := func(method, url, body string, want int) {
		t.Helper()
		if w := do(t, h, method, url, body); w.Code != want {
			t.Errorf("%s %s: %d %s, want %d", method, url, w.Code, w.Body, want)
		}
	}
	month := `{"year":2026,"month":1,"frequency":"Mensual"}`

	set(store.AccessView)
	check("GET", path+"/months", "", 200)
	check("GET", path+"/debts", "", 200)
	if w := do(t, h, "POST", path+"/months", month); w.Code != 403 || !strings.Contains(w.Body.String(), "read_only") {
		t.Errorf("viewer write: %d %s", w.Code, w.Body)
	}
	check("DELETE", path+"/months/1", "", 403)
	check("PUT", path+"/templates/savings", `{}`, 403)

	set(store.AccessEdit)
	check("POST", path+"/months", month, 201)
	// Board-level actions stay with the owner.
	check("PUT", path, `{"name":"Mío"}`, 404)
	check("DELETE", path, "", 404)
	check("GET", path+"/shares", "", 404)
	check("PUT", path+"/shares", `{"email":"x","mode":"view"}`, 404)

	check("PUT", "/api/boards/1/shares", `{"email":"x","mode":"nope"}`, 400)
	check("PUT", "/api/boards/1/shares", `{"extra":1}`, 400)
	check("DELETE", "/api/boards/1/shares/"+id, "", 204)
	check("DELETE", "/api/boards/1/shares/"+id, "", 404)
	check("DELETE", path+"/membership", "", 204)
	check("DELETE", path+"/membership", "", 404)
	check("GET", path+"/months", "", 404)
}
