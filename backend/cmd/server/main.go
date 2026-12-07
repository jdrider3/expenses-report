package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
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

// baseURLFromEnv reads BASE_URL, the address people use to reach the app, and returns it without a trailing slash
// ("" when unset, which means local development). A site on a real host must be https, because the session cookies are
// Secure there and Google only redirects to https; localhost may use http. The app lives at the root of the address.
func baseURLFromEnv(getenv func(string) string) (string, error) {
	base := strings.TrimSpace(getenv("BASE_URL"))
	if base == "" {
		return "", nil
	}
	u, err := url.Parse(base)
	if err != nil || u.Host == "" || (u.Scheme != "https" && u.Scheme != "http") {
		return "", fmt.Errorf("BASE_URL %q must be an http(s) address", base)
	}
	if (u.Path != "" && u.Path != "/") || u.RawQuery != "" || u.Fragment != "" || u.User != nil {
		return "", fmt.Errorf("BASE_URL %q must be just the address, such as https://finanzas.example.com", base)
	}
	local := u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1" || u.Hostname() == "::1"
	if u.Scheme == "http" && !local {
		return "", fmt.Errorf("BASE_URL %q: a site that is not on localhost must use https", base)
	}
	return strings.TrimRight(base, "/"), nil
}

// trustedProxiesFromEnv reads TRUSTED_PROXIES: the reverse proxies (addresses or CIDR ranges, separated by commas,
// semicolons or whitespace) whose X-Forwarded-For header is believed. Empty means none. A range that covers every
// address is refused, because it would let anyone forge the client address the rate limiter and audit log rely on.
func trustedProxiesFromEnv(getenv func(string) string) ([]netip.Prefix, error) {
	var out []netip.Prefix
	for _, field := range strings.FieldsFunc(getenv("TRUSTED_PROXIES"), func(r rune) bool { return r == ',' || r == ';' || unicode.IsSpace(r) }) {
		var p netip.Prefix
		if strings.Contains(field, "/") {
			var err error
			if p, err = netip.ParsePrefix(field); err != nil {
				return nil, fmt.Errorf("TRUSTED_PROXIES: %q is not an address or CIDR range", field)
			}
		} else {
			addr, err := netip.ParseAddr(field)
			if err != nil {
				return nil, fmt.Errorf("TRUSTED_PROXIES: %q is not an address or CIDR range", field)
			}
			addr = addr.Unmap()
			p = netip.PrefixFrom(addr, addr.BitLen())
		}
		if p.Bits() == 0 {
			return nil, fmt.Errorf("TRUSTED_PROXIES: %q would trust every address", field)
		}
		out = append(out, p.Masked())
	}
	return out, nil
}

// googleFromEnv sets up Google sign-in from GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and BASE_URL (the address people
// use to reach the app; the redirect URI registered with Google is BASE_URL + /api/auth/google/callback). With none
// of the two Google variables it is simply off. With only one, that is a mistake worth stopping for.
func googleFromEnv(getenv func(string) string) (*google.Client, string, error) {
	id, secret := getenv("GOOGLE_CLIENT_ID"), getenv("GOOGLE_CLIENT_SECRET")
	if id == "" && secret == "" {
		return nil, "", nil
	}
	base, err := baseURLFromEnv(getenv)
	if err != nil {
		return nil, "", err
	}
	for _, v := range []struct{ name, value string }{{"GOOGLE_CLIENT_ID", id}, {"GOOGLE_CLIENT_SECRET", secret}, {"BASE_URL", base}} {
		if v.value == "" {
			return nil, "", fmt.Errorf("google sign-in needs %s too", v.name)
		}
	}
	redirect := base + "/api/auth/google/callback"
	return google.New(id, secret, redirect), redirect, nil
}

// allowedGoogleEmails reads GOOGLE_ALLOWED_EMAILS: the people who may sign in with Google, separated by commas,
// semicolons or whitespace. Each one gets a regular account the first time the server starts.
func allowedGoogleEmails(getenv func(string) string) []string {
	return strings.FieldsFunc(getenv("GOOGLE_ALLOWED_EMAILS"), func(r rune) bool {
		return r == ',' || r == ';' || unicode.IsSpace(r)
	})
}

// maxUsersFromEnv reads MAX_USERS: setting it above zero lets anyone with a Google account create theirs, until
// there are that many regular accounts. Unset or 0 keeps signup off.
func maxUsersFromEnv(getenv func(string) string) (int, error) {
	v := strings.TrimSpace(getenv("MAX_USERS"))
	if v == "" {
		return 0, nil
	}
	n, err := strconv.Atoi(v)
	if err != nil || n < 0 || n > 100000 {
		return 0, fmt.Errorf("MAX_USERS %q must be a number from 0 to 100000", v)
	}
	return n, nil
}

