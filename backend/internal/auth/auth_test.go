package auth

import (
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestPasswordPolicy(t *testing.T) {
	tests := []struct {
		name string
		pw   string
		ok   bool
	}{
		{"12 characters", "abcdefghijkl", true},
		{"11 characters", "abcdefghijk", false},
		{"empty", "", false},
		{"spaces count as characters", "una frase larga", true},
		{"unicode counts characters, not bytes", "ñññññññññññ", false}, // 11 runes, 22 bytes
		{"12 unicode characters", "ñññññññññññá", true},
		{"128 characters", strings.Repeat("a", 128), true},
		{"129 characters", strings.Repeat("a", 129), false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if err := CheckPassword(tc.pw); (err == nil) != tc.ok {
				t.Fatalf("CheckPassword(%q) = %v, want ok=%v", tc.pw, err, tc.ok)
			}
		})
	}
}

func TestHashAndVerifyPassword(t *testing.T) {
	h1, err := HashPassword("correct horse battery")
	if err != nil {
		t.Fatal(err)
	}
	h2, _ := HashPassword("correct horse battery")
	if h1 == h2 {
		t.Fatal("hashes of the same password must differ (random salt)")
	}
	if strings.Contains(h1, "correct horse") || !strings.HasPrefix(h1, "$argon2id$") {
		t.Fatalf("unexpected hash format %q", h1)
	}
	if !VerifyPassword("correct horse battery", h1) || !VerifyPassword("correct horse battery", h2) {
		t.Fatal("the right password must verify")
	}
	if VerifyPassword("correct horse batterz", h1) || VerifyPassword("", h1) {
		t.Fatal("a wrong password must not verify")
	}
}

func TestVerifyPasswordRejectsMalformedHashes(t *testing.T) {
	for _, bad := range []string{
		"", "plain", "$argon2id$", "$bcrypt$v=19$m=1,t=1,p=1$c2FsdA$aGFzaA",
		"$argon2id$v=19$m=x,t=1,p=1$c2FsdA$aGFzaA", "$argon2id$v=19$m=65536,t=3,p=2$!!!$aGFzaA",
		"$argon2id$v=19$m=65536,t=3,p=2$c2FsdA$!!!", "$argon2id$v=18$m=65536,t=3,p=2$c2FsdA$aGFzaA",
		"$argon2id$v=19$m=4294967295,t=3,p=2$c2FsdA$aGFzaA", // absurd memory cost must not be honoured
	} {
		if VerifyPassword("whatever-pass", bad) {
			t.Errorf("%q must not verify", bad)
		}
	}
}

func TestWastedWorkForUnknownUsersTakesNoShortcut(t *testing.T) {
	// A login for a user that does not exist must still run a full verification, so timing does not reveal it.
	if SpendVerificationTime("nope") {
		t.Fatal("the dummy verification can never succeed")
	}
}

func TestTokens(t *testing.T) {
	tok, hash, err := NewToken()
	if err != nil {
		t.Fatal(err)
	}
	tok2, hash2, _ := NewToken()
	if tok == tok2 || hash == hash2 {
		t.Fatal("tokens must be unique")
	}
	if len(tok) < 40 {
		t.Fatalf("token too short to be unguessable: %d chars", len(tok))
	}
	if HashToken(tok) != hash || HashToken(tok2) != hash2 {
		t.Fatal("HashToken must reproduce the stored hash")
	}
	if hash == tok || strings.Contains(hash, tok) {
		t.Fatal("the stored value must not be the token")
	}
	if HashToken("") == HashToken("x") {
		t.Fatal("different inputs, different hashes")
	}
}

