package signin

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/go-jose/go-jose/v4"
	"github.com/go-jose/go-jose/v4/jwt"
)

const (
	clientID     = "finanzas-client.apps.example"
	clientSecret = "s3cret-for-the-test"
	redirectURL  = "http://localhost:5173/api/auth/google/callback"
	goodCode     = "the-authorization-code"
)

// fakeGoogle is a minimal OpenID provider: discovery, signing keys and a token endpoint that issues real,
// signed ID tokens, so the client's verification is exercised for real. mutate changes the claims of the next token.
type fakeGoogle struct {
	srv       *httptest.Server
	key       *rsa.PrivateKey
	otherKey  *rsa.PrivateKey
	signWith  *rsa.PrivateKey
	challenge string // the PKCE challenge the client announced, which the token request must prove
	mutate    func(c map[string]any)
	idToken   *string // when set, replaces the whole id_token field
	tokenCode int     // when set, the token endpoint answers this status
	discovery atomic.Int32
	failFirst atomic.Bool // discovery answers 500 once
	issuer    string      // issuer announced in the discovery document; defaults to the server URL
}

func newFake(t *testing.T) *fakeGoogle {
	t.Helper()
	f := &fakeGoogle{}
	var err error
	if f.key, err = rsa.GenerateKey(rand.Reader, 2048); err != nil {
		t.Fatal(err)
	}
	if f.otherKey, err = rsa.GenerateKey(rand.Reader, 2048); err != nil {
		t.Fatal(err)
	}
	f.signWith = f.key
	mux := http.NewServeMux()
	mux.HandleFunc("/.well-known/openid-configuration", func(w http.ResponseWriter, r *http.Request) {
		f.discovery.Add(1)
		if f.failFirst.CompareAndSwap(true, false) {
			http.Error(w, "down", http.StatusInternalServerError)
			return
		}
		iss := f.issuer
		if iss == "" {
			iss = f.srv.URL
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"issuer": iss, "authorization_endpoint": f.srv.URL + "/auth", "token_endpoint": f.srv.URL + "/token",
			"jwks_uri": f.srv.URL + "/keys", "id_token_signing_alg_values_supported": []string{"RS256"},
		})
	})
	mux.HandleFunc("/keys", func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(jose.JSONWebKeySet{Keys: []jose.JSONWebKey{{Key: &f.key.PublicKey, KeyID: "k1", Algorithm: "RS256", Use: "sig"}}})
	})
	mux.HandleFunc("/token", f.token)
	f.srv = httptest.NewServer(mux)
	t.Cleanup(f.srv.Close)
	return f
}