// timeouts bound how long a client may take, so slow or stalled connections cannot hold the server's resources.
type timeouts struct{ readHeader, read, write, idle time.Duration }

var defaultTimeouts = timeouts{readHeader: 10 * time.Second, read: 30 * time.Second, write: 60 * time.Second, idle: 2 * time.Minute}

const shutdownGrace = 15 * time.Second

func newServer(h http.Handler, t timeouts) *http.Server {
	return &http.Server{
		Handler:           h,
		ReadHeaderTimeout: t.readHeader,
		ReadTimeout:       t.read,
		WriteTimeout:      t.write,
		IdleTimeout:       t.idle,
		MaxHeaderBytes:    1 << 16,
	}
}

// serve runs srv on ln until it fails or ctx is cancelled (SIGINT or SIGTERM). On cancellation it stops accepting,
// lets requests in flight finish for up to grace, and then gives up on whatever is still running.
func serve(ctx context.Context, srv *http.Server, ln net.Listener, grace time.Duration) error {
	failed := make(chan error, 1)
	go func() { failed <- srv.Serve(ln) }()
	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}
	stopCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), grace)
	defer cancel()
	if err := srv.Shutdown(stopCtx); err != nil {
		_ = srv.Close()
		return fmt.Errorf("server did not shut down cleanly: %w", err)
	}
	if err := <-failed; err != nil && !errors.Is(err, http.ErrServerClosed) { // Serve ends with ErrServerClosed after Shutdown
		return err
	}
	return nil
}

// purgeExpired removes expired sessions and old audit entries every hour until ctx ends.
func purgeExpired(ctx context.Context, s *store.Store) {
	tick := time.NewTicker(time.Hour)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			if err := s.PurgeSessions(ctx); err != nil && ctx.Err() == nil {
				log.Printf("purge sessions: %v", err)
			}
			if err := s.PurgeAudit(ctx); err != nil && ctx.Err() == nil {
				log.Printf("purge audit log: %v", err)
			}
		}
	}
}

func main() {
	addr := flag.String("addr", "127.0.0.1:8080", "listen address (localhost only by default; behind a reverse proxy keep it on loopback)")
	dbPath := flag.String("db", "data/finanzas.db", "SQLite file path")
	flag.Parse()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	err := run(ctx, *addr, *dbPath, os.Getenv)
	stop()
	if err != nil {
		log.Fatal(err)
	}
}

// run starts the server and returns when ctx is cancelled (after a graceful shutdown) or something fails. Everything
// it reads from the environment comes through getenv, and nothing secret is ever logged.
func run(ctx context.Context, addr, dbPath string, getenv func(string) string) error {
	// Configuration first, so a mistake stops the server before it touches anything.
	baseURL, err := baseURLFromEnv(getenv)
	if err != nil {
		return err
	}
	proxies, err := trustedProxiesFromEnv(getenv)
	if err != nil {
		return err
	}
	gc, redirect, err := googleFromEnv(getenv)
	if err != nil {
		return err
	}
	cfg, err := bootstrapFromEnv(getenv, dbPath)
	if err != nil {
		return err
	}
	maxUsers, err := maxUsersFromEnv(getenv)
	if err != nil {
		return err
	}
	if maxUsers > 0 && gc == nil {
		return errors.New("MAX_USERS needs Google sign-in: new accounts are only created through it")
	}

	d, err := db.Open(dbPath)
	if err != nil {
		return err
	}
	defer func() { _ = d.Close() }()
	if err := db.Bootstrap(ctx, d, cfg); err != nil {
		return err
	}
	s := store.New(d)
	created, err := s.EnsureGoogleUsers(ctx, allowedGoogleEmails(getenv))
	if err != nil {
		return err
	}
	if len(created) > 0 {
		log.Printf("Cuentas creadas para Google: %s", strings.Join(created, ", "))
	}

	a := &api.API{S: s, BaseURL: baseURL, TrustedProxies: proxies, SecureCookies: strings.HasPrefix(baseURL, "https://"), MaxUsers: maxUsers}
	if maxUsers > 0 {
		log.Printf("Registro abierto: máximo %d usuarios", maxUsers)
	}
	if gc != nil {
		a.Google = gc
		log.Printf("Inicio de sesión con Google activo (redirect URI: %s)", redirect)
	}
	if len(proxies) > 0 {
		log.Printf("Proxies de confianza: %d", len(proxies))
	}

	ln, err := net.Listen("tcp", addr)
	if err != nil {
		return err
	}
	go purgeExpired(ctx, s)
	log.Printf("API escuchando en http://%s (db: %s)", ln.Addr(), dbPath)
	return serve(ctx, newServer(a.Handler(), defaultTimeouts), ln, shutdownGrace)
}
