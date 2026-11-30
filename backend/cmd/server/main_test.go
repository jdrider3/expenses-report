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
