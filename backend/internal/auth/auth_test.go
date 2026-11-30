package auth

import (
	"strings"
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

func TestLimiterLocksAfterRepeatedFailuresAndRecovers(t *testing.T) {
	now := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	l := NewLimiter(3, 10*time.Minute, 15*time.Minute)
	l.now = func() time.Time { return now }

	for i := 0; i < 3; i++ {
		if wait, blocked := l.Blocked("ip:1"); blocked {
			t.Fatalf("blocked after %d failures (wait %v)", i, wait)
		}
		l.Fail("ip:1")
	}
	wait, blocked := l.Blocked("ip:1")
	if !blocked || wait != 15*time.Minute {
		t.Fatalf("after 3 failures: blocked=%v wait=%v", blocked, wait)
	}
	if _, blocked := l.Blocked("ip:2"); blocked {
		t.Fatal("keys are independent")
	}

	now = now.Add(5 * time.Minute)
	if wait, blocked := l.Blocked("ip:1"); !blocked || wait != 10*time.Minute {
		t.Fatalf("5 minutes into the lockout: blocked=%v wait=%v", blocked, wait)
	}
	now = now.Add(10*time.Minute + time.Second)
	if _, blocked := l.Blocked("ip:1"); blocked {
		t.Fatal("the lockout must end")
	}
	l.Fail("ip:1") // the counter starts over after a lockout
	if _, blocked := l.Blocked("ip:1"); blocked {
		t.Fatal("one failure after recovering must not lock again")
	}
}

func TestLimiterForgetsOldFailuresAndResetsOnSuccess(t *testing.T) {
	now := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	l := NewLimiter(3, 10*time.Minute, 15*time.Minute)
	l.now = func() time.Time { return now }

	l.Fail("u")
	l.Fail("u")
	now = now.Add(11 * time.Minute) // outside the window: those two no longer count
	l.Fail("u")
	if _, blocked := l.Blocked("u"); blocked {
		t.Fatal("failures outside the window must not add up")
	}
	l.Fail("u")
	l.Reset("u")
	l.Fail("u")
	l.Fail("u")
	if _, blocked := l.Blocked("u"); blocked {
		t.Fatal("a successful login must clear the failures")
	}
}

func TestLimiterDoesNotGrowWithoutBound(t *testing.T) {
	now := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	l := NewLimiter(3, time.Minute, time.Minute)
	l.now = func() time.Time { return now }
	for i := 0; i < 1000; i++ {
		l.Fail(strings.Repeat("k", 1) + time.Duration(i).String())
	}
	now = now.Add(time.Hour)
	l.Fail("fresh") // forgotten entries are dropped when the limiter is next used
	if n := l.size(); n > 1 {
		t.Fatalf("expired entries kept: %d", n)
	}
}