func (f *fakeGoogle) token(w http.ResponseWriter, r *http.Request) {
	if f.tokenCode != 0 {
		http.Error(w, `{"error":"invalid_grant"}`, f.tokenCode)
		return
	}
	_ = r.ParseForm()
	id, secret, basic := r.BasicAuth()
	if !basic {
		id, secret = r.PostForm.Get("client_id"), r.PostForm.Get("client_secret")
	}
	sum := sha256.Sum256([]byte(r.PostForm.Get("code_verifier")))
	switch {
	case id != clientID || secret != clientSecret:
		http.Error(w, `{"error":"invalid_client"}`, http.StatusUnauthorized)
		return
	case r.PostForm.Get("grant_type") != "authorization_code" || r.PostForm.Get("code") != goodCode || r.PostForm.Get("redirect_uri") != redirectURL:
		http.Error(w, `{"error":"invalid_grant"}`, http.StatusBadRequest)
		return
	case base64.RawURLEncoding.EncodeToString(sum[:]) != f.challenge:
		http.Error(w, `{"error":"invalid_grant","error_description":"PKCE verification failed"}`, http.StatusBadRequest)
		return
	}
	idToken := f.signed(r.PostForm.Get("nonce_for_test"))
	if f.idToken != nil {
		idToken = *f.idToken
	}
	resp := map[string]any{"access_token": "at", "token_type": "Bearer", "expires_in": 3600}
	if idToken != "-" {
		resp["id_token"] = idToken
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}

// nonce is what the test passes to Exchange; the fake signs it into the token unless mutate changes it.
var testNonce = "nonce-123"

func (f *fakeGoogle) signed(_ string) string {
	claims := map[string]any{
		"iss": f.srv.URL, "aud": clientID, "sub": "google-sub-42", "email": "juan@example.com", "email_verified": true,
		"nonce": testNonce, "iat": time.Now().Unix(), "exp": time.Now().Add(time.Hour).Unix(),
	}
	if f.mutate != nil {
		f.mutate(claims)
	}
	signer, err := jose.NewSigner(jose.SigningKey{Algorithm: jose.RS256, Key: jose.JSONWebKey{Key: f.signWith, KeyID: "k1"}}, (&jose.SignerOptions{}).WithType("JWT"))
	if err != nil {
		panic(err)
	}
	raw, err := jwt.Signed(signer).Claims(claims).Serialize()
	if err != nil {
		panic(err)
	}
	return raw
}

func (f *fakeGoogle) client() *Client {
	return newClient(f.srv.URL, clientID, clientSecret, redirectURL, f.srv.Client())
}

// begin starts a sign-in the way the server does and returns the verifier to hand back to Exchange.
func begin(t *testing.T, f *fakeGoogle, c *Client) (verifier string, authURL *url.URL) {
	t.Helper()
	verifier = NewVerifier()
	raw, err := c.AuthURL(context.Background(), "state-abc", testNonce, verifier)
	if err != nil {
		t.Fatal(err)
	}
	u, err := url.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	f.challenge = u.Query().Get("code_challenge")
	return verifier, u
}

func TestAuthURLAsksForAnOpenIDCodeFlowWithPKCE(t *testing.T) {
	f := newFake(t)
	verifier, u := begin(t, f, f.client())
	q := u.Query()
	if u.String()[:len(f.srv.URL+"/auth")] != f.srv.URL+"/auth" {
		t.Fatalf("must go to the discovered authorization endpoint: %s", u)
	}
	want := map[string]string{
		"response_type": "code", "client_id": clientID, "redirect_uri": redirectURL, "state": "state-abc",
		"nonce": testNonce, "code_challenge_method": "S256", "prompt": "select_account",
	}
	for k, v := range want {
		if q.Get(k) != v {
			t.Errorf("%s = %q, want %q", k, q.Get(k), v)
		}
	}
	scopes := strings.Fields(q.Get("scope"))
	slices.Sort(scopes)
	if !slices.Equal(scopes, []string{"email", "openid"}) {
		t.Errorf("scope = %q, want exactly openid and email", q.Get("scope"))
	}
	sum := sha256.Sum256([]byte(verifier))
	if q.Get("code_challenge") != base64.RawURLEncoding.EncodeToString(sum[:]) {
		t.Errorf("the challenge must be the S256 of the verifier")
	}
	if strings.Contains(u.String(), clientSecret) || q.Has("code_verifier") {
		t.Errorf("neither the secret nor the verifier may travel through the browser: %s", u)
	}
}

func TestNewVerifierIsRandomAndLongEnough(t *testing.T) {
	a, b := NewVerifier(), NewVerifier()
	if a == b || len(a) < 43 { // RFC 7636: 43 to 128 characters
		t.Fatalf("verifiers %q %q", a, b)
	}
}

func TestExchangeReturnsTheVerifiedIdentity(t *testing.T) {
	f := newFake(t)
	c := f.client()
	verifier, _ := begin(t, f, c)
	id, err := c.Exchange(context.Background(), goodCode, verifier, testNonce)
	if err != nil {
		t.Fatal(err)
	}
	if id.Subject != "google-sub-42" || id.Email != "juan@example.com" || !id.EmailTrusted {
		t.Fatalf("identity = %+v", id)
	}
}

func TestExchangeRefusesAnythingThatIsNotAVerifiedTokenForThisApp(t *testing.T) {
	tests := []struct {
		name    string
		prepare func(f *fakeGoogle)
		want    error // nil: any error will do
	}{
		{"audience is another app", func(f *fakeGoogle) { f.mutate = func(c map[string]any) { c["aud"] = "someone-elses-client" } }, nil},
		{"issuer is not the provider", func(f *fakeGoogle) { f.mutate = func(c map[string]any) { c["iss"] = "https://evil.example" } }, nil},
		{"token has expired", func(f *fakeGoogle) {
			f.mutate = func(c map[string]any) { c["exp"] = time.Now().Add(-time.Hour).Unix() }
		}, nil},
		{"nonce is not ours", func(f *fakeGoogle) { f.mutate = func(c map[string]any) { c["nonce"] = "replayed" } }, ErrNonce},
		{"nonce is missing", func(f *fakeGoogle) { f.mutate = func(c map[string]any) { delete(c, "nonce") } }, ErrNonce},
		{"signed with another key", func(f *fakeGoogle) { f.signWith = f.otherKey }, nil},
		{"email not verified", func(f *fakeGoogle) { f.mutate = func(c map[string]any) { c["email_verified"] = false } }, ErrUnverified},
		{"email_verified missing", func(f *fakeGoogle) { f.mutate = func(c map[string]any) { delete(c, "email_verified") } }, ErrUnverified},
		{"no email", func(f *fakeGoogle) { f.mutate = func(c map[string]any) { delete(c, "email") } }, ErrUnverified},
		{"no subject", func(f *fakeGoogle) { f.mutate = func(c map[string]any) { delete(c, "sub") } }, nil},
		{"id_token is garbage", func(f *fakeGoogle) { g := "not.a.jwt"; f.idToken = &g }, nil},
		{"no id_token in the answer", func(f *fakeGoogle) { g := "-"; f.idToken = &g }, nil},
		{"token endpoint refuses the code", func(f *fakeGoogle) { f.tokenCode = http.StatusBadRequest }, nil},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			f := newFake(t)
			tc.prepare(f)
			c := f.client()
			verifier, _ := begin(t, f, c)
			id, err := c.Exchange(context.Background(), goodCode, verifier, testNonce)
			if err == nil {
				t.Fatalf("accepted %+v", id)
			}
			if tc.want != nil && !errors.Is(err, tc.want) {
				t.Fatalf("err = %v, want %v", err, tc.want)
			}
		})
	}
}

