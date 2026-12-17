package main

import (
	"context"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"finanzas/internal/auth"
	"finanzas/internal/db"
	"finanzas/internal/signin"
	"finanzas/internal/store"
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
	c, redirect, err := providerFromEnv(env(nil), "google", signin.New)
	if err != nil || c != nil || redirect != "" {
		t.Fatalf("nothing set: %v %q %v", c, redirect, err)
	}
	// Only BASE_URL is set on its own for the Secure cookie, which must not switch Google on or off.
	if c, _, err := providerFromEnv(env(map[string]string{"BASE_URL": "https://finanzas.example.com"}), "google", signin.New); err != nil || c != nil {
		t.Fatalf("BASE_URL alone: %v %v", c, err)
	}
	for name, vars := range map[string]map[string]string{
		"no secret":    {"GOOGLE_CLIENT_ID": "id", "BASE_URL": "http://localhost:5173"},
		"no client id": {"GOOGLE_CLIENT_SECRET": "s", "BASE_URL": "http://localhost:5173"},
		"no base url":  {"GOOGLE_CLIENT_ID": "id", "GOOGLE_CLIENT_SECRET": "s"},
	} {
		if _, _, err := providerFromEnv(env(vars), "google", signin.New); err == nil {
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
		c, redirect, err := providerFromEnv(env(map[string]string{"GOOGLE_CLIENT_ID": "id", "GOOGLE_CLIENT_SECRET": "s", "BASE_URL": base}), "google", signin.New)
		if err != nil || c == nil || redirect != want {
			t.Errorf("%s: %v %q %v, want %q", base, c, redirect, err, want)
		}
	}
}

func TestGoogleFromEnvRequiresHTTPSOutsideLocalhost(t *testing.T) {
	for _, base := range []string{"http://finanzas.example.com", "ftp://x", "not a url", "finanzas.example.com"} {
		if _, _, err := providerFromEnv(env(map[string]string{"GOOGLE_CLIENT_ID": "id", "GOOGLE_CLIENT_SECRET": "s", "BASE_URL": base}), "google", signin.New); err == nil {
			t.Errorf("BASE_URL %q must be refused: Google only allows https redirects, except for localhost", base)
		}
	}
}

func TestMicrosoftHasItsOwnSettingsAndRedirect(t *testing.T) {
	vars := env(map[string]string{"MICROSOFT_CLIENT_ID": "id", "MICROSOFT_CLIENT_SECRET": "s", "BASE_URL": "https://finanzas.example.com"})
	c, redirect, err := providerFromEnv(vars, "microsoft", signin.NewMicrosoft)
	if err != nil || c == nil || redirect != "https://finanzas.example.com/api/auth/microsoft/callback" {
		t.Fatalf("%v %q %v", c, redirect, err)
	}
	if c, _, err := providerFromEnv(vars, "google", signin.New); err != nil || c != nil {
		t.Fatalf("Microsoft settings must not switch Google on: %v %v", c, err)
	}
	_, _, err = providerFromEnv(env(map[string]string{"MICROSOFT_CLIENT_ID": "id"}), "microsoft", signin.NewMicrosoft)
	if err == nil || !strings.Contains(err.Error(), "MICROSOFT_CLIENT_SECRET") {
		t.Fatalf("half configured: %v", err)
	}
}

func serverEnv(extra map[string]string) func(string) string {
	m := map[string]string{
		"ADMIN_USERNAME": "admin", "ADMIN_PASSWORD": "admin-password-1",
		"OWNER_USERNAME": "owner", "OWNER_PASSWORD": "owner-password-1",
	}
	for k, v := range extra {
		m[k] = v
	}
	return env(m)
}

func freeAddr(t *testing.T) string {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = ln.Close() }()
	return ln.Addr().String()
}

func TestRunServesUntilItIsToldToStopAndThenReturnsCleanly(t *testing.T) {
	addr := freeAddr(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan error, 1)
	go func() {
		done <- run(ctx, addr, filepath.Join(t.TempDir(), "data", "f.db"), serverEnv(map[string]string{"BASE_URL": "https://finanzas.example.com", "TRUSTED_PROXIES": "10.0.0.0/8"}))
	}()

	deadline := time.Now().Add(15 * time.Second) // the first start also hashes two passwords
	for {
		resp, err := http.Get("http://" + addr + "/healthz")
		if err == nil {
			body, _ := io.ReadAll(resp.Body)
			_ = resp.Body.Close()
			if resp.StatusCode != 200 || !strings.Contains(string(body), "ok") {
				t.Fatalf("healthz: %d %s", resp.StatusCode, body)
			}
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("the server never came up: %v", err)
		}
		time.Sleep(50 * time.Millisecond)
	}
	cancel()
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("a requested shutdown is not an error: %v", err)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("run did not return after the shutdown")
	}
}

