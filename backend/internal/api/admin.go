package api

import (
	"log"
	"net/http"
	"strconv"

	"finanzas/internal/auth"
	"finanzas/internal/store"
)

// actorOf describes the admin making a request, for the audit log.
func (a *API) actorOf(r *http.Request, u *store.User) store.Actor {
	return store.Actor{ID: u.ID, Name: u.Username, IP: a.clientIP(r)}
}

// recordLogin logs a sign-in attempt. Failing to write the log must not stop anyone from signing in.
func (a *API) recordLogin(r *http.Request, username string, ok bool, method string) {
	if err := a.S.RecordLogin(r.Context(), a.clientIP(r), username, ok, method); err != nil {
		log.Printf("error: record login: %v", err)
	}
}

// hashedTemporaryPassword generates a password to hand to a person, and the hash to store for it.
func hashedTemporaryPassword() (password, hash string, err error) {
	if password, err = auth.GeneratePassword(); err != nil {
		return "", "", err
	}
	if hash, err = auth.HashPassword(password); err != nil {
		return "", "", err
	}
	return password, hash, nil
}

func (a *API) adminRoutes(mux *http.ServeMux) {
	admin := func(h func(w http.ResponseWriter, r *http.Request, u *store.User)) http.HandlerFunc {
		return a.requireRole(store.RoleAdmin, h)
	}
	mux.HandleFunc("GET /api/admin/users", admin(a.adminListUsers))
	mux.HandleFunc("POST /api/admin/users", admin(a.adminCreateUser))
	mux.HandleFunc("PATCH /api/admin/users/{id}", admin(a.adminUpdateUser))
	mux.HandleFunc("POST /api/admin/users/{id}/password", admin(a.adminResetPassword))
	mux.HandleFunc("DELETE /api/admin/users/{id}", admin(a.adminDeleteUser))
	mux.HandleFunc("GET /api/admin/audit", admin(a.adminAudit))
}

func (a *API) adminListUsers(w http.ResponseWriter, r *http.Request, _ *store.User) {
	users, err := a.S.ListUsers(r.Context())
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, 200, users)
}

// externalAccount refuses to hand out a password to an account that could not sign in with it.
const externalAccount = "los usuarios inician sesión con Google o Microsoft, sin contraseña"

// adminCreateUser creates an account. Unless it has no password, the server picks the password, because an admin
// choosing one tends to choose a weak one; it is returned once and only its hash is kept.
func (a *API) adminCreateUser(w http.ResponseWriter, r *http.Request, admin *store.User) {
	var in struct {
		Username     string `json:"username"`
		Email        string `json:"email"`
		Role         string `json:"role"`
		Passwordless bool   `json:"passwordless"`
	}
	if !decodeStrict(w, r, &in) {
		return
	}
	if in.Role != store.RoleUser && in.Role != store.RoleAdmin {
		fail(w, store.ErrInvalid)
		return
	}
	if in.Passwordless && (in.Role != store.RoleUser || in.Email == "") {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "una cuenta sin contraseña debe ser de usuario y tener correo"})
		return
	}
	if !in.Passwordless && !a.usesPassword(in.Role) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": externalAccount})
		return
	}
	nu := store.NewUser{Username: in.Username, Email: in.Email, Role: in.Role}
	var temp string
	if !in.Passwordless {
		var err error
		if temp, nu.PasswordHash, err = hashedTemporaryPassword(); err != nil {
			fail(w, err)
			return
		}
		nu.MustChangePassword = true
	}
	u, err := a.S.AdminCreateUser(r.Context(), a.actorOf(r, admin), nu)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, struct {
		User              *store.User `json:"user"`
		TemporaryPassword string      `json:"temporaryPassword,omitempty"`
	}{u, temp})
}

func userID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id := pathID(r)
	if id <= 0 {
		fail(w, store.ErrInvalid)
		return 0, false
	}
	return id, true
}

func (a *API) adminUpdateUser(w http.ResponseWriter, r *http.Request, admin *store.User) {
	id, ok := userID(w, r)
	if !ok {
		return
	}
	var in struct {
		Role   *string `json:"role"`
		Email  *string `json:"email"`
		Active *bool   `json:"active"`
	}
	if !decodeStrict(w, r, &in) {
		return
	}
	u, err := a.S.AdminUpdateUser(r.Context(), a.actorOf(r, admin), id, store.UserUpdate{Role: in.Role, Email: in.Email, Active: in.Active})
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, 200, u)
}

func (a *API) adminResetPassword(w http.ResponseWriter, r *http.Request, admin *store.User) {
	id, ok := userID(w, r)
	if !ok {
		return
	}
	if !decodeStrict(w, r, &struct{}{}) {
		return
	}
	target, err := a.S.GetUser(r.Context(), id)
	if err != nil {
		fail(w, err)
		return
	}
	if !a.usesPassword(target.Role) {
		writeJSON(w, http.StatusConflict, map[string]string{"error": externalAccount})
		return
	}
	temp, hash, err := hashedTemporaryPassword()
	if err != nil {
		fail(w, err)
		return
	}
	if err := a.S.AdminSetPassword(r.Context(), a.actorOf(r, admin), id, hash); err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, 200, map[string]string{"temporaryPassword": temp})
}

func (a *API) adminDeleteUser(w http.ResponseWriter, r *http.Request, admin *store.User) {
	id, ok := userID(w, r)
	if !ok {
		return
	}
	if err := a.S.AdminDeleteUser(r.Context(), a.actorOf(r, admin), id); err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusNoContent, nil)
}

// adminAudit lists the activity log newest first; ?limit= and ?before= (the id of the last event seen) page it.
func (a *API) adminAudit(w http.ResponseWriter, r *http.Request, _ *store.User) {
	number := func(name string) (int64, bool) {
		raw := r.URL.Query().Get(name)
		if raw == "" {
			return 0, true
		}
		n, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || n < 0 {
			fail(w, store.ErrInvalid)
			return 0, false
		}
		return n, true
	}
	limit, ok := number("limit")
	if !ok {
		return
	}
	before, ok := number("before")
	if !ok {
		return
	}
	events, err := a.S.ListAudit(r.Context(), int(limit), before)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, 200, events)
}

// healthz tells a monitor or load balancer whether the server can use its database. The answer says nothing else:
// the reason goes to the log, not to whoever asked.
func (a *API) healthz(w http.ResponseWriter, r *http.Request) {
	a.secureHeaders(w.Header())
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "método no permitido"})
		return
	}
	if err := a.S.Ping(r.Context()); err != nil {
		log.Printf("healthz: database not available: %v", err)
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "unavailable"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}
