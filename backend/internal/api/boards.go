package api

import (
	"net/http"
	"strconv"
	"strings"

	"finanzas/internal/store"
)

// boardRoutes registers the board endpoints and returns the function that registers financial routes. A financial
// route is written as /api/x and served at /api/boards/{board}/x: it needs a user session and receives the data of
// that board, which must be one of theirs.
func (a *API) boardRoutes(mux *http.ServeMux) func(string, func(http.ResponseWriter, *http.Request, *store.Scope)) {
	account := func(pattern string, h func(w http.ResponseWriter, r *http.Request, acc *store.Account)) {
		mux.HandleFunc(pattern, a.requireRole(store.RoleUser, func(w http.ResponseWriter, r *http.Request, u *store.User) {
			h(w, r, a.S.As(u.ID))
		}))
	}
	account("GET /api/boards", func(w http.ResponseWriter, r *http.Request, acc *store.Account) {
		boards, err := acc.ListBoards(r.Context())
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusOK, boards)
	})
	// named handles a write whose body is the board's name and icon.
	named := func(status int, save func(*http.Request, *store.Account, string, string) (store.Board, error)) func(http.ResponseWriter, *http.Request, *store.Account) {
		return func(w http.ResponseWriter, r *http.Request, acc *store.Account) {
			var in struct {
				Name string `json:"name"`
				Icon string `json:"icon"`
			}
			if !decode(w, r, &in) {
				return
			}
			b, err := save(r, acc, in.Name, in.Icon)
			if err != nil {
				fail(w, err)
				return
			}
			writeJSON(w, status, b)
		}
	}
	account("POST /api/boards", named(http.StatusCreated, func(r *http.Request, acc *store.Account, name, icon string) (store.Board, error) {
		return acc.CreateBoard(r.Context(), name, icon)
	}))
	account("PUT /api/boards/{board}", named(http.StatusOK, func(r *http.Request, acc *store.Account, name, icon string) (store.Board, error) {
		return acc.UpdateBoard(r.Context(), boardID(r), name, icon)
	}))
	account("DELETE /api/boards/{board}", func(w http.ResponseWriter, r *http.Request, acc *store.Account) {
		if err := acc.DeleteBoard(r.Context(), boardID(r)); err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusNoContent, nil)
	})

	return func(pattern string, h func(w http.ResponseWriter, r *http.Request, sc *store.Scope)) {
		account(strings.Replace(pattern, "/api/", "/api/boards/{board}/", 1), func(w http.ResponseWriter, r *http.Request, acc *store.Account) {
			sc, err := acc.Board(r.Context(), boardID(r))
			if err != nil {
				fail(w, err)
				return
			}
			h(w, r, sc)
		})
	}
}

func boardID(r *http.Request) int64 {
	id, _ := strconv.ParseInt(r.PathValue("board"), 10, 64)
	return id
}
