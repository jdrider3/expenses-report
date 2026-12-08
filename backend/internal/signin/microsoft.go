package signin

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
)

// MicrosoftIssuer is the OpenID provider for personal Microsoft accounts only (Outlook, Hotmail, Live). The GUID is the
// tenant Microsoft keeps for consumers, so a work or school account cannot get a token this client accepts.
const MicrosoftIssuer = "https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0"

// NewMicrosoft returns a client for personal Microsoft accounts.
func NewMicrosoft(clientID, clientSecret, redirectURL string) *Client {
	c := newClient(MicrosoftIssuer, clientID, clientSecret, redirectURL, &http.Client{Timeout: 10 * time.Second})
	c.identify = microsoftIdentity
	return c
}

// microsoftDomains are mail domains only Microsoft can hand out. Microsoft does not promise that the email claim is
// verified, so an address elsewhere (a personal account can be opened with a Gmail one) is never used to find or create
// an account. Add a domain here only when it is Microsoft's.
var microsoftDomains = func() map[string]bool {
	m := map[string]bool{}
	for _, d := range strings.Fields(`
		outlook.com outlook.es outlook.fr outlook.de outlook.it outlook.pt outlook.at outlook.be outlook.cl outlook.cz
		outlook.dk outlook.hu outlook.ie outlook.in outlook.jp outlook.kr outlook.lv outlook.my outlook.ph outlook.sa
		outlook.sg outlook.sk outlook.co.id outlook.co.il outlook.co.nz outlook.co.th outlook.com.ar outlook.com.au
		outlook.com.br outlook.com.gr outlook.com.pe outlook.com.py outlook.com.tr outlook.com.vn
		hotmail.com hotmail.es hotmail.fr hotmail.de hotmail.it hotmail.co.uk hotmail.co.jp hotmail.com.ar hotmail.com.br
		live.com live.ca live.co.uk live.dk live.fr live.it live.nl live.no live.se live.com.ar live.com.au live.com.mx
		live.com.pt
		msn.com`) {
		m[d] = true
	}
	return m
}()

// microsoftIdentity accepts any signed token of a personal account: someone already linked signs in by subject, whatever
// their email. The email is only trusted when its domain is Microsoft's own.
func microsoftIdentity(idt *oidc.IDToken) (Identity, error) {
	var claims struct {
		Email string `json:"email"`
	}
	if err := idt.Claims(&claims); err != nil {
		return Identity{}, fmt.Errorf("read id token claims: %w", err)
	}
	at := strings.LastIndex(claims.Email, "@")
	trusted := at > 0 && microsoftDomains[strings.ToLower(claims.Email[at+1:])]
	return Identity{Subject: idt.Subject, Email: claims.Email, EmailTrusted: trusted}, nil
}
