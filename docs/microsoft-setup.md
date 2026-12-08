# Signing in with Microsoft: setup

The app can sign people in with a **personal** Microsoft account (Outlook, Hotmail, Live). Work and school accounts are
not accepted. It is optional and independent of [Google](google-setup.md): turn on either or both. With either one on,
**regular users have no password** and only the admin keeps one.

## Which accounts get in

- The first time, the account is found (or, with `MAX_USERS`, created) by email, and only an address on a Microsoft
  domain counts: `outlook.com`, `hotmail.com`, `live.com`, `msn.com` and the country variants listed in
  `backend/internal/signin/microsoft.go`. Microsoft
  [does not promise](https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference) that the email
  it reports is verified, so a Microsoft account opened with a Gmail or other address is refused. Those people use Google.
- The same email with Google and Microsoft is **one account**, whichever came first.
- After that first time the person is recognized by Microsoft's permanent identifier, not by email.
- Admins and inactive accounts are refused.

## 1. Register the app (once)

1. Open the [Microsoft Entra admin center](https://entra.microsoft.com). Registering needs a directory (tenant); a
   personal account without one has to create a free Azure account first.
2. **Entra ID → App registrations → New registration**:
   - Name `Mis Finanzas App`.
   - Supported account types: **Personal accounts only**.
3. **Authentication → Add a platform → Web**, with redirect URI `https://<your domain>/api/auth/microsoft/callback`
   (and `http://localhost:5173/api/auth/microsoft/callback` for development).
4. **Certificates & secrets → New client secret**. Copy its **Value** (not the Secret ID); it is shown only once.
5. Copy the **Application (client) ID** from Overview.

## 2. Configure the server

In `backend/.env` locally, or `/etc/finanzas/finanzas.env` in production (then restart the service):

```
MICROSOFT_CLIENT_ID=<application (client) id>
MICROSOFT_CLIENT_SECRET=<secret value>
BASE_URL=http://localhost:5173
```

The three go together: with only some of them the server refuses to start. The log says
`Inicio de sesión con Microsoft activo` with the redirect URI it expects. Never commit the secret.

## Renewing the secret

Client secrets expire (24 months at most), and Microsoft sign-in stops working when they do. Put the date in your
calendar. To renew: create a second secret, put it in `MICROSOFT_CLIENT_SECRET`, restart, check a sign-in, then delete
the old one.

## Troubleshooting

Every refusal shows the same message on the login page; the reason is in the server log as
`microsoft sign-in refused: ...`.

| Symptom | Likely cause |
| --- | --- |
| Microsoft reports `unauthorized_client: The client does not exist or is not enabled for consumers` | `MICROSOFT_CLIENT_ID` is not the **Application (client) ID** from Overview (the **Secret ID** looks just like it), or the app does not allow personal accounts. |
| Microsoft reports a redirect URI mismatch | The registered URI is not exactly `BASE_URL` + `/api/auth/microsoft/callback`. |
| `the provider does not vouch for this email address` | The Microsoft account uses a non-Microsoft address. |
| `no account has this email` | Signup is off (`MAX_USERS`) and the admin has not created the account. |
| `exchange code: ... invalid_client` | Wrong or expired client secret. |
| No **Iniciar sesión con Microsoft** button | The server was started without the Microsoft settings. |
