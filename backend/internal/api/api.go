package api

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"

	"finanzas/internal/store"
)

type API struct{ S *store.Store }

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if v != nil {
		_ = json.NewEncoder(w).Encode(v)
	}
}

func fail(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no encontrado"})
	case errors.Is(err, store.ErrConflict):
		writeJSON(w, http.StatusConflict, map[string]string{"error": err.Error()})
	case errors.Is(err, store.ErrInvalid):
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
	default:
		log.Printf("error: %v", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "error interno"})
	}
}

func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "JSON inválido"})
		return false
	}
	return true
}

func pathID(r *http.Request) int64 {
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	return id
}

// Handler returns the routes under /api.
func (a *API) Handler() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/months", func(w http.ResponseWriter, r *http.Request) {
		m, err := a.S.ListMonths()
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, m)
	})
	mux.HandleFunc("POST /api/months", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Year         int  `json:"year"`
			Month        int  `json:"month"`
			CopyPrevious bool `json:"copyPrevious"`
			// Starting Ahorro of the month; omitted means the plantilla default. Never edited afterwards.
			SavingsBase *int `json:"savingsBase"`
			// Budget for Otros gastos: fixed for the month, set only here.
			store.FundSettings
		}
		if !decode(w, r, &in) {
			return
		}
		id, err := a.S.CreateMonthWithSavings(r.Context(), in.Year, in.Month, in.CopyPrevious, in.FundSettings, in.SavingsBase)
		if err != nil {
			fail(w, err)
			return
		}
		d, err := a.S.GetMonth(id)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusCreated, d)
	})
	mux.HandleFunc("GET /api/months/{id}", func(w http.ResponseWriter, r *http.Request) {
		d, err := a.S.GetMonth(pathID(r))
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, d)
	})
	mux.HandleFunc("POST /api/months/{id}/close", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Destination string `json:"destination"`
		}
		if !decode(w, r, &in) {
			return
		}
		id := pathID(r)
		if err := a.S.CloseMonth(r.Context(), id, in.Destination); err != nil {
			fail(w, err)
			return
		}
		d, err := a.S.GetMonth(id)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, d)
	})
	mux.HandleFunc("POST /api/months/{id}/reopen", func(w http.ResponseWriter, r *http.Request) {
		id := pathID(r)
		if err := a.S.ReopenMonth(r.Context(), id); err != nil {
			fail(w, err)
			return
		}
		d, err := a.S.GetMonth(id)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, d)
	})
	mux.HandleFunc("DELETE /api/months/{id}", func(w http.ResponseWriter, r *http.Request) {
		if err := a.S.DeleteMonth(pathID(r)); err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusNoContent, nil)
	})

	// Generic create/update/delete wiring for entities with a Save/Delete pair.
	crud := func(base string, newT func() (any, func(id int64)), save func(any) error, del func(int64) error) {
		mux.HandleFunc("POST "+base, func(w http.ResponseWriter, r *http.Request) {
			v, setID := newT()
			if !decode(w, r, v) {
				return
			}
			setID(0)
			if err := save(v); err != nil {
				fail(w, err)
				return
			}
			writeJSON(w, http.StatusCreated, v)
		})
		mux.HandleFunc("PUT "+base+"/{id}", func(w http.ResponseWriter, r *http.Request) {
			v, setID := newT()
			if !decode(w, r, v) {
				return
			}
			id := pathID(r)
			if id == 0 {
				fail(w, store.ErrInvalid)
				return
			}
			setID(id)
			if err := save(v); err != nil {
				fail(w, err)
				return
			}
			writeJSON(w, 200, v)
		})
		mux.HandleFunc("DELETE "+base+"/{id}", func(w http.ResponseWriter, r *http.Request) {
			if err := del(pathID(r)); err != nil {
				fail(w, err)
				return
			}
			writeJSON(w, http.StatusNoContent, nil)
		})
	}

	crud("/api/fixed-expenses", func() (any, func(int64)) {
		v := &store.FixedExpense{}
		return v, func(id int64) { v.ID = id }
	}, func(v any) error { return a.S.SaveFixed(v.(*store.FixedExpense)) }, a.S.DeleteFixed)

	crud("/api/incomes", func() (any, func(int64)) {
		v := &store.Income{}
		return v, func(id int64) { v.ID = id }
	}, func(v any) error { return a.S.SaveIncome(v.(*store.Income)) }, a.S.DeleteIncome)

	crud("/api/variable-expenses", func() (any, func(int64)) {
		v := &store.VariableExpense{}
		return v, func(id int64) { v.ID = id }
	}, func(v any) error { return a.S.SaveVariable(v.(*store.VariableExpense)) }, a.S.DeleteVariable)

	crud("/api/templates/fixed", func() (any, func(int64)) {
		v := &store.FixedTemplate{}
		return v, func(id int64) { v.ID = id }
	}, func(v any) error { return a.S.SaveFixedTemplate(v.(*store.FixedTemplate)) }, a.S.DeleteFixedTemplate)

	crud("/api/templates/income", func() (any, func(int64)) {
		v := &store.IncomeTemplate{}
		return v, func(id int64) { v.ID = id }
	}, func(v any) error { return a.S.SaveIncomeTemplate(v.(*store.IncomeTemplate)) }, a.S.DeleteIncomeTemplate)

	mux.HandleFunc("GET /api/templates/fixed", func(w http.ResponseWriter, r *http.Request) {
		t, err := a.S.ListFixedTemplates()
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, t)
	})
	mux.HandleFunc("GET /api/templates/income", func(w http.ResponseWriter, r *http.Request) {
		t, err := a.S.ListIncomeTemplates()
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, t)
	})

	mux.HandleFunc("GET /api/templates/savings", func(w http.ResponseWriter, r *http.Request) {
		v, err := a.S.GetSavingsSettings(r.Context())
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, v)
	})
	mux.HandleFunc("PUT /api/templates/savings", func(w http.ResponseWriter, r *http.Request) {
		var in store.SavingsSettings
		if !decode(w, r, &in) {
			return
		}
		if err := a.S.SaveSavingsSettings(r.Context(), in); err != nil {
			fail(w, err)
			return
		}
		v, err := a.S.GetSavingsSettings(r.Context())
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, v)
	})

	mux.HandleFunc("GET /api/templates/fund", func(w http.ResponseWriter, r *http.Request) {
		f, err := a.S.GetFundSettings(r.Context())
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, f)
	})
	mux.HandleFunc("PUT /api/templates/fund", func(w http.ResponseWriter, r *http.Request) {
		var in store.FundSettings
		if !decode(w, r, &in) {
			return
		}
		if err := a.S.SaveFundSettings(r.Context(), in); err != nil {
			fail(w, err)
			return
		}
		f, err := a.S.GetFundSettings(r.Context())
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, f)
	})

	return guard(mux)
}
