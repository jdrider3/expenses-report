# Signing in with Google: setup

The app can sign people in with Google (OpenID Connect). It is optional: without the settings below everyone signs
in with a username and password. **With them, regular users have no password** and only the admin keeps one, so every
regular account needs its email (set it on the Usuarios page). [Microsoft sign-in](microsoft-setup.md) is independent,
and the same email with both providers is one account.

Signing in only works for an existing account, which the admin creates on the Usuarios page. If the server has
`MAX_USERS` set (open signup), a new person with a verified Google email gets an account on their first sign-in until
that limit is reached. Google's consent screen does **not** restrict who gets that far, even in Testing (see step 1):
the app decides who gets in. Each account has its own private data.

## 1. Create the Google credentials (once)

1. Open the [Google Cloud console](https://console.cloud.google.com/) and create a project (or pick one).
2. **APIs & Services → OAuth consent screen** (called *Google Auth Platform* in the newer console):
   - User type **External**, app name `Finanzas`, your email as support and developer contact.
   - Scopes: nothing to add. The app asks only for `openid` and `email`. No sensitive scopes.
   - You can leave the app in **Testing**, without adding test users. Google exempts apps that ask only for name,
     email and profile from the test user list, the warning screen and the 7-day expiry
     ([Manage App Audience](https://support.google.com/cloud/answer/15549945)). So the Testing status is not a lock:
     with `MAX_USERS` set, any Google account can take a place.
   - Publishing is not needed. Google requires a home page and a privacy policy link for published external apps,
     and the app has neither page.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type **Web application**.
   - **Authorized redirect URIs**: `http://localhost:5173/api/auth/google/callback`
     (the address you open the app at, plus `/api/auth/google/callback`; Google allows plain `http` only for
     `localhost`).
   - Copy the **Client ID** and **Client secret**.

## 2. Configure the server

Put these in `backend/.env` (git-ignored; `task be-dev` loads it), next to the account variables described in
`CLAUDE.md`:

```
GOOGLE_CLIENT_ID=<client id from step 1>
GOOGLE_CLIENT_SECRET=<client secret from step 1>
BASE_URL=http://localhost:5173
```

- `BASE_URL` is the address people use to reach the app. The redirect URI registered with Google must be exactly
  `BASE_URL` + `/api/auth/google/callback`. In development that is the Vite address, because Vite forwards `/api`
  to the backend and the login cookie must belong to the address in the browser.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` go together: with only one of them the server refuses to start,
  so a typo is not mistaken for "Google is off".
- Never commit the secret. In the cloud, set the same variables through the platform (for example AWS Secrets
  Manager or SSM Parameter Store), and register the production redirect URI
  (`https://<your domain>/api/auth/google/callback`) in the same Google client.

## 3. Try it

```
task be-dev      # terminal 1
task fe-dev      # terminal 2
```

Open <http://localhost:5173>. The login page shows **Iniciar sesión con Google**. The server log says
`Inicio de sesión con Google activo` with the redirect URI it expects.

## What the server checks

- The browser is sent to Google with a one-time `state`, a `nonce` and a PKCE challenge. They are kept in a
  short-lived `HttpOnly` cookie, and the cookie works once.
- On return it checks the `state`, exchanges the code (sending the client secret from the server, never from the
  browser), and verifies the ID token: Google's signature, issuer, audience, expiry and the `nonce`.
- Google must report the email as **verified**.
- The account is found by the Google identity if it is linked already, or else by the verified email. It must be an
  **active, regular user** (never the admin), and an account linked to one Google identity cannot be taken over by
  another one with the same email.
- Every failure sends the person back to the login page with the same message, so the answer does not reveal which
  emails have accounts. The real reason is in the server log, without tokens or emails.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Google shows `redirect_uri_mismatch` | The URI registered in step 1 is not exactly `BASE_URL` + `/api/auth/google/callback`. |
| Google shows "access blocked" / "app not verified" | The client asks for more than `openid` and `email`, or the address is blocked by its own organization. In Testing, adding it under **Test users** may help. |
| Back on the login page with "No se pudo iniciar sesión con Google" | Read the server log line `google sign-in refused: ...`. Typical reasons: no account has the email (create it on the Usuarios page, or open signup with `MAX_USERS`), the account is inactive, or the browser lost the flow cookie (opened the callback in another browser, or took more than 10 minutes). |
| No **Iniciar sesión con Google** button | `GET /api/auth/config` says `"google": false`: the server was started without the Google variables. |
| Server exits with `google sign-in needs ... too` | Only some of `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `BASE_URL` are set. |
| Server exits with `BASE_URL ... Google only accepts https` | A non-localhost `BASE_URL` must use `https`. |
