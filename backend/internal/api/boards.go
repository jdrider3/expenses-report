package api

import (
	"net/http"
	"strconv"
	"strings"

	"finanzas/internal/store"
)

// boardRoutes registers the board endpoints and returns the function that registers financial routes. A financial
// route is written as /api/x and served at /api/boards/{board}/x: it needs a user session and receives the data of
// that board, which must be theirs or shared with them. A board shared for viewing only accepts GET.
func (a *API) boardRoutes(mux *http.ServeMux) func(string, func(http.ResponseWriter, *http.Request, *store.Scope)) {
	account := func(pattern string, h func(w http.ResponseWriter, r *http.Request, acc *store.Account)) {
		mux.HandleFunc(pattern, a.requireRole(store.RoleUser, func(w http.ResponseWriter, r *http.Request, u *store.User) {
			acc := a.S.As(u.ID)
			acc.ByUsername = !a.external()
			h(w, r, acc)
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

	account("GET /api/boards/{board}/shares", func(w http.ResponseWriter, r *http.Request, acc *store.Account) {
		shares, err := acc.ListShares(r.Context(), boardID(r))
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusOK, shares)
	})
	// The answer is the same whether or not the person has an account: it must not reveal who does.
	account("PUT /api/boards/{board}/shares", func(w http.ResponseWriter, r *http.Request, acc *store.Account) {
		var in struct {
			Email string `json:"email"`
			Mode  string `json:"mode"`
		}
		if !decodeStrict(w, r, &in) {
			return
		}
		share, err := acc.ShareBoard(r.Context(), boardID(r), in.Email, in.Mode)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusOK, share)
	})
	account("DELETE /api/boards/{board}/shares/{id}", func(w http.ResponseWriter, r *http.Request, acc *store.Account) {
		if err := acc.Unshare(r.Context(), boardID(r), pathID(r)); err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusNoContent, nil)
	})
	account("DELETE /api/boards/{board}/membership", func(w http.ResponseWriter, r *http.Request, acc *store.Account) {
		if err := acc.LeaveBoard(r.Context(), boardID(r)); err != nil {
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
			// Every financial change is a non-GET request, so viewers are stopped here for all of them at once.
			if sc.ReadOnly && r.Method != http.MethodGet && r.Method != http.MethodHead {
				writeJSON(w, http.StatusForbidden, map[string]string{"error": "este tablero es de solo lectura", "code": "read_only"})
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
