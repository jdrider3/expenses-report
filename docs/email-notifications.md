# Email notifications

Status: **on hold.** Nothing is sent and no mail code exists yet. Activation waits until the app has its own domain.
In-app notifications come first and are built (see Notifications in `CLAUDE.md`); email would reuse the same kinds
and the rows of the `notifications` table as its source.

## Decisions

1. **Use a sending provider, not our own mail server.** A self-hosted server (Postfix and similar) needs reverse DNS,
   IP reputation, SPF, DKIM, DMARC and an unblocked port 25, and it usually lands in spam. The backend calls a
   transactional provider (Resend, Postmark, Amazon SES, Brevo and similar; the pick is still open).
2. **Call the provider over HTTPS, not SMTP.** DigitalOcean blocks outbound SMTP ports (25, 465, 587) on most
   accounts, and production runs on a DigitalOcean droplet (`docs/deployment.md`).
3. **An own domain is required before activating.** The host name is a free DuckDNS subdomain today, where SPF, DKIM
   and DMARC cannot be set up properly. Buy the domain, use it for the app and send from a subdomain such as
   `notificaciones@<domain>`. `docs/deployment.md` already says to buy one before charging people.
4. **A small `mail` package behind an interface**, isolated like `signin`, so the provider can be swapped and tests
   use a fake sender. Until the domain exists, develop against the fake and the provider's sandbox.

## Scenarios (first release, in order of value)

- Payment reminders: a fixed expense that is coming due or still Pendiente, and a debt cuota that is coming due.
- A month is ready to close, or was closed.
- A board was shared with you. Careful: sharing is keyed by what the owner typed and must not reveal who has an
  account, so an email here needs its own design.
- Admin events: new signup, temporary password unused.

## Still open

Provider and its free tier, how the key and sender are configured (environment variables, validated before the
database is opened), where recipient addresses come from (only some accounts have one), scheduling of reminders, and
an opt-out per kind.
