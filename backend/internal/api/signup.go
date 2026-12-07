package api

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"finanzas/internal/auth"
	"finanzas/internal/store"
)

// What GET /api/auth/config says about creating an account.
const (
	signupOff  = "off"  // MAX_USERS is not set: only the admin creates accounts
	signupOpen = "open" // anyone may create one
	signupFull = "full" // the limit is reached
)

func (a *API) signupState(ctx context.Context) (string, error) {
	if a.MaxUsers <= 0 {
		return signupOff, nil
	}
	room, err := a.S.SignupHasRoom(ctx, a.MaxUsers)
	if err != nil {
		return "", err
	}
	if !room {
		return signupFull, nil
	}
	return signupOpen, nil
}

func noRoom(w http.ResponseWriter) {
	writeJSON(w, http.StatusConflict, map[string]string{"error": "ya no quedan cupos para cuentas nuevas", "code": "signup_full"})
}

// signup lets a visitor create their own account and signs them in. It is open to anyone, so it is bounded three
// ways: requests per address per hour, accounts created per address per day, and the total number of accounts.
func (a *API) signup(w http.ResponseWriter, r *http.Request) {
	if a.MaxUsers <= 0 {
		notConfigured(w)
		return
	}
	var in struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if !decodeStrict(w, r, &in) {
		return
	}
	username := strings.TrimSpace(in.Username)
	if !store.ValidUsername(username) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "el usuario debe tener 1 a 64 letras, números, punto, guion o guion bajo"})
		return
	}
	if err := auth.CheckPassword(in.Password); err != nil {
		fail(w, err)
		return
	}

	a.limiters()
	ip := a.clientIP(r)
	if wait, ok := a.signupTries.Attempt(ip); !ok {
		tooMany(w, wait)
		return
	}
	state, err := a.signupState(r.Context())
	if err != nil {
		fail(w, err)
		return
	}
	if state == signupFull {
		noRoom(w)
		return
	}
	if _, ok := a.signups.Attempt(ip); !ok {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "ya se crearon varias cuentas desde esta conexión", "code": "signup_limit"})
		return
	}
	created := false
	defer func() {
		if !created {
			a.signups.Refund(ip)
		}
	}()

	// Hashing allocates 64 MiB: it shares the bound on simultaneous password checks.
	if !a.verify.TryAcquire() {
		w.Header().Set("Retry-After", "1")
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "el servidor está ocupado; inténtalo de nuevo"})
		return
	}
	hash, err := auth.HashPassword(in.Password)
	a.verify.Release()
	if err != nil {
		fail(w, err)
		return
	}

	u, err := a.S.SignUp(r.Context(), username, hash, a.MaxUsers, ip)
	if errors.Is(err, store.ErrSignupFull) {
		noRoom(w)
		return
	}
	if err != nil {
		fail(w, err)
		return
	}
	created = true
	if err := a.startSession(w, r, u.ID); err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, u)
}
