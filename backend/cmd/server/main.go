package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
	"unicode"

	"finanzas/internal/api"
	"finanzas/internal/auth"
	"finanzas/internal/db"
	"finanzas/internal/google"
	"finanzas/internal/store"
)

// bootstrapFromEnv reads the accounts created on first run. Passwords come from the environment, never from
// flags (those show up in process lists), and are hashed here. Nothing is required once accounts exist.
func bootstrapFromEnv(getenv func(string) string, dbPath string) (db.BootstrapConfig, error) {
	cfg := db.BootstrapConfig{
		AdminUsername: getenv("ADMIN_USERNAME"),
		OwnerUsername: getenv("OWNER_USERNAME"),
		OwnerEmail:    getenv("OWNER_EMAIL"),
		SeedPath:      db.SeedPathFor(dbPath),
	}
	for _, p := range []struct {
		env  string
		hash *string
	}{{"ADMIN_PASSWORD", &cfg.AdminHash}, {"OWNER_PASSWORD", &cfg.OwnerHash}} {
		pw := getenv(p.env)
		if pw == "" {
			continue
		}
		if err := auth.CheckPassword(pw); err != nil {
			return cfg, fmt.Errorf("%s: %w", p.env, err)
		}
		h, err := auth.HashPassword(pw)
		if err != nil {
			return cfg, err
		}
		*p.hash = h
	}
	return cfg, nil
}

// googleFromEnv sets up Google sign-in from GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and BASE_URL (the address people
// use to reach the app; the redirect URI registered with Google is BASE_URL + /api/auth/google/callback). With none
// of the two Google variables it is simply off. With only one, that is a mistake worth stopping for.
func googleFromEnv(getenv func(string) string) (*google.Client, string, error) {
	id, secret, base := getenv("GOOGLE_CLIENT_ID"), getenv("GOOGLE_CLIENT_SECRET"), getenv("BASE_URL")
	if id == "" && secret == "" {
		return nil, "", nil
	}
	for _, v := range []struct{ name, value string }{{"GOOGLE_CLIENT_ID", id}, {"GOOGLE_CLIENT_SECRET", secret}, {"BASE_URL", base}} {
		if v.value == "" {
			return nil, "", fmt.Errorf("google sign-in needs %s too", v.name)
		}
	}
	u, err := url.Parse(base)
	if err != nil || u.Host == "" || (u.Scheme != "https" && u.Scheme != "http") {
		return nil, "", fmt.Errorf("BASE_URL %q must be an http(s) address", base)
	}
	if u.Scheme == "http" && u.Hostname() != "localhost" && u.Hostname() != "127.0.0.1" && u.Hostname() != "::1" {
		return nil, "", fmt.Errorf("BASE_URL %q: Google only accepts https redirects, except for localhost", base)
	}
	redirect := strings.TrimRight(base, "/") + "/api/auth/google/callback"
	return google.New(id, secret, redirect), redirect, nil
}

// allowedGoogleEmails reads GOOGLE_ALLOWED_EMAILS: the people who may sign in with Google, separated by commas,
// semicolons or whitespace. Each one gets a regular account the first time the server starts.
func allowedGoogleEmails(getenv func(string) string) []string {
	return strings.FieldsFunc(getenv("GOOGLE_ALLOWED_EMAILS"), func(r rune) bool {
		return r == ',' || r == ';' || unicode.IsSpace(r)
	})
}

func main() {
	addr := flag.String("addr", "127.0.0.1:8080", "listen address (localhost only by default)")
	dbPath := flag.String("db", "data/finanzas.db", "SQLite file path")
	flag.Parse()

	d, err := db.Open(*dbPath)
	if err != nil {
		log.Fatal(err)
	}
	defer d.Close()

	cfg, err := bootstrapFromEnv(os.Getenv, *dbPath)
	if err != nil {
		log.Fatal(err)
	}
	if err := db.Bootstrap(context.Background(), d, cfg); err != nil {
		log.Fatal(err)
	}

	s := store.New(d)
	go func() { // expired sessions are only dead weight
		for range time.Tick(time.Hour) {
			if err := s.PurgeSessions(context.Background()); err != nil && !errors.Is(err, context.Canceled) {
				log.Printf("purge sessions: %v", err)
			}
			if err := s.PurgeAudit(context.Background()); err != nil && !errors.Is(err, context.Canceled) {
				log.Printf("purge audit log: %v", err)
			}
		}
	}()

	a := &api.API{S: s, SecureCookies: strings.HasPrefix(os.Getenv("BASE_URL"), "https://")}
	gc, redirect, err := googleFromEnv(os.Getenv)
	if err != nil {
		log.Fatal(err)
	}
	if gc != nil {
		a.Google = gc
		log.Printf("Inicio de sesión con Google activo (redirect URI: %s)", redirect)
	}
	created, err := s.EnsureGoogleUsers(context.Background(), allowedGoogleEmails(os.Getenv))
	if err != nil {
		log.Fatal(err)
	}
	if len(created) > 0 {
		log.Printf("Cuentas creadas para Google: %s", strings.Join(created, ", "))
	}
	log.Printf("API escuchando en http://%s (db: %s)", *addr, *dbPath)
	log.Fatal(http.ListenAndServe(*addr, a.Handler()))
}
