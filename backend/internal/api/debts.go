package api

import (
	"net/http"
	"time"

	"finanzas/internal/store"
)

// debtRoutes registers the debts endpoints. Every change answers with the debt as it is now.
func debtRoutes(data func(string, func(http.ResponseWriter, *http.Request, *store.Scope))) {
	answer := func(w http.ResponseWriter, r *http.Request, sc *store.Scope, status int, id int64) {
		d, err := sc.GetDebt(r.Context(), id)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, status, d)
	}
	// changed answers with the debt in the path after a write on it.
	changed := func(w http.ResponseWriter, r *http.Request, sc *store.Scope, err error) {
		if err != nil {
			fail(w, err)
			return
		}
		answer(w, r, sc, http.StatusOK, pathID(r))
	}

	data("GET /api/debts", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		list, err := sc.ListDebts(r.Context())
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusOK, list)
	})
	data("POST /api/debts", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		var in store.DebtInput
		if !decode(w, r, &in) {
			return
		}
		id, err := sc.CreateDebt(r.Context(), in, time.Now())
		if err != nil {
			fail(w, err)
			return
		}
		answer(w, r, sc, http.StatusCreated, id)
	})
	data("GET /api/debts/{id}", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		answer(w, r, sc, http.StatusOK, pathID(r))
	})
	data("PUT /api/debts/{id}", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		var in store.DebtInput
		if !decode(w, r, &in) {
			return
		}
		changed(w, r, sc, sc.UpdateDebt(r.Context(), pathID(r), in))
	})
	data("DELETE /api/debts/{id}", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		if err := sc.DeleteDebt(r.Context(), pathID(r)); err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusNoContent, nil)
	})
	data("POST /api/debts/{id}/payments", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		var in struct {
			Number int `json:"number"`
		}
		if !decode(w, r, &in) {
			return
		}
		changed(w, r, sc, sc.PayInstallment(r.Context(), pathID(r), in.Number, time.Now()))
	})
	data("POST /api/debts/{id}/abonos", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		var in struct {
			Amount   int    `json:"amount"`
			Date     string `json:"date"`
			Strategy string `json:"strategy"`
		}
		if !decode(w, r, &in) {
			return
		}
		changed(w, r, sc, sc.PayExtra(r.Context(), pathID(r), in.Amount, in.Date, in.Strategy))
	})
	data("DELETE /api/debts/{id}/entries/last", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		changed(w, r, sc, sc.UndoDebtEntry(r.Context(), pathID(r)))
	})
}
