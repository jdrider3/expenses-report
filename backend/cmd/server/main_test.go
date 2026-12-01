package main

import (
	"path/filepath"
	"strings"
	"testing"

	"finanzas/internal/auth"
)

func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func TestBootstrapFromEnvHashesThePasswords(t *testing.T) {
	db := filepath.Join("data", "finanzas.db")
	cfg, err := bootstrapFromEnv(env(map[string]string{
		"ADMIN_USERNAME": "admin", "ADMIN_PASSWORD": "admin-password-1",
		"OWNER_USERNAME": "juan", "OWNER_EMAIL": "juan@example.com", "OWNER_PASSWORD": "owner-password-1",
	}), db)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.AdminUsername != "admin" || cfg.OwnerUsername != "juan" || cfg.OwnerEmail != "juan@example.com" || cfg.SeedPath != filepath.Join("data", "seed.json") {
		t.Fatalf("cfg = %+v", cfg)
	}
	if strings.Contains(cfg.AdminHash, "admin-password") || !auth.VerifyPassword("admin-password-1", cfg.AdminHash) || !auth.VerifyPassword("owner-password-1", cfg.OwnerHash) {
		t.Fatal("passwords must be stored as verifiable hashes, never as given")
	}
}

func TestBootstrapFromEnvNeedsNothingOnceAccountsExist(t *testing.T) {
	cfg, err := bootstrapFromEnv(env(nil), "data/finanzas.db")
	if err != nil || cfg.AdminHash != "" || cfg.OwnerHash != "" {
		t.Fatalf("cfg = %+v, err = %v", cfg, err)
	}
}

func TestBootstrapFromEnvRejectsWeakPasswords(t *testing.T) {
	for _, name := range []string{"ADMIN_PASSWORD", "OWNER_PASSWORD"} {
		_, err := bootstrapFromEnv(env(map[string]string{name: "short"}), "x.db")
		if err == nil || !strings.Contains(err.Error(), name) {
			t.Errorf("%s: err = %v, want an error naming the variable", name, err)
		}
	}
}

func TestGoogleFromEnvIsOffUnlessFullyConfigured(t *testing.T) {
	c, redirect, err := googleFromEnv(env(nil))
	if err != nil || c != nil || redirect != "" {
		t.Fatalf("nothing set: %v %q %v", c, redirect, err)
	}
	// Only BASE_URL is set on its own for the Secure cookie, which must not switch Google on or off.
	if c, _, err := googleFromEnv(env(map[string]string{"BASE_URL": "https://finanzas.example.com"})); err != nil || c != nil {
		t.Fatalf("BASE_URL alone: %v %v", c, err)
	}
	for name, vars := range map[string]map[string]string{
		"no secret":    {"GOOGLE_CLIENT_ID": "id", "BASE_URL": "http://localhost:5173"},
		"no client id": {"GOOGLE_CLIENT_SECRET": "s", "BASE_URL": "http://localhost:5173"},
		"no base url":  {"GOOGLE_CLIENT_ID": "id", "GOOGLE_CLIENT_SECRET": "s"},
	} {
		if _, _, err := googleFromEnv(env(vars)); err == nil {
			t.Errorf("%s: a half-configured Google sign-in must be an error, not silently off", name)
		}
	}
}

func TestGoogleFromEnvBuildsTheRedirectURL(t *testing.T) {
	for base, want := range map[string]string{
		"http://localhost:5173":         "http://localhost:5173/api/auth/google/callback",
		"http://127.0.0.1:8080/":        "http://127.0.0.1:8080/api/auth/google/callback",
		"https://finanzas.example.com/": "https://finanzas.example.com/api/auth/google/callback",
	} {
		c, redirect, err := googleFromEnv(env(map[string]string{"GOOGLE_CLIENT_ID": "id", "GOOGLE_CLIENT_SECRET": "s", "BASE_URL": base}))
		if err != nil || c == nil || redirect != want {
			t.Errorf("%s: %v %q %v, want %q", base, c, redirect, err, want)
		}
	}
}

func TestGoogleFromEnvRequiresHTTPSOutsideLocalhost(t *testing.T) {
	for _, base := range []string{"http://finanzas.example.com", "ftp://x", "not a url", "finanzas.example.com"} {
		if _, _, err := googleFromEnv(env(map[string]string{"GOOGLE_CLIENT_ID": "id", "GOOGLE_CLIENT_SECRET": "s", "BASE_URL": base})); err == nil {
			t.Errorf("BASE_URL %q must be refused: Google only allows https redirects, except for localhost", base)
		}
	}
}

func TestAllowedGoogleEmailsAcceptsCommonSeparators(t *testing.T) {
	got := allowedGoogleEmails(env(map[string]string{"GOOGLE_ALLOWED_EMAILS": " a@x.com, b@x.com;c@x.com\n d@x.com ,, "}))
	want := []string{"a@x.com", "b@x.com", "c@x.com", "d@x.com"}
	if len(got) != len(want) {
		t.Fatalf("got %q", got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("got %q want %q", got, want)
		}
	}
	if got := allowedGoogleEmails(env(nil)); len(got) != 0 {
		t.Fatalf("unset: %q", got)
	}
}
