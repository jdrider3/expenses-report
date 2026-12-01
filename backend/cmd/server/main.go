package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"finanzas/internal/api"
	"finanzas/internal/auth"
	"finanzas/internal/db"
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
	if err := db.Bootstrap(d, cfg); err != nil {
		log.Fatal(err)
	}

	s := store.New(d)
	go func() { // expired sessions are only dead weight
		for range time.Tick(time.Hour) {
			if err := s.PurgeSessions(context.Background()); err != nil && !errors.Is(err, context.Canceled) {
				log.Printf("purge sessions: %v", err)
			}
		}
	}()

	a := &api.API{S: s, SecureCookies: strings.HasPrefix(os.Getenv("BASE_URL"), "https://")}
	log.Printf("API escuchando en http://%s (db: %s)", *addr, *dbPath)
	log.Fatal(http.ListenAndServe(*addr, a.Handler()))
}
