package api

import (
	"context"
	"crypto/subtle"
	"errors"
	"log"
	"net/http"
	"strings"

	"finanzas/internal/auth"
	"finanzas/internal/google"
	"finanzas/internal/store"
)

// GoogleSignIn is what the API needs from Google; *google.Client implements it and tests replace it.
type GoogleSignIn interface {
	AuthURL(ctx context.Context, state, nonce, verifier string) (string, error)
	Exchange(ctx context.Context, code, verifier, nonce string) (google.Identity, error)
}

const (
	oidcCookie    = "finanzas_oidc"
	oidcCookieAge = 600 // seconds a person has to finish the Google sign-in
	oidcPath      = "/api/auth/google"
	// Every failure sends the browser here; the login page shows one generic message, whatever the reason,
	// so the answer does not reveal which emails have accounts.
	googleFailed = "/?google=failed"
	// Except a new person finding no room left, who needs to know that trying again will not help.
	googleFull = "/?google=full"
)

func (a *API) googleRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/auth/google/start", a.googleStart)
	mux.HandleFunc("GET /api/auth/google/callback", a.googleCallback)
}

func (a *API) setFlowCookie(w http.ResponseWriter, value string, maxAge int) {
	path := oidcPath
	if a.SecureCookies {
		path = "/" // a __Host- cookie must have Path=/
	}
	http.SetCookie(w, &http.Cookie{
		Name: a.cookieName(oidcCookie), Value: value, Path: path, MaxAge: maxAge,
		// Lax: the callback is a top-level GET navigation coming back from google.com, which Lax cookies allow.
		HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: a.SecureCookies,
	})
}

func notConfigured(w http.ResponseWriter) {
	writeJSON(w, http.StatusNotFound, map[string]string{"error": "no encontrado"})
}

// googleRefused logs why (never the tokens or the email) and sends the browser back to the login page.
func googleRefused(w http.ResponseWriter, r *http.Request, why any) {
	log.Printf("google sign-in refused: %v", why)
	http.Redirect(w, r, googleFailed, http.StatusFound)
}

// googleStart begins the sign-in: it creates the one-time state, nonce and PKCE verifier, keeps them in a short
// HttpOnly cookie, and sends the browser to Google.
func (a *API) googleStart(w http.ResponseWriter, r *http.Request) {
	if a.Google == nil {
		notConfigured(w)
		return
	}
	state, _, err := auth.NewToken()
	if err != nil {
		googleRefused(w, r, err)
		return
	}
	nonce, _, err := auth.NewToken()
	if err != nil {
		googleRefused(w, r, err)
		return
	}
	verifier := google.NewVerifier()
	target, err := a.Google.AuthURL(r.Context(), state, nonce, verifier)
	if err != nil {
		googleRefused(w, r, err)
		return
	}
	a.setFlowCookie(w, strings.Join([]string{state, nonce, verifier}, "."), oidcCookieAge)
	http.Redirect(w, r, target, http.StatusFound)
}

// googleCallback finishes the sign-in. The flow cookie is consumed first, so it works once; the state in the
// URL must equal the one in the cookie (this is what stops a forged callback from signing someone in as a
// stranger's account), and only then is the code exchanged and the ID token verified.
func (a *API) googleCallback(w http.ResponseWriter, r *http.Request) {
	if a.Google == nil {
		notConfigured(w)
		return
	}
	byIP, _ := a.limiters()
	ipKey := "ip:" + a.clientIP(r)
	if _, ok := byIP.Attempt(ipKey); !ok {
		googleRefused(w, r, "too many attempts from this address")
		return
	}

	// Every refusal from here on is a sign-in attempt that failed: log it, then send the browser back. who is the
	// account it was for, when Google vouched for an email that has one; the email itself is never logged.
	var who string
	refuse := func(why any) {
		a.recordLogin(r, who, false, "google")
		googleRefused(w, r, why)
	}

	cookie, err := r.Cookie(a.cookieName(oidcCookie))
	a.setFlowCookie(w, "", -1)
	if err != nil {
		refuse("no flow cookie")
		return
	}
	parts := strings.Split(cookie.Value, ".")
	if len(parts) != 3 || parts[0] == "" || parts[1] == "" || parts[2] == "" {
		refuse("malformed flow cookie")
		return
	}
	state, nonce, verifier := parts[0], parts[1], parts[2]

	q := r.URL.Query()
	if got := q.Get("state"); got == "" || subtle.ConstantTimeCompare([]byte(got), []byte(state)) != 1 {
		refuse("state mismatch")
		return
	}
	if e := q.Get("error"); e != "" {
		refuse("google answered: " + e)
		return
	}
	code := q.Get("code")
	if code == "" {
		refuse("no code")
		return
	}

	id, err := a.Google.Exchange(r.Context(), code, verifier, nonce)
	if err != nil {
		refuse(err)
		return
	}
	// A new person gets an account if signup is on and this address has not already created its share today.
	maxUsers, ip := 0, a.clientIP(r)
	if a.MaxUsers > 0 {
		if _, ok := a.signups.Attempt(ip); ok {
			maxUsers = a.MaxUsers
		}
	}
	u, created, err := a.S.LoginOrSignUpWithGoogle(r.Context(), id.Subject, id.Email, maxUsers, ip)
	if maxUsers > 0 && !created {
		a.signups.Refund(ip)
	}
	if errors.Is(err, store.ErrSignupFull) {
		a.recordLogin(r, "", false, "google")
		log.Print("google sign-up refused: no room for new accounts")
		http.Redirect(w, r, googleFull, http.StatusFound)
		return
	}
	if err != nil {
		if known, lookup := a.S.UserByEmail(r.Context(), id.Email); lookup == nil {
			who = known.Username
		}
		if !errors.Is(err, store.ErrDenied) {
			log.Printf("error: google login: %v", err)
		}
		refuse(err)
		return
	}
	if err := a.startSession(w, r, u.ID); err != nil {
		refuse(err)
		return
	}
	byIP.Refund(ipKey)
	a.recordLogin(r, u.Username, true, "google")
	http.Redirect(w, r, "/", http.StatusFound)
}
