package api

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/netip"
	"strconv"
	"sync"

	"finanzas/internal/auth"
	"finanzas/internal/store"
)

// API serves the JSON API. Every route except the login ones needs a session; financial routes need the
// "user" role and act on that user's data only, and /api/admin routes need the "admin" role.
type API struct {
	S *store.Store
	// SecureCookies marks the session cookie Secure; set it when the app is served over https.
	SecureCookies bool
	// Google and Microsoft sign people in when set (either or both), and then only the admin signs in with a password.
	// Nil leaves that provider off.
	Google    SignInProvider
	Microsoft SignInProvider
	// BaseURL is the address the app is served at (BASE_URL). A real site (not localhost) accepts only its own host
	// and origin and sends HSTS when it is https; empty or localhost keeps the local development rules.
	BaseURL string
	// TrustedProxies are the reverse proxies (TRUSTED_PROXIES) whose X-Forwarded-For header is believed. Empty means
	// the header is ignored and the connection's own address is the client.
	TrustedProxies []netip.Prefix

	// MaxUsers (MAX_USERS) lets anyone with a Google or Microsoft account create theirs, until there are this many regular
	// accounts. Zero leaves signup off, and so does having no provider.
	MaxUsers int

	limitersOnce sync.Once
	byIP, byUser *auth.Limiter
	// signups bounds how many accounts one address may create per day.
	signups *auth.Limiter
	// verify bounds how many password checks run at once (each allocates 64 MiB). Tests may replace it
	// before the first request.
	verify *auth.Gate
}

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
	case errors.Is(err, store.ErrInvalid), errors.Is(err, auth.ErrPasswordPolicy):
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
	default:
		log.Printf("error: %v", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "error interno"})
	}
}

// decode reads one JSON value from the body (at most 1 MiB, nothing after it). Unknown fields are ignored, so
// older clients keep working; credential endpoints use decodeStrict.
func decode(w http.ResponseWriter, r *http.Request, v any) bool { return decodeJSON(w, r, v, false) }

// decodeStrict is decode that also rejects fields the endpoint does not know.
func decodeStrict(w http.ResponseWriter, r *http.Request, v any) bool {
	return decodeJSON(w, r, v, true)
}

