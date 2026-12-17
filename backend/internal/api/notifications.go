package api

import (
	"net/http"

	"finanzas/internal/store"
)

// notificationRoutes registers the inbox. It belongs to the person, not to a board: it gathers what happens in every
// board they can edit. Reading never writes, and each answer only holds the signed-in user's own notifications.
func (a *API) notificationRoutes(mux *http.ServeMux) {
	route := func(pattern string, h func(w http.ResponseWriter, r *http.Request, acc *store.Account)) {
		mux.HandleFunc(pattern, a.requireRole(store.RoleUser, func(w http.ResponseWriter, r *http.Request, u *store.User) {
			acc := a.S.As(u.ID)
			acc.ByUsername = !a.external()
			h(w, r, acc)
		}))
	}
	route("GET /api/notifications", func(w http.ResponseWriter, r *http.Request, acc *store.Account) {
		list, err := acc.Notifications(r.Context())
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusOK, list)
	})
	route("GET /api/notifications/count", func(w http.ResponseWriter, r *http.Request, acc *store.Account) {
		n, err := acc.UnreadNotifications(r.Context())
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]int{"unread": n})
	})
	route("POST /api/notifications/{id}/read", func(w http.ResponseWriter, r *http.Request, acc *store.Account) {
		if err := acc.MarkNotificationRead(r.Context(), pathID(r)); err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusNoContent, nil)
	})
	route("POST /api/notifications/{id}/dismiss", func(w http.ResponseWriter, r *http.Request, acc *store.Account) {
		if err := acc.DismissNotification(r.Context(), pathID(r)); err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusNoContent, nil)
	})
}
