package api

import (
	"context"
	"crypto/subtle"
	"errors"
	"log"
	"net/http"
	"strings"

	"finanzas/internal/auth"
	"finanzas/internal/signin"
	"finanzas/internal/store"
)

// SignInProvider is what the API needs from Google or Microsoft; *signin.Client implements it and tests replace it.
type SignInProvider interface {
	AuthURL(ctx context.Context, state, nonce, verifier string) (string, error)
	Exchange(ctx context.Context, code, verifier, nonce string) (signin.Identity, error)
}

const oidcCookieAge = 600 // seconds a person has to finish signing in with a provider

// flow is one provider's sign-in: its routes, its one-time cookie and where it sends the browser back to.
type flow struct {
	name   store.Provider
	cookie string
	client func() SignInProvider // returns nil when the provider is not configured
}

func (f flow) path() string { return "/api/auth/" + string(f.name) }

// Every failure sends the browser to failed; the login page shows one generic message, whatever the reason, so the
// answer does not reveal which emails have accounts. Except a new person finding no room left (full), who needs to know
// that trying again will not help.
func (f flow) failed() string { return "/?" + string(f.name) + "=failed" }
func (f flow) full() string   { return "/?" + string(f.name) + "=full" }

func (a *API) externalRoutes(mux *http.ServeMux) {
	for _, f := range []flow{
		{store.Google, "finanzas_oidc", func() SignInProvider { return a.Google }},
		{store.Microsoft, "finanzas_oidc_ms", func() SignInProvider { return a.Microsoft }},
	} {
		mux.HandleFunc("GET "+f.path()+"/start", func(w http.ResponseWriter, r *http.Request) { a.externalStart(w, r, f) })
		mux.HandleFunc("GET "+f.path()+"/callback", func(w http.ResponseWriter, r *http.Request) { a.externalCallback(w, r, f) })
	}
}

func (a *API) setFlowCookie(w http.ResponseWriter, f flow, value string, maxAge int) {
	path := f.path()
	if a.SecureCookies {
		path = "/" // a __Host- cookie must have Path=/
	}
	http.SetCookie(w, &http.Cookie{
		Name: a.cookieName(f.cookie), Value: value, Path: path, MaxAge: maxAge,
		// Lax: the callback is a top-level GET navigation coming back from the provider, which Lax cookies allow.
		HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: a.SecureCookies,
	})
}

func notConfigured(w http.ResponseWriter) {
	writeJSON(w, http.StatusNotFound, map[string]string{"error": "no encontrado"})
}

// refused logs why (never the tokens or the email) and sends the browser back to the login page.
func refused(w http.ResponseWriter, r *http.Request, f flow, why any) {
	log.Printf("%s sign-in refused: %v", f.name, why)
	http.Redirect(w, r, f.failed(), http.StatusFound)
}

// externalStart begins the sign-in: it creates the one-time state, nonce and PKCE verifier, keeps them in a short
// HttpOnly cookie, and sends the browser to the provider.
func (a *API) externalStart(w http.ResponseWriter, r *http.Request, f flow) {
	client := f.client()
	if client == nil {
		notConfigured(w)
		return
	}
	state, _, err := auth.NewToken()
	if err != nil {
		refused(w, r, f, err)
		return
	}
	nonce, _, err := auth.NewToken()
	if err != nil {
		refused(w, r, f, err)
		return
	}
	verifier := signin.NewVerifier()
	target, err := client.AuthURL(r.Context(), state, nonce, verifier)
	if err != nil {
		refused(w, r, f, err)
		return
	}
	a.setFlowCookie(w, f, strings.Join([]string{state, nonce, verifier}, "."), oidcCookieAge)
	http.Redirect(w, r, target, http.StatusFound)
}

// externalCallback finishes the sign-in. The flow cookie is consumed first, so it works once; the state in the
// URL must equal the one in the cookie (this is what stops a forged callback from signing someone in as a
// stranger's account), and only then is the code exchanged and the ID token verified.
func (a *API) externalCallback(w http.ResponseWriter, r *http.Request, f flow) {
	client := f.client()
	if client == nil {
		notConfigured(w)
		return
	}
	byIP, _ := a.limiters()
	ipKey := "ip:" + a.clientIP(r)
	if _, ok := byIP.Attempt(ipKey); !ok {
		refused(w, r, f, "too many attempts from this address")
		return
	}

	// Every refusal from here on is a sign-in attempt that failed: log it, then send the browser back. who is the
	// account it was for, when the provider vouched for an email that has one; the email itself is never logged.
	var who string
	refuse := func(why any) {
		a.recordLogin(r, who, false, string(f.name))
		refused(w, r, f, why)
	}

	cookie, err := r.Cookie(a.cookieName(f.cookie))
	a.setFlowCookie(w, f, "", -1)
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
		refuse("the provider answered: " + e)
		return
	}
	code := q.Get("code")
	if code == "" {
		refuse("no code")
		return
	}

	id, err := client.Exchange(r.Context(), code, verifier, nonce)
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
	u, created, err := a.S.LoginExternal(r.Context(), store.ExternalIdentity{Provider: f.name, Subject: id.Subject, Email: id.Email, EmailTrusted: id.EmailTrusted}, maxUsers, ip)
	if maxUsers > 0 && !created {
		a.signups.Refund(ip)
	}
	if errors.Is(err, store.ErrSignupFull) {
		a.recordLogin(r, "", false, string(f.name))
		log.Printf("%s sign-up refused: no room for new accounts", f.name)
		http.Redirect(w, r, f.full(), http.StatusFound)
		return
	}
	if err != nil {
		if known, lookup := a.S.UserByEmail(r.Context(), id.Email); lookup == nil && id.EmailTrusted {
			who = known.Username
		}
		if !errors.Is(err, store.ErrDenied) {
			log.Printf("error: %s login: %v", f.name, err)
		}
		refuse(err)
		return
	}
	if err := a.startSession(w, r, u.ID); err != nil {
		refuse(err)
		return
	}
	byIP.Refund(ipKey)
	a.recordLogin(r, u.Username, true, string(f.name))
	http.Redirect(w, r, "/", http.StatusFound)
}