func decodeJSON(w http.ResponseWriter, r *http.Request, v any, strict bool) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	dec := json.NewDecoder(r.Body)
	if strict {
		dec.DisallowUnknownFields()
	}
	err := dec.Decode(v)
	if err == nil {
		if _, next := dec.Token(); !errors.Is(next, io.EOF) {
			err = errors.New("data after the JSON value")
		}
	}
	if err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "cuerpo demasiado grande"})
			return false
		}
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
	a.authRoutes(mux)
	data := a.boardRoutes(mux)
	a.notificationRoutes(mux)

	data("GET /api/months", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		m, err := sc.ListMonths()
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, m)
	})
	data("POST /api/months", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		var in struct {
			Year         int  `json:"year"`
			Month        int  `json:"month"`
			CopyPrevious bool `json:"copyPrevious"`
			// Fixed Ahorro of the month; omitted means the plantilla default.
			SavingsBase *int `json:"savingsBase"`
			// Budget for Gastos del día a día: fixed for the month, set only here.
			store.FundSettings
		}
		if !decode(w, r, &in) {
			return
		}
		id, err := sc.CreateMonthWithSavings(r.Context(), in.Year, in.Month, in.CopyPrevious, in.FundSettings, in.SavingsBase)
		if err != nil {
			fail(w, err)
			return
		}
		d, err := sc.GetMonth(id)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusCreated, d)
	})
	data("GET /api/months/{id}", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		d, err := sc.GetMonth(pathID(r))
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, d)
	})
	data("PUT /api/months/{id}/savings", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		// Each field is optional: the one that is missing stays as it is.
		var in struct {
			SavingsBase *int `json:"savingsBase"`
			SavingsGoal *int `json:"savingsGoal"`
		}
		if !decodeStrict(w, r, &in) {
			return
		}
		id := pathID(r)
		if err := sc.SetSavings(r.Context(), id, in.SavingsBase, in.SavingsGoal); err != nil {
			fail(w, err)
			return
		}
		d, err := sc.GetMonth(id)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, d)
	})
	data("POST /api/months/{id}/close", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		var in struct {
			Destination string `json:"destination"`
		}
		if !decode(w, r, &in) {
			return
		}
		id := pathID(r)
		if err := sc.CloseMonth(r.Context(), id, in.Destination); err != nil {
			fail(w, err)
			return
		}
		d, err := sc.GetMonth(id)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, d)
	})
	data("POST /api/months/{id}/reopen", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		id := pathID(r)
		if err := sc.ReopenMonth(r.Context(), id); err != nil {
			fail(w, err)
			return
		}
		d, err := sc.GetMonth(id)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, d)
	})
	data("DELETE /api/months/{id}", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		if err := sc.DeleteMonth(pathID(r)); err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusNoContent, nil)
	})

	// Generic create/update/delete wiring for entities with a Save/Delete pair.
	crud := func(base string, newT func() (any, func(id int64)), save func(*store.Scope, any) error, del func(*store.Scope, int64) error) {
		data("POST "+base, func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
			v, setID := newT()
			if !decode(w, r, v) {
				return
			}
			setID(0)
			if err := save(sc, v); err != nil {
				fail(w, err)
				return
			}
			writeJSON(w, http.StatusCreated, v)
		})
		data("PUT "+base+"/{id}", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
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
			if err := save(sc, v); err != nil {
				fail(w, err)
				return
			}
			writeJSON(w, 200, v)
		})
		data("DELETE "+base+"/{id}", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
			if err := del(sc, pathID(r)); err != nil {
				fail(w, err)
				return
			}
			writeJSON(w, http.StatusNoContent, nil)
		})
	}

	crud("/api/fixed-expenses", func() (any, func(int64)) {
		v := &store.FixedExpense{}
		return v, func(id int64) { v.ID = id }
	}, func(sc *store.Scope, v any) error { return sc.SaveFixed(v.(*store.FixedExpense)) }, (*store.Scope).DeleteFixed)

	crud("/api/incomes", func() (any, func(int64)) {
		v := &store.Income{}
		return v, func(id int64) { v.ID = id }
	}, func(sc *store.Scope, v any) error { return sc.SaveIncome(v.(*store.Income)) }, (*store.Scope).DeleteIncome)

	crud("/api/variable-expenses", func() (any, func(int64)) {
		v := &store.VariableExpense{}
		return v, func(id int64) { v.ID = id }
	}, func(sc *store.Scope, v any) error { return sc.SaveVariable(v.(*store.VariableExpense)) }, (*store.Scope).DeleteVariable)

	crud("/api/templates/fixed", func() (any, func(int64)) {
		v := &store.FixedTemplate{}
		return v, func(id int64) { v.ID = id }
	}, func(sc *store.Scope, v any) error { return sc.SaveFixedTemplate(v.(*store.FixedTemplate)) }, (*store.Scope).DeleteFixedTemplate)

	crud("/api/templates/income", func() (any, func(int64)) {
		v := &store.IncomeTemplate{}
		return v, func(id int64) { v.ID = id }
	}, func(sc *store.Scope, v any) error { return sc.SaveIncomeTemplate(v.(*store.IncomeTemplate)) }, (*store.Scope).DeleteIncomeTemplate)

	data("GET /api/templates/fixed", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		t, err := sc.ListFixedTemplates()
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, t)
	})
	data("GET /api/templates/income", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		t, err := sc.ListIncomeTemplates()
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, t)
	})

	data("GET /api/templates/savings", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		v, err := sc.GetSavingsSettings(r.Context())
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, v)
	})
	data("PUT /api/templates/savings", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		var in store.SavingsSettings
		if !decode(w, r, &in) {
			return
		}
		if err := sc.SaveSavingsSettings(r.Context(), in); err != nil {
			fail(w, err)
			return
		}
		v, err := sc.GetSavingsSettings(r.Context())
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, v)
	})

	data("GET /api/templates/fund", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		f, err := sc.GetFundSettings(r.Context())
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, f)
	})
	data("PUT /api/templates/fund", func(w http.ResponseWriter, r *http.Request, sc *store.Scope) {
		var in store.FundSettings
		if !decode(w, r, &in) {
			return
		}
		if err := sc.SaveFundSettings(r.Context(), in); err != nil {
			fail(w, err)
			return
		}
		f, err := sc.GetFundSettings(r.Context())
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, f)
	})

	debtRoutes(data)

	// /healthz sits outside the guard: monitors and load balancers call it with the instance address as Host.
	root := http.NewServeMux()
	root.HandleFunc("/healthz", a.healthz)
	root.Handle("/", a.guard(mux))
	return root
}