func TestLimiterBlocksAfterTheAllowedAttemptsAndRecovers(t *testing.T) {
	now := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	l := NewLimiter(3, 10*time.Minute, 15*time.Minute)
	l.now = func() time.Time { return now }

	for i := 0; i < 3; i++ {
		if wait, ok := l.Attempt("ip:1"); !ok {
			t.Fatalf("attempt %d refused (wait %v)", i+1, wait)
		}
	}
	wait, ok := l.Attempt("ip:1")
	if ok || wait != 15*time.Minute {
		t.Fatalf("4th attempt: ok=%v wait=%v", ok, wait)
	}
	if _, ok := l.Attempt("ip:2"); !ok {
		t.Fatal("keys are independent")
	}

	now = now.Add(5 * time.Minute)
	if wait, ok := l.Attempt("ip:1"); ok || wait != 10*time.Minute {
		t.Fatalf("5 minutes into the lockout: ok=%v wait=%v", ok, wait)
	}
	now = now.Add(10*time.Minute + time.Second)
	if _, ok := l.Attempt("ip:1"); !ok {
		t.Fatal("the lockout must end")
	}
	if _, ok := l.Attempt("ip:1"); !ok {
		t.Fatal("the counter starts over after a lockout")
	}
}

func TestLimiterCountsConcurrentAttemptsExactly(t *testing.T) {
	l := NewLimiter(5, time.Minute, time.Minute)
	var allowed atomic.Int32
	var wg sync.WaitGroup
	for i := 0; i < 100; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, ok := l.Attempt("same"); ok {
				allowed.Add(1)
			}
		}()
	}
	wg.Wait()
	if allowed.Load() != 5 {
		t.Fatalf("a burst let %d attempts through, want exactly 5", allowed.Load())
	}
}

func TestLimiterForgetsOldAttemptsRefundsAndResets(t *testing.T) {
	now := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	l := NewLimiter(3, 10*time.Minute, 15*time.Minute)
	l.now = func() time.Time { return now }

	l.Attempt("u")
	l.Attempt("u")
	now = now.Add(11 * time.Minute) // outside the window: those two no longer count
	l.Attempt("u")
	if _, ok := l.Attempt("u"); !ok {
		t.Fatal("attempts outside the window must not add up")
	}

	l.Reset("u")
	for i := 0; i < 3; i++ {
		if _, ok := l.Attempt("u"); !ok {
			t.Fatalf("after Reset, attempt %d refused", i+1)
		}
	}
	l.Reset("u")
	l.Attempt("u")
	l.Attempt("u")
	l.Refund("u") // a successful login does not count against the address
	l.Attempt("u")
	if _, ok := l.Attempt("u"); !ok {
		t.Fatal("a refunded attempt must not count")
	}
	l.Refund("never-seen") // harmless

	// Refunding the attempt that tripped the limit lifts the lock it just set.
	l.Reset("v")
	l.Attempt("v")
	l.Attempt("v")
	l.Attempt("v") // third attempt: locks
	l.Refund("v")
	if _, ok := l.Attempt("v"); !ok {
		t.Fatal("a refunded attempt must not leave the key locked")
	}
}

func TestLimiterDoesNotGrowWithoutBound(t *testing.T) {
	now := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	l := NewLimiter(3, time.Minute, time.Minute)
	l.now = func() time.Time { return now }
	for i := 0; i < 1000; i++ {
		l.Attempt(time.Duration(i).String())
	}
	now = now.Add(time.Hour)
	l.Attempt("fresh") // forgotten entries are dropped when the limiter is next used
	if n := l.size(); n > 1 {
		t.Fatalf("expired entries kept: %d", n)
	}
}

func TestGateLimitsConcurrentWork(t *testing.T) {
	g := NewGate(2)
	for i := 0; i < 2; i++ {
		if !g.TryAcquire() {
			t.Fatalf("slot %d must be available", i+1)
		}
	}
	if g.TryAcquire() {
		t.Fatal("a third must be refused, not queued")
	}
	g.Release()
	if !g.TryAcquire() {
		t.Fatal("a released slot is reusable")
	}
	if NewGate(0).TryAcquire() {
		t.Fatal("a gate with no slots refuses everything")
	}
}
