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
	"math/big"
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

// dummySalt is a fixed salt for SpendVerificationTime; the result is thrown away.
var dummySalt = []byte("finanzas-dummy-salt")

// SpendVerificationTime runs a password hash with the same cost as a real check and always returns false.
// Login calls it when there is nothing to verify against (unknown user, no password), so the response time
// does not reveal which usernames exist. It cannot fail: it hashes directly instead of storing a hash.
func SpendVerificationTime(pw string) bool {
	argon2.IDKey([]byte(pw), dummySalt, argonTime, argonMemory, argonThreads, argonKeyLen)
	return false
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

// Limiter allows each key (an IP or a username) max attempts inside window; after that it refuses for lockout.
// An attempt is counted when it is made, atomically, so a burst of parallel requests cannot all slip through
// before the failures are recorded. Callers Refund or Reset when the attempt turns out to be legitimate.
// It lives in memory and resets on restart, which is acceptable for a single instance.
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

// Attempt counts an attempt for key. It returns false, with how long to wait, when key is locked out.
func (l *Limiter) Attempt(key string) (wait time.Duration, ok bool) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	l.sweep(now)
	e, found := l.entries[key]
	if found {
		if w := e.lockedUntil.Sub(now); w > 0 {
			return w, false
		}
	}
	if !found || l.stale(e, now) {
		e = &entry{first: now}
		l.entries[key] = e
	}
	e.count++
	if e.count >= l.max {
		e.lockedUntil = now.Add(l.lock)
	}
	return 0, true
}

// Refund takes back one attempt (a successful login should not count against its address).
func (l *Limiter) Refund(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if e, ok := l.entries[key]; ok {
		if e.count--; e.count <= 0 {
			delete(l.entries, key)
		} else if e.count < l.max {
			e.lockedUntil = time.Time{}
		}
	}
}

// Reset forgets key entirely (after a successful login).
func (l *Limiter) Reset(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.entries, key)
}

// Gate bounds how much work runs at once. Password hashing allocates 64 MiB, so without a bound a burst of
// requests could exhaust memory. Work that does not fit is refused, not queued.
type Gate struct{ slots chan struct{} }

func NewGate(n int) *Gate { return &Gate{slots: make(chan struct{}, n)} }

// TryAcquire takes a slot if one is free. Every successful call must be paired with Release.
func (g *Gate) TryAcquire() bool {
	select {
	case g.slots <- struct{}{}:
		return true
	default:
		return false
	}
}

func (g *Gate) Release() { <-g.slots }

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

// generatedPasswordAlphabet leaves out the characters that are easy to confuse when copied by hand: 0 O 1 l I.
const generatedPasswordAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"

const generatedPasswordLength = 20

// GeneratePassword returns a random temporary password (20 characters from a 57-character alphabet, about 117
// bits) for an admin to hand to someone. It always satisfies CheckPassword.
func GeneratePassword() (string, error) {
	alphabet := big.NewInt(int64(len(generatedPasswordAlphabet)))
	out := make([]byte, generatedPasswordLength)
	for i := range out {
		n, err := rand.Int(rand.Reader, alphabet) // uniform: no modulo bias
		if err != nil {
			return "", err
		}
		out[i] = generatedPasswordAlphabet[n.Int64()]
	}
	return string(out), nil
}