func TestExchangeRefusesAWrongCodeOrVerifier(t *testing.T) {
	f := newFake(t)
	c := f.client()
	verifier, _ := begin(t, f, c)
	if _, err := c.Exchange(context.Background(), "another-code", verifier, testNonce); err == nil {
		t.Fatal("a wrong code was accepted")
	}
	if _, err := c.Exchange(context.Background(), goodCode, NewVerifier(), testNonce); err == nil {
		t.Fatal("a verifier that does not match the challenge was accepted (PKCE)")
	}
}

func TestExchangeSendsTheClientSecretToTheProvider(t *testing.T) {
	f := newFake(t)
	c := newClient(f.srv.URL, clientID, "wrong-secret", redirectURL, f.srv.Client())
	verifier, _ := begin(t, f, c)
	if _, err := c.Exchange(context.Background(), goodCode, verifier, testNonce); err == nil {
		t.Fatal("the provider must refuse a wrong client secret")
	}
}

func TestDiscoveryIsRetriedAfterAFailureAndCachedAfterSuccess(t *testing.T) {
	f := newFake(t)
	f.failFirst.Store(true)
	c := f.client()
	if _, err := c.AuthURL(context.Background(), "s", testNonce, NewVerifier()); err == nil {
		t.Fatal("the first discovery failed, so the call must fail")
	}
	for i := 0; i < 3; i++ {
		if _, err := c.AuthURL(context.Background(), "s", testNonce, NewVerifier()); err != nil {
			t.Fatalf("after the provider recovered: %v", err)
		}
	}
	if got := f.discovery.Load(); got != 2 {
		t.Fatalf("discovery requests = %d, want 2 (one failed, one cached)", got)
	}
}

func TestDiscoveryWithAnotherIssuerIsRefused(t *testing.T) {
	f := newFake(t)
	f.issuer = "https://impostor.example"
	if _, err := f.client().AuthURL(context.Background(), "s", testNonce, NewVerifier()); err == nil {
		t.Fatal("a discovery document for another issuer must be refused")
	}
}

func TestNewTargetsGoogle(t *testing.T) {
	c := New("id", "secret", "https://app.example/api/auth/google/callback")
	if c.issuer != "https://accounts.google.com" {
		t.Fatalf("issuer = %q", c.issuer)
	}
}
