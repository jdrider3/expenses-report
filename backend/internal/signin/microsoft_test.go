package signin

import (
	"context"
	"testing"
)

func TestNewMicrosoftTargetsPersonalAccountsOnly(t *testing.T) {
	c := NewMicrosoft("id", "secret", "https://app.example/api/auth/microsoft/callback")
	if c.issuer != "https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0" {
		t.Fatalf("issuer = %q", c.issuer)
	}
}

func TestMicrosoftTrustsOnlyItsOwnMailDomains(t *testing.T) {
	for email, trusted := range map[string]bool{
		"ana@outlook.com": true, "ana@Hotmail.com": true, "ana@live.com.mx": true, "ana@msn.com": true, "ana@outlook.es": true,
		"ana@gmail.com": false, "ana@company.com": false, "ana@outlook.com.evil.example": false,
		"ana@sub.outlook.com": false, "outlook.com": false, "@outlook.com": false, "": false,
	} {
		t.Run(email, func(t *testing.T) {
			f := newFake(t)
			f.mutate = func(c map[string]any) {
				c["email"] = email
				delete(c, "email_verified") // Microsoft does not send it
			}
			c := f.client()
			c.identify = microsoftIdentity
			verifier, _ := begin(t, f, c)
			id, err := c.Exchange(context.Background(), goodCode, verifier, testNonce)
			if err != nil {
				t.Fatal(err)
			}
			if id.EmailTrusted != trusted || id.Email != email || id.Subject != "google-sub-42" {
				t.Fatalf("identity = %+v, want trusted %v", id, trusted)
			}
		})
	}
}
