// Package auth holds the credential primitives: password policy and hashing, session tokens and the
// login rate limiter. It knows nothing about storage or HTTP.
package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"golang.org/x/crypto/argon2"
)

const (
	MinPasswordLength = 12
	MaxPasswordLength = 128

	argonMemory  = 64 * 1024 // KiB
	argonTime    = 3
	argonThreads = 2
	argonKeyLen  = 32
	saltLen      = 16

	// Limits applied when reading a stored hash, so a corrupted or hostile value cannot exhaust memory.
	maxMemory  = 256 * 1024
	maxTime    = 10
	maxThreads = 16
)

// ErrPasswordPolicy is returned for passwords that are too short or too long.
var ErrPasswordPolicy = errors.New("password policy")

// CheckPassword enforces the only password rule: a length between 12 and 128 characters.
func CheckPassword(pw string) error {
	n := utf8.RuneCountInString(pw)
	if n < MinPasswordLength {
		return fmt.Errorf("%w: la contraseña debe tener al menos %d caracteres", ErrPasswordPolicy, MinPasswordLength)
	}
	if n > MaxPasswordLength {
		return fmt.Errorf("%w: la contraseña no puede superar %d caracteres", ErrPasswordPolicy, MaxPasswordLength)
	}
	return nil
}

// HashPassword returns an argon2id hash in the standard encoded form, with a random salt.
func HashPassword(pw string) (string, error) {
	salt := make([]byte, saltLen)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key := argon2.IDKey([]byte(pw), salt, argonTime, argonMemory, argonThreads, argonKeyLen)
	return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s", argon2.Version, argonMemory, argonTime, argonThreads,
		base64.RawStdEncoding.EncodeToString(salt), base64.RawStdEncoding.EncodeToString(key)), nil
}

// VerifyPassword reports whether pw matches the encoded hash. Malformed hashes never match.
func VerifyPassword(pw, encoded string) bool {
	parts := strings.Split(encoded, "$")
	if len(parts) != 6 || parts[1] != "argon2id" {
		return false
	}
	var version int
	if _, err := fmt.Sscanf(parts[2], "v=%d", &version); err != nil || version != argon2.Version {
		return false
	}
	var mem, t uint32
	var p uint8
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=%d", &mem, &t, &p); err != nil ||
		mem == 0 || mem > maxMemory || t == 0 || t > maxTime || p == 0 || p > maxThreads {
		return false
	}
	salt, err := base64.RawStdEncoding.DecodeString(parts[4])
	if err != nil || len(salt) == 0 {
		return false
	}
	want, err := base64.RawStdEncoding.DecodeString(parts[5])
	if err != nil || len(want) < 16 || len(want) > 64 {
		return false
	}
	got := argon2.IDKey([]byte(pw), salt, t, mem, p, uint32(len(want)))
	return subtle.ConstantTimeCompare(got, want) == 1
}

var (
	dummyOnce sync.Once
	dummyHash string
)

// SpendVerificationTime runs a full password verification that can never succeed. Login calls it when the
// user does not exist, so the response time does not reveal which usernames are real.
func SpendVerificationTime(pw string) bool {
	dummyOnce.Do(func() { dummyHash, _ = HashPassword("no-one-has-this-password-" + time.Now().String()) })
	return VerifyPassword(pw+"\x00", dummyHash) && false
}

// NewToken returns a random session token (for the cookie) and its hash (for the database).
func NewToken() (token, hash string, err error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", "", err
	}
	token = base64.RawURLEncoding.EncodeToString(b)
	return token, HashToken(token), nil
}

// HashToken is the value stored for a token. Tokens are random, so a plain SHA-256 is enough.
func HashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

// Limiter counts failed logins per key (an IP or a username). After max failures inside window the key is
// blocked for lockout. It is in memory: it resets on restart, which is acceptable for a single instance.
type Limiter struct {
	max          int
	window, lock time.Duration
	now          func() time.Time
	mu           sync.Mutex
	entries      map[string]*entry
	lastSweep    time.Time
}

type entry struct {
	count       int
	first       time.Time
	lockedUntil time.Time
}

func NewLimiter(max int, window, lockout time.Duration) *Limiter {
	return &Limiter{max: max, window: window, lock: lockout, now: time.Now, entries: map[string]*entry{}}
}

// Blocked reports whether key is locked out and for how long.
func (l *Limiter) Blocked(key string) (time.Duration, bool) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if e, ok := l.entries[key]; ok {
		if wait := e.lockedUntil.Sub(l.now()); wait > 0 {
			return wait, true
		}
	}
	return 0, false
}

// Fail records a failed attempt.
func (l *Limiter) Fail(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	l.sweep(now)
	e, ok := l.entries[key]
	if !ok || l.stale(e, now) {
		e = &entry{first: now}
		l.entries[key] = e
	}
	e.count++
	if e.count >= l.max {
		e.lockedUntil = now.Add(l.lock)
	}
}

// Reset forgets the failures of key (after a successful login).
func (l *Limiter) Reset(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.entries, key)
}

// stale reports whether an entry no longer matters: not locked, and its window has passed; or its lockout is over.
func (l *Limiter) stale(e *entry, now time.Time) bool {
	if !e.lockedUntil.IsZero() {
		return !e.lockedUntil.After(now)
	}
	return now.Sub(e.first) > l.window
}

// sweep drops stale entries, at most once per window, so memory follows the active keys.
func (l *Limiter) sweep(now time.Time) {
	if l.lastSweep.IsZero() {
		l.lastSweep = now
		return
	}
	if now.Sub(l.lastSweep) < l.window {
		return
	}
	l.lastSweep = now
	for k, e := range l.entries {
		if l.stale(e, now) {
			delete(l.entries, k)
		}
	}
}

func (l *Limiter) size() int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return len(l.entries)
}
