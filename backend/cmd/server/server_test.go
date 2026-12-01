package main

import (
	"context"
	"io"
	"net"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestBaseURLFromEnv(t *testing.T) {
	tests := []struct {
		base    string
		want    string
		wantErr bool
	}{
		{"", "", false}, // development: no BASE_URL
		{"http://localhost:5173", "http://localhost:5173", false},
		{"http://127.0.0.1:4173/", "http://127.0.0.1:4173", false},
		{"http://[::1]:5173", "http://[::1]:5173", false},
		{"https://finanzas.example.com", "https://finanzas.example.com", false},
		{"https://finanzas.example.com/", "https://finanzas.example.com", false},
		{"https://finanzas.example.com:8443", "https://finanzas.example.com:8443", false},
		{"http://finanzas.example.com", "", true}, // a public site must be https
		{"http://192.0.2.10", "", true},           // also by IP
		{"ftp://finanzas.example.com", "", true},  // not a web address
		{"finanzas.example.com", "", true},        // no scheme
		{"not a url", "", true},
		{"https://", "", true},
		{"https://finanzas.example.com/app", "", true}, // the app lives at the root: cookies and redirects assume it
	}
	for _, tc := range tests {
		t.Run(tc.base, func(t *testing.T) {
			got, err := baseURLFromEnv(env(map[string]string{"BASE_URL": tc.base}))
			if (err != nil) != tc.wantErr || got != tc.want {
				t.Fatalf("baseURLFromEnv(%q) = %q, %v; want %q, error=%v", tc.base, got, err, tc.want, tc.wantErr)
			}
		})
	}
}

func TestTrustedProxiesFromEnv(t *testing.T) {
	got, err := trustedProxiesFromEnv(env(map[string]string{"TRUSTED_PROXIES": " 10.0.0.0/8, 192.0.2.1 ;::1\nfd00::/8 "}))
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"10.0.0.0/8", "192.0.2.1/32", "::1/128", "fd00::/8"}
	if len(got) != len(want) {
		t.Fatalf("got %v", got)
	}
	for i, w := range want {
		if got[i].String() != w {
			t.Errorf("entry %d = %s, want %s", i, got[i], w)
		}
	}
	if got, err := trustedProxiesFromEnv(env(nil)); err != nil || len(got) != 0 {
		t.Fatalf("unset must mean no trusted proxy: %v %v", got, err)
	}
}

func TestTrustedProxiesFromEnvRefusesWhatWouldTrustEveryone(t *testing.T) {
	for _, bad := range []string{"nope", "10.0.0.0/33", "0.0.0.0/0", "::/0", "10.0.0.1, 0.0.0.0/0", "10.0.0.1/8x"} {
		if _, err := trustedProxiesFromEnv(env(map[string]string{"TRUSTED_PROXIES": bad})); err == nil {
			t.Errorf("%q must be refused: trusting every address lets anyone forge their IP", bad)
		}
	}
}

func TestTheServerHasTimeoutsSoSlowClientsCannotHoldItOpen(t *testing.T) {
	srv := newServer(http.NotFoundHandler(), defaultTimeouts)
	if srv.ReadHeaderTimeout <= 0 || srv.ReadTimeout <= 0 || srv.WriteTimeout <= 0 || srv.IdleTimeout <= 0 {
		t.Fatalf("timeouts must all be set: %+v", srv)
	}
	if srv.ReadHeaderTimeout > srv.ReadTimeout || srv.MaxHeaderBytes <= 0 || srv.MaxHeaderBytes > 1<<20 {
		t.Fatalf("header limits: %+v", srv)
	}
}

func TestASlowClientThatNeverFinishesItsHeadersIsDisconnected(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	srv := newServer(http.NotFoundHandler(), timeouts{readHeader: 100 * time.Millisecond, read: time.Second, write: time.Second, idle: time.Second})
	go func() { _ = srv.Serve(ln) }()
	defer func() { _ = srv.Close() }()

	conn, err := net.Dial("tcp", ln.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close() }()
	if _, err := conn.Write([]byte("GET /api/months HTTP/1.1\r\nHost: x\r\n")); err != nil { // no blank line: the request never ends
		t.Fatal(err)
	}
	_ = conn.SetReadDeadline(time.Now().Add(3 * time.Second))
	start := time.Now()
	_, err = io.ReadAll(conn)
	if ne, ok := err.(net.Error); ok && ne.Timeout() {
		t.Fatalf("the server was still holding the connection after %v", time.Since(start))
	}
}

func listenAndServe(t *testing.T, ctx context.Context, h http.Handler, grace time.Duration) (addr string, done chan error) {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	done = make(chan error, 1)
	go func() { done <- serve(ctx, newServer(h, defaultTimeouts), ln, grace) }()
	return ln.Addr().String(), done
}

func TestShuttingDownLetsARequestInFlightFinish(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	started := make(chan struct{})
	addr, done := listenAndServe(t, ctx, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		close(started)
		time.Sleep(300 * time.Millisecond)
		_, _ = io.WriteString(w, "finished")
	}), 5*time.Second)

	body := make(chan string, 1)
	go func() {
		resp, err := http.Get("http://" + addr + "/")
		if err != nil {
			body <- "error: " + err.Error()
			return
		}
		defer func() { _ = resp.Body.Close() }()
		b, _ := io.ReadAll(resp.Body)
		body <- string(b)
	}()
	<-started
	cancel() // SIGTERM arrives while the request is being handled

	if got := <-body; got != "finished" {
		t.Fatalf("the request in flight was cut off: %q", got)
	}
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("a clean shutdown is not an error: %v", err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("serve did not return after the shutdown")
	}
	if c, err := net.DialTimeout("tcp", addr, 300*time.Millisecond); err == nil {
		_ = c.Close()
		t.Fatal("the server still accepts connections after shutting down")
	}
}

func TestShuttingDownGivesUpOnARequestThatNeverEnds(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	started := make(chan struct{})
	release := make(chan struct{})
	defer close(release)
	addr, done := listenAndServe(t, ctx, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		close(started)
		<-release
	}), 150*time.Millisecond)

	go func() { _, _ = http.Get("http://" + addr + "/") }()
	<-started
	cancel()
	select {
	case err := <-done:
		if err == nil || !strings.Contains(err.Error(), "shut down") {
			t.Fatalf("err = %v, want an error saying the shutdown was not clean", err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("a stuck request kept the server from stopping")
	}
}

func TestServeReturnsTheErrorWhenTheServerCannotRun(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	_ = ln.Close() // serving on a closed listener fails at once
	if err := serve(context.Background(), newServer(http.NotFoundHandler(), defaultTimeouts), ln, time.Second); err == nil {
		t.Fatal("expected an error")
	}
}