func TestRunRefusesAnUnsafeConfigurationBeforeTouchingTheDatabase(t *testing.T) {
	for name, extra := range map[string]map[string]string{
		"a public http address":       {"BASE_URL": "http://finanzas.example.com"},
		"trusting every proxy":        {"TRUSTED_PROXIES": "0.0.0.0/0"},
		"a malformed proxy":           {"TRUSTED_PROXIES": "nope"},
		"signup without a provider":   {"MAX_USERS": "100"},
		"half of microsoft":           {"MICROSOFT_CLIENT_SECRET": "s", "BASE_URL": "http://localhost:5173"},
		"half of the google settings": {"GOOGLE_CLIENT_ID": "id", "BASE_URL": "http://localhost:5173"},
		"a weak admin password":       {"ADMIN_PASSWORD": "short"},
		"a base address with a path":  {"BASE_URL": "https://finanzas.example.com/app"},
	} {
		path := filepath.Join(t.TempDir(), "f.db")
		if err := run(context.Background(), "127.0.0.1:0", path, serverEnv(extra)); err == nil {
			t.Errorf("%s: expected an error", name)
		}
		if _, err := os.Stat(path); err == nil {
			t.Errorf("%s: the database was created before the configuration was checked", name)
		}
	}
}

func TestRunFailsWhenTheAddressIsTaken(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = ln.Close() }()
	if err := run(context.Background(), ln.Addr().String(), filepath.Join(t.TempDir(), "f.db"), serverEnv(nil)); err == nil {
		t.Fatal("expected an error")
	}
}

func TestMaxUsersFromEnv(t *testing.T) {
	for value, want := range map[string]int{"": 0, "0": 0, " 100 ": 100} {
		if got, err := maxUsersFromEnv(env(map[string]string{"MAX_USERS": value})); err != nil || got != want {
			t.Errorf("%q: got %d %v, want %d", value, got, err, want)
		}
	}
	for _, value := range []string{"-1", "cien", "100001"} {
		if _, err := maxUsersFromEnv(env(map[string]string{"MAX_USERS": value})); err == nil {
			t.Errorf("%q was accepted", value)
		}
	}
}

func TestGenerateNotificationsRunsOnceAndStopsWithTheContext(t *testing.T) {
	d, err := db.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	done := make(chan struct{})
	go func() {
		generateNotifications(ctx, store.New(d), false)
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("the generator did not stop")
	}
}

func eventually(t *testing.T, what string, ok func() bool) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for !ok() {
		if time.Now().After(deadline) {
			t.Fatalf("%s did not happen", what)
		}
		time.Sleep(20 * time.Millisecond)
	}
}

func newUserNamed(t *testing.T, s *store.Store, name string) *store.User {
	t.Helper()
	u, err := s.CreateUser(context.Background(), store.NewUser{Username: name, Email: name + "@example.com", Role: store.RoleUser, PasswordHash: "unused"})
	if err != nil {
		t.Fatal(err)
	}
	return u
}

func TestSharingABoardNotifiesThemWithoutWaitingForTheHour(t *testing.T) {
	d, err := db.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	s := store.New(d)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	alice, bob := newUserNamed(t, s, "alice"), newUserNamed(t, s, "bob")
	boards, err := s.As(alice.ID).ListBoards(ctx)
	if err != nil {
		t.Fatal(err)
	}
	go generateNotifications(ctx, s, false)

	if _, err := s.As(alice.ID).ShareBoard(ctx, boards[0].ID, "bob@example.com", store.AccessEdit); err != nil {
		t.Fatal(err)
	}
	eventually(t, "bob's notice", func() bool {
		list, err := s.As(bob.ID).Notifications(ctx)
		return err == nil && len(list) == 1 && list[0].Kind == store.NotifShared
	})
}

func TestPayingAnExpenseClearsItsNoticeWithoutWaitingForTheHour(t *testing.T) {
	d, err := db.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	s := store.New(d)
	s.Now = func() time.Time { return time.Date(2026, 3, 10, 17, 0, 0, 0, time.UTC) }
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	alice := s.As(newUserNamed(t, s, "alice").ID)
	boards, err := alice.ListBoards(ctx)
	if err != nil {
		t.Fatal(err)
	}
	sc, err := alice.Board(ctx, boards[0].ID)
	if err != nil {
		t.Fatal(err)
	}
	month, err := sc.CreateMonth(2026, 3, false, store.FundSettings{})
	if err != nil {
		t.Fatal(err)
	}
	go generateNotifications(ctx, s, false)

	rent := &store.FixedExpense{MonthID: month, Category: "Vivienda", Concept: "Arriendo", DueDate: "2026-03-10", Amount: 1800000, Status: "Pendiente"}
	if err := sc.SaveFixed(rent); err != nil {
		t.Fatal(err)
	}
	eventually(t, "the due notice", func() bool {
		list, err := alice.Notifications(ctx)
		return err == nil && len(list) > 0 && list[0].Title == "Arriendo vence hoy"
	})
	rent.Status = "Pagado"
	if err := sc.SaveFixed(rent); err != nil {
		t.Fatal(err)
	}
	eventually(t, "the due notice to clear and the month to be ready to close", func() bool {
		list, err := alice.Notifications(ctx)
		return err == nil && len(list) == 1 && list[0].Kind == store.NotifReadyToClose
	})
}
