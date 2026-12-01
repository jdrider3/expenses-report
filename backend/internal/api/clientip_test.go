package api

import (
	"net/http"
	"net/http/httptest"
	"net/netip"
	"testing"
)

func prefixes(t *testing.T, cidrs ...string) []netip.Prefix {
	t.Helper()
	var out []netip.Prefix
	for _, c := range cidrs {
		p, err := netip.ParsePrefix(c)
		if err != nil {
			t.Fatal(err)
		}
		out = append(out, p)
	}
	return out
}

func requestFrom(remote string, xff ...string) *http.Request {
	r := httptest.NewRequest("GET", "/api/auth/config", nil)
	r.RemoteAddr = remote
	for _, v := range xff {
		r.Header.Add("X-Forwarded-For", v)
	}
	return r
}

func TestClientIPIgnoresForwardedHeadersUnlessTheSenderIsATrustedProxy(t *testing.T) {
	proxies := prefixes(t, "10.0.0.0/8", "192.0.2.0/24", "fd00::/8")
	tests := []struct {
		name    string
		trusted []netip.Prefix
		remote  string
		xff     []string
		want    string
	}{
		{"no proxies configured, header ignored", nil, "203.0.113.9:1234", []string{"1.2.3.4"}, "203.0.113.9"},
		{"sender is not a proxy, spoofed header ignored", proxies, "203.0.113.9:1234", []string{"1.2.3.4"}, "203.0.113.9"},
		{"trusted proxy, one client", proxies, "10.0.0.1:443", []string{"198.51.100.7"}, "198.51.100.7"},
		{"trusted proxy, no header", proxies, "10.0.0.1:443", nil, "10.0.0.1"},
		{"the client's own spoofed entry is to the left of the real one", proxies, "10.0.0.1:443", []string{"6.6.6.6, 198.51.100.7"}, "198.51.100.7"},
		{"a chain of trusted proxies is skipped", proxies, "10.0.0.1:443", []string{"198.51.100.7, 10.0.0.2, 192.0.2.5"}, "198.51.100.7"},
		{"everything in the header is a trusted proxy", proxies, "10.0.0.1:443", []string{"10.0.0.2, 10.0.0.3"}, "10.0.0.1"},
		{"a malformed entry is not believed", proxies, "10.0.0.1:443", []string{"garbage"}, "10.0.0.1"},
		{"a malformed entry stops the walk", proxies, "10.0.0.1:443", []string{"198.51.100.7, garbage, 10.0.0.2"}, "10.0.0.1"},
		{"empty header", proxies, "10.0.0.1:443", []string{""}, "10.0.0.1"},
		{"several header lines are read as one list", proxies, "10.0.0.1:443", []string{"6.6.6.6", "198.51.100.7"}, "198.51.100.7"},
		{"entries with a port", proxies, "10.0.0.1:443", []string{"198.51.100.7:4711"}, "198.51.100.7"},
		{"ipv6 client behind an ipv6 proxy", proxies, "[fd00::1]:443", []string{"2001:db8::5"}, "2001:db8::5"},
		{"ipv6 entry with a port", proxies, "10.0.0.1:443", []string{"[2001:db8::5]:80"}, "2001:db8::5"},
		{"the same address in another notation is the same key", proxies, "10.0.0.1:443", []string{"2001:DB8:0::5"}, "2001:db8::5"},
		{"an ipv4-mapped proxy address is still the proxy", proxies, "[::ffff:10.0.0.1]:443", []string{"198.51.100.7"}, "198.51.100.7"},
		{"an ipv4-mapped client is the ipv4 client", proxies, "10.0.0.1:443", []string{"::ffff:198.51.100.7"}, "198.51.100.7"},
		{"a remote address without a port", proxies, "203.0.113.9", []string{"1.2.3.4"}, "203.0.113.9"},
		{"a remote address that is not an IP", proxies, "@", []string{"1.2.3.4"}, "@"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			a := &API{TrustedProxies: tc.trusted}
			if got := a.clientIP(requestFrom(tc.remote, tc.xff...)); got != tc.want {
				t.Fatalf("clientIP = %q, want %q", got, tc.want)
			}
		})
	}
}

// The reason this exists: behind a proxy every client arrives from the proxy's address, so the login limiter would
// lock everybody out after 20 failures from anyone.
func TestTheLoginLimiterSeesTheRealClientBehindATrustedProxy(t *testing.T) {
	f := newAuthFixture(t)
	f.a.TrustedProxies = prefixes(t, "192.0.2.0/24") // the fixture's peer address
	attempt := func(client string, user string) int {
		return f.raw(t, "POST", "/api/auth/login", `{"username":"`+user+`","password":"not-a-password"}`, "127.0.0.1:8080", "", map[string]string{"X-Forwarded-For": client}).Code
	}
	for i := 0; i < 20; i++ {
		attempt("203.0.113.5", "nobody"+itoa(i))
	}
	if got := attempt("203.0.113.5", "nobody-else"); got != http.StatusTooManyRequests {
		t.Fatalf("a client that guessed 20 times must be limited: %d", got)
	}
	if got := attempt("203.0.113.6", "someone"); got != http.StatusUnauthorized {
		t.Fatalf("another client behind the same proxy must not be limited: %d", got)
	}
}

func TestWithoutTrustedProxiesAForgedHeaderCannotEscapeTheLimiter(t *testing.T) {
	f := newAuthFixture(t) // no trusted proxies
	for i := 0; i < 25; i++ {
		f.raw(t, "POST", "/api/auth/login", `{"username":"nobody`+itoa(i)+`","password":"x"}`, "127.0.0.1:8080", "", map[string]string{"X-Forwarded-For": "198.51.100." + itoa(i)})
	}
	if got := f.raw(t, "POST", "/api/auth/login", badLogin, "127.0.0.1:8080", "", map[string]string{"X-Forwarded-For": "198.51.100.200"}).Code; got != http.StatusTooManyRequests {
		t.Fatalf("rotating the header must not reset the limit: %d", got)
	}
}

func TestTheAuditLogRecordsTheRealClientAddress(t *testing.T) {
	f := newAuthFixture(t)
	f.a.TrustedProxies = prefixes(t, "192.0.2.0/24")
	f.raw(t, "POST", "/api/auth/login", `{"username":"ana","password":"wrong-password-1"}`, "127.0.0.1:8080", "", map[string]string{"X-Forwarded-For": "203.0.113.5"})
	adm := admin(t, f)
	found := false
	for _, e := range f.auditEvents(t, adm, "") {
		if e.Action == "login.failure" && e.IP == "203.0.113.5" {
			found = true
		}
	}
	if !found {
		t.Fatal("the failed login should be logged from 203.0.113.5, not from the proxy")
	}
}
