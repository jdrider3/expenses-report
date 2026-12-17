package api

import (
	"errors"
	"math"
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"time"

	"finanzas/internal/auth"
	"finanzas/internal/store"
)

const (
	sessionCookie  = "finanzas_session"
	sessionMaxAge  = 30 * 24 * 3600
	maxPasswordLen = 1024 // bytes accepted at the door; the policy limit is much lower
	failedLogin    = "usuario o contraseña incorrectos"
)

const maxConcurrentChecks = 4

func (a *API) limiters() (byIP, byUser *auth.Limiter) {
	a.limitersOnce.Do(func() {
		a.byIP = auth.NewLimiter(20, 15*time.Minute, 15*time.Minute)
		a.byUser = auth.NewLimiter(5, 15*time.Minute, 15*time.Minute)
		a.signups = auth.NewLimiter(5, 24*time.Hour, 24*time.Hour)
		if a.verify == nil {
			a.verify = auth.NewGate(maxConcurrentChecks)
		}
	})
	return a.byIP, a.byUser
}

// attempt counts a password check against the address and the account. It answers 429 (or 503 when the server
// is already checking too many passwords) and returns ok=false when the check must not run. When ok, the
// caller must call done: with success=true the attempt is forgiven, otherwise it stays counted.
func (a *API) attempt(w http.ResponseWriter, r *http.Request, username string) (done func(success bool), ok bool) {
	byIP, byUser := a.limiters()
	ipKey, userKey := "ip:"+a.clientIP(r), "user:"+strings.ToLower(username)
	if wait, allowed := byIP.Attempt(ipKey); !allowed {
		tooMany(w, wait)
		return nil, false
	}
	if wait, allowed := byUser.Attempt(userKey); !allowed {
		byIP.Refund(ipKey)
		tooMany(w, wait)
		return nil, false
	}
	if !a.verify.TryAcquire() {
		byIP.Refund(ipKey)
		byUser.Refund(userKey)
		w.Header().Set("Retry-After", "1")
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "el servidor está ocupado; inténtalo de nuevo"})
		return nil, false
	}
	return func(success bool) {
		a.verify.Release()
		if success {
			byUser.Reset(userKey)
			byIP.Refund(ipKey)
		}
	}, true
}

func tooMany(w http.ResponseWriter, wait time.Duration) {
	w.Header().Set("Retry-After", strconv.Itoa(int(math.Ceil(wait.Seconds()))))
	writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "demasiados intentos; espera unos minutos"})
}

// cookieName is the name a cookie is sent under. Over https it gets the __Host- prefix, which makes browsers insist
// on Secure, Path=/ and no Domain, so a sibling subdomain cannot plant or overwrite it. Plain http (local development)
// cannot set such a cookie, so it keeps the plain name.
func (a *API) cookieName(base string) string {
	if a.SecureCookies {
		return "__Host-" + base
	}
	return base
}

func (a *API) setSession(w http.ResponseWriter, token string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name: a.cookieName(sessionCookie), Value: token, Path: "/", MaxAge: maxAge,
		HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: a.SecureCookies,
	})
}

// startSession stores a new session for the user and sends its cookie.
func (a *API) startSession(w http.ResponseWriter, r *http.Request, userID int64) error {
	token, hash, err := auth.NewToken()
	if err != nil {
		return err
	}
	if err := a.S.CreateSession(r.Context(), userID, hash); err != nil {
		return err
	}
	a.setSession(w, token, sessionMaxAge)
	return nil
}

// authenticate returns the account behind the request's session cookie.
func (a *API) authenticate(r *http.Request) (*store.User, error) {
	c, err := r.Cookie(a.cookieName(sessionCookie))
	if err != nil || c.Value == "" {
		return nil, store.ErrNotFound
	}
	u, err := a.S.SessionUser(r.Context(), auth.HashToken(c.Value))
	if err == nil && !a.usesPassword(u.Role) {
		u.MustChangePassword = false // a password they cannot sign in with must not stand in their way
	}
	return u, err
}

// external reports whether people can sign in with Google or Microsoft.
func (a *API) external() bool { return a.Google != nil || a.Microsoft != nil }

// usesPassword reports whether accounts of this role sign in with a password. Once a provider is configured only the
// admin does (admins cannot use a provider); without one, as in local development, everyone does.
func (a *API) usesPassword(role string) bool {
	return !a.external() || role == store.RoleAdmin
}

// requireSession wraps a handler so it only runs for a signed-in account, whatever its role or password state.
// Only the endpoints a person needs to finish signing in (me, change password) use it directly.
func (a *API) requireSession(h func(w http.ResponseWriter, r *http.Request, u *store.User)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u, err := a.authenticate(r)
		if errors.Is(err, store.ErrNotFound) {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "inicia sesión"})
			return
		}
		if err != nil {
			fail(w, err)
			return
		}
		h(w, r, u)
	}
}

// requireRole wraps a handler so it only runs for a signed-in account with that role (other roles get 403).
// Any account that still has to change its password, admin included, is stopped here until it does.
func (a *API) requireRole(role string, h func(w http.ResponseWriter, r *http.Request, u *store.User)) http.HandlerFunc {
	return a.requireSession(func(w http.ResponseWriter, r *http.Request, u *store.User) {
		if u.Role != role {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "no tienes acceso a esto"})
			return
		}
		if u.MustChangePassword {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "debes cambiar tu contraseña", "code": "must_change_password"})
			return
		}
		h(w, r, u)
	})
}

