// Package signin signs people in with Google or Microsoft through OpenID Connect (authorization code flow with PKCE). It
// knows nothing about accounts or HTTP routes: it builds the URL to send the browser to and turns the answer
// into a verified identity.
package signin

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"golang.org/x/oauth2"
)

// DefaultIssuer is Google's OpenID provider.
const DefaultIssuer = "https://accounts.google.com"

var (
	// ErrNonce means the ID token was not issued for this sign-in attempt (replay).
	ErrNonce = errors.New("id token nonce does not match")
	// ErrUnverified means Google did not vouch for the email address, so it cannot identify an account.
	ErrUnverified = errors.New("email missing or not verified by Google")
)

// Identity is who the provider says the person is.
type Identity struct {
	// Subject is the provider's stable, never reused identifier for the account.
	Subject string
	Email   string
	// EmailTrusted says the provider vouches for the address, so it may find or create an account.
	EmailTrusted bool
}

// Client talks to one OpenID provider on behalf of one registered application.
type Client struct {
	issuer, clientID, clientSecret, redirectURL string
	hc                                          *http.Client
	// identify reads the identity out of a verified ID token; each provider says different things about the email.
	identify func(*oidc.IDToken) (Identity, error)

	mu       sync.Mutex
	provider *oidc.Provider
}

// New returns a client for Google. redirectURL must be one of the redirect URIs registered for the application.
func New(clientID, clientSecret, redirectURL string) *Client {
	return newClient(DefaultIssuer, clientID, clientSecret, redirectURL, &http.Client{Timeout: 10 * time.Second})
}

func newClient(issuer, clientID, clientSecret, redirectURL string, hc *http.Client) *Client {
	return &Client{issuer: issuer, clientID: clientID, clientSecret: clientSecret, redirectURL: redirectURL, hc: hc, identify: googleIdentity}
}

// NewVerifier returns a random PKCE code verifier. It stays on the server; only its hash goes to the browser.
func NewVerifier() string { return oauth2.GenerateVerifier() }

// discover loads the provider's configuration on first use. A failure is not remembered, so the next sign-in
// retries; the app starts even when the provider cannot be reached.
func (c *Client) discover(ctx context.Context) (*oidc.Provider, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.provider != nil {
		return c.provider, nil
	}
	// The provider keeps this context to fetch signing keys later, so it must outlive the current request.
	p, err := oidc.NewProvider(oidc.ClientContext(context.WithoutCancel(ctx), c.hc), c.issuer)
	if err != nil {
		return nil, fmt.Errorf("discover %s: %w", c.issuer, err)
	}
	c.provider = p
	return p, nil
}

func (c *Client) config(p *oidc.Provider) *oauth2.Config {
	return &oauth2.Config{
		ClientID: c.clientID, ClientSecret: c.clientSecret, RedirectURL: c.redirectURL,
		Endpoint: p.Endpoint(), Scopes: []string{oidc.ScopeOpenID, "email"},
	}
}

// AuthURL is where to send the browser to start a sign-in. state and nonce are random values the caller keeps and
// checks again on return; verifier is a NewVerifier value.
func (c *Client) AuthURL(ctx context.Context, state, nonce, verifier string) (string, error) {
	p, err := c.discover(ctx)
	if err != nil {
		return "", err
	}
	return c.config(p).AuthCodeURL(state, oauth2.S256ChallengeOption(verifier), oidc.Nonce(nonce),
		oauth2.SetAuthURLParam("prompt", "select_account")), nil
}

// Exchange trades the authorization code for an ID token and verifies it: signature, issuer, audience, expiry,
// the nonce of this sign-in, and whatever the provider requires about the email.
func (c *Client) Exchange(ctx context.Context, code, verifier, nonce string) (Identity, error) {
	p, err := c.discover(ctx)
	if err != nil {
		return Identity{}, err
	}
	tok, err := c.config(p).Exchange(oidc.ClientContext(ctx, c.hc), code, oauth2.VerifierOption(verifier))
	if err != nil {
		return Identity{}, fmt.Errorf("exchange code: %w", err)
	}
	raw, _ := tok.Extra("id_token").(string)
	if raw == "" {
		return Identity{}, errors.New("the token response has no id_token")
	}
	idt, err := p.Verifier(&oidc.Config{ClientID: c.clientID}).Verify(oidc.ClientContext(ctx, c.hc), raw)
	if err != nil {
		return Identity{}, fmt.Errorf("verify id token: %w", err)
	}
	if nonce == "" || subtle.ConstantTimeCompare([]byte(idt.Nonce), []byte(nonce)) != 1 {
		return Identity{}, ErrNonce
	}
	if idt.Subject == "" {
		return Identity{}, errors.New("id token has no subject")
	}
	return c.identify(idt)
}

// googleIdentity requires an email Google has verified.
func googleIdentity(idt *oidc.IDToken) (Identity, error) {
	var claims struct {
		Email         string `json:"email"`
		EmailVerified bool   `json:"email_verified"`
	}
	if err := idt.Claims(&claims); err != nil {
		return Identity{}, fmt.Errorf("read id token claims: %w", err)
	}
	if claims.Email == "" || !claims.EmailVerified {
		return Identity{}, ErrUnverified
	}
	return Identity{Subject: idt.Subject, Email: claims.Email, EmailTrusted: true}, nil
}
