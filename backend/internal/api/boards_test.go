package api

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"finanzas/internal/store"
)

func TestBoardRoutes(t *testing.T) {
	h, s := newServer(t)

	w := do(t, h, "GET", "/api/boards", "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"name":"Personal"`) {
		t.Fatalf("list: %d %s", w.Code, w.Body)
	}
	w = do(t, h, "POST", "/api/boards", `{"name":"Casa"}`)
	if w.Code != http.StatusCreated {
		t.Fatalf("create: %d %s", w.Code, w.Body)
	}
	casa := "/api/boards/" + itoa(int(decodeBody[store.Board](t, w).ID))
	createMonth(t, h, 2026, 1)
	if w := do(t, h, "GET", casa+"/months", ""); strings.TrimSpace(w.Body.String()) != "[]" {
		t.Fatalf("the new board has no months: %s", w.Body)
	}
	if w := do(t, h, "PUT", casa, `{"name":"Hogar"}`); w.Code != 200 || !strings.Contains(w.Body.String(), "Hogar") {
		t.Fatalf("rename: %d %s", w.Code, w.Body)
	}
	for _, c := range []struct {
		method, path, body string
		want               int
	}{
		{"POST", "/api/boards", `{"name":""}`, 400},
		{"POST", "/api/boards", `nope`, 400},
		{"PUT", "/api/boards/999", `{"name":"x"}`, 404},
		{"GET", "/api/boards/999/months", "", 404},
		{"GET", "/api/boards/abc/debts", "", 404},
		{"GET", "/api/months", "", 404},
		{"DELETE", casa, "", 204},
		{"DELETE", "/api/boards/1", "", 409},
	} {
		if w := do(t, h, c.method, c.path, c.body); w.Code != c.want {
			t.Errorf("%s %s %s: %d %s, want %d", c.method, c.path, c.body, w.Code, w.Body, c.want)
		}
	}

	// Another user's board is not found.
	u, err := s.CreateUser(context.Background(), store.NewUser{Username: "other", Email: "other@example.com", Role: store.RoleUser, PasswordHash: "unused"})
	if err != nil {
		t.Fatal(err)
	}
	theirs, err := s.As(u.ID).ListBoards(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if w := do(t, h, "GET", "/api/boards/"+itoa(int(theirs[0].ID))+"/months", ""); w.Code != 404 {
		t.Errorf("foreign board: %d %s", w.Code, w.Body)
	}
}