// clientIP is the address the request really comes from, for the login limiter and the audit log. It is the
// address of the connection, unless that connection is from a trusted proxy (TRUSTED_PROXIES): then it is the last
// address in X-Forwarded-For that is not itself a trusted proxy. The header is otherwise ignored, because anyone can
// send it, and a malformed entry ends the search at the proxy rather than believing it.
func (a *API) clientIP(r *http.Request) string {
	remote := r.RemoteAddr
	if host, _, err := net.SplitHostPort(remote); err == nil {
		remote = host
	}
	peer, err := netip.ParseAddr(remote)
	if err != nil || !a.trusts(peer) {
		return remote
	}
	hops := strings.Split(strings.Join(r.Header.Values("X-Forwarded-For"), ","), ",")
	for i := len(hops) - 1; i >= 0; i-- {
		hop, ok := parseHop(strings.TrimSpace(hops[i]))
		if !ok {
			return remote
		}
		if !a.trusts(hop) {
			return hop.String()
		}
	}
	return remote
}

func (a *API) trusts(addr netip.Addr) bool {
	addr = addr.Unmap()
	for _, p := range a.TrustedProxies {
		if p.Contains(addr) {
			return true
		}
	}
	return false
}

// parseHop reads one X-Forwarded-For entry: an address, with or without a port.
func parseHop(s string) (netip.Addr, bool) {
	if addr, err := netip.ParseAddr(s); err == nil {
		return addr.Unmap(), true
	}
	if ap, err := netip.ParseAddrPort(s); err == nil {
		return ap.Addr().Unmap(), true
	}
	return netip.Addr{}, false
}

func (a *API) authRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/auth/config", func(w http.ResponseWriter, r *http.Request) {
		state, err := a.signupState(r.Context())
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, 200, map[string]any{"password": true, "google": a.Google != nil, "microsoft": a.Microsoft != nil, "signup": state})
	})
	a.externalRoutes(mux)

	mux.HandleFunc("POST /api/auth/login", a.login)

	mux.HandleFunc("POST /api/auth/logout", func(w http.ResponseWriter, r *http.Request) {
		if c, err := r.Cookie(a.cookieName(sessionCookie)); err == nil && c.Value != "" {
			if err := a.S.DeleteSession(r.Context(), auth.HashToken(c.Value)); err != nil {
				fail(w, err)
				return
			}
		}
		a.setSession(w, "", -1)
		writeJSON(w, http.StatusNoContent, nil)
	})

	mux.HandleFunc("GET /api/auth/me", a.requireSession(func(w http.ResponseWriter, r *http.Request, u *store.User) {
		writeJSON(w, 200, u)
	}))

	mux.HandleFunc("POST /api/auth/password", a.requireSession(a.changePassword))

	// The first-run guide is for regular users; like every financial route it waits for a pending password change.
	mux.HandleFunc("PUT /api/auth/tour", a.requireRole(store.RoleUser, func(w http.ResponseWriter, r *http.Request, u *store.User) {
		var in struct {
			Done bool `json:"done"`
		}
		if !decodeStrict(w, r, &in) {
			return
		}
		if err := a.S.SetTourDone(r.Context(), u.ID, in.Done); err != nil {
			fail(w, err)
			return
		}
		u.TourDone = in.Done
		writeJSON(w, 200, u)
	}))

	a.adminRoutes(mux)
}

func (a *API) login(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if !decodeStrict(w, r, &in) {
		return
	}
	username := strings.TrimSpace(in.Username)
	done, ok := a.attempt(w, r, username)
	if !ok {
		return
	}
	u, hash, err := a.S.UserByUsername(r.Context(), username)
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		done(false)
		fail(w, err)
		return
	}
	valid := false
	if err == nil && hash != "" && len(in.Password) <= maxPasswordLen && a.usesPassword(u.Role) {
		valid = auth.VerifyPassword(in.Password, hash) && u.Active
	} else {
		// Same work as a real check, so the response time does not reveal which usernames exist or which sign in
		// without a password.
		auth.SpendVerificationTime(in.Password)
	}
	done(valid)
	a.recordLogin(r, username, valid, "password")
	if !valid {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": failedLogin})
		return
	}
	if err := a.startSession(w, r, u.ID); err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, 200, u)
}

func (a *API) changePassword(w http.ResponseWriter, r *http.Request, u *store.User) {
	var in struct {
		Current string `json:"current"`
		New     string `json:"new"`
	}
	if !decodeStrict(w, r, &in) {
		return
	}
	// Guessing the current password is a password attack like any other: same limits as the login form.
	done, ok := a.attempt(w, r, u.Username)
	if !ok {
		return
	}
	_, hash, err := a.S.UserByUsername(r.Context(), u.Username)
	if err != nil {
		done(false)
		fail(w, err)
		return
	}
	valid := hash != "" && len(in.Current) <= maxPasswordLen && auth.VerifyPassword(in.Current, hash)
	done(valid)
	if !valid {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "la contraseña actual no es correcta"})
		return
	}
	if err := auth.CheckPassword(in.New); err != nil {
		fail(w, err)
		return
	}
	if in.New == in.Current {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "la contraseña nueva debe ser distinta"})
		return
	}
	newHash, err := auth.HashPassword(in.New)
	if err != nil {
		fail(w, err)
		return
	}
	if err := a.S.SetPassword(r.Context(), u.ID, newHash, false); err != nil {
		fail(w, err)
		return
	}
	if err := a.startSession(w, r, u.ID); err != nil {
		fail(w, err)
		return
	}
	updated, err := a.S.GetUser(r.Context(), u.ID)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, 200, updated)
}
