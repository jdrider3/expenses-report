# Deploying to AWS (single server)

This is the plan for running Finanzas on **one small server**: the Go backend, SQLite, and the built frontend. It keeps
the app close to how it runs locally, and it fits a free or very cheap AWS setup. Nothing here is automated yet: it is a
checklist to follow by hand when you pick the host.

> **Check before you rely on it.** AWS changes its free-tier terms (credits versus the older 12-month model), and tools
> such as Caddy and Litestream change their configuration syntax over time. Verify the current terms and the commands
> against their own documentation. The settings of the Finanzas server itself are the part that is certain.

## The picture

```text
Browser ──https──> Caddy (HTTPS certificates, static frontend)
                     ├── /           files from frontend/dist (index.html for app routes)
                     └── /api/*      reverse proxy ──> Finanzas on 127.0.0.1:8080 ──> SQLite (WAL)
                                                                                    │
                                              Litestream ── continuous copy ──────> S3 bucket
```

- **One origin.** Caddy serves the frontend and forwards `/api` to the backend on the same host name, so the session
  cookie and the Google sign-in stay same-origin (no CORS).
- **One writer.** SQLite is a single-instance database: run exactly one copy of the backend. If you ever need more, that
  is the moment to move to Postgres; `store` is the only place with SQL, so the move stays contained.
- The backend listens on **loopback only** (`-addr 127.0.0.1:8080`). Only Caddy is reachable from the internet.

## Settings

The server reads real environment variables only; it never reads a file by itself. In production they come from a root-only
file loaded by systemd (below), or from Secrets Manager / SSM Parameter Store if you prefer.

| Variable | Needed | Meaning |
| --- | --- | --- |
| `BASE_URL` | yes | The public address, for example `https://finanzas.example.com` (no path). It switches on `Secure` and `__Host-` cookies and HSTS, and makes the API accept **only** this host and origin. A site that is not on localhost must be `https`, or the server refuses to start. |
| `TRUSTED_PROXIES` | with a proxy | Addresses or CIDR ranges of the reverse proxies whose `X-Forwarded-For` is believed, for example `127.0.0.1` when Caddy runs on the same machine. Empty means the header is ignored. Without it every visitor looks like the proxy, so 20 failed logins from anyone would lock everyone out. A range that covers every address (`0.0.0.0/0`) is refused. |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | first start only | The administrator account, created when the database has no accounts. The password needs 12 or more characters and must be changed at first login. |
| `OWNER_USERNAME`, `OWNER_PASSWORD`, `OWNER_EMAIL` | first start only | The first regular account (email optional). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | optional | Turn on Google sign-in; see [google-setup.md](google-setup.md). They go together with `BASE_URL`. |
| `GOOGLE_ALLOWED_EMAILS` | optional | Emails that get a Google-only account at startup. |

Flags: `-addr` (default `127.0.0.1:8080`) and `-db` (default `data/finanzas.db`).

What the server does on its own: it validates all settings **before** it opens the database and stops with a clear message
if one is wrong; it has request and header timeouts so slow clients cannot hold it open; on `SIGTERM` it stops accepting
connections and lets requests in flight finish (up to 15 seconds); and `GET /healthz` answers `{"status":"ok"}` (or `503`
when the database does not answer) for monitors, with nothing else in the answer.

## 1. The server

1. Launch a small Linux instance (EC2 or Lightsail). Security group: inbound **80 and 443** from anywhere, **22** only
   from your own address. The backend port (8080) is never opened.
2. Create the user and folders:

   ```bash
   sudo useradd --system --home /var/lib/finanzas --shell /usr/sbin/nologin finanzas
   sudo install -d -o finanzas -g finanzas -m 0750 /var/lib/finanzas
   sudo install -d -m 0755 /opt/finanzas /srv/finanzas
   sudo install -d -m 0750 -o root -g finanzas /etc/finanzas
   ```

3. Build on your machine and copy the results (the backend is a single static binary):

   ```bash
   cd backend  && GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -o finanzas ./cmd/server
   cd ../frontend && npm ci && npm run build        # produces frontend/dist
   # copy backend/finanzas -> /opt/finanzas/finanzas and frontend/dist -> /srv/finanzas/dist
   ```

4. The settings file, readable only by root and the service group (`/etc/finanzas/finanzas.env`, mode `0640`):

   ```
   BASE_URL=https://finanzas.example.com
   TRUSTED_PROXIES=127.0.0.1
   ADMIN_USERNAME=admin
   ADMIN_PASSWORD=<12+ characters>
   OWNER_USERNAME=<your username>
   OWNER_PASSWORD=<12+ characters>
   OWNER_EMAIL=<your email>
   ```

5. The service (`/etc/systemd/system/finanzas.service`):

   ```ini
   [Unit]
   Description=Finanzas
   After=network.target

   [Service]
   User=finanzas
   Group=finanzas
   EnvironmentFile=/etc/finanzas/finanzas.env
   WorkingDirectory=/var/lib/finanzas
   ExecStart=/opt/finanzas/finanzas -addr 127.0.0.1:8080 -db /var/lib/finanzas/finanzas.db
   Restart=on-failure
   TimeoutStopSec=20
   NoNewPrivileges=true
   ProtectSystem=strict
   ReadWritePaths=/var/lib/finanzas
   PrivateTmp=true
   ProtectHome=true

   [Install]
   WantedBy=multi-user.target
   ```

   `TimeoutStopSec` is longer than the server's own 15-second shutdown wait, so systemd lets it finish cleanly.

6. First start: `sudo systemctl enable --now finanzas`, then `journalctl -u finanzas -f`. The log shows the address it
   listens on, whether Google sign-in is on, and any accounts it created. It never prints passwords or secrets.
7. **Once both accounts exist and you have signed in and changed their passwords, delete `ADMIN_PASSWORD` and
   `OWNER_PASSWORD` from the settings file** and restart. They are ignored after the first start, so there is no reason to
   keep them on disk.

Your existing local data: put `finanzas.db` (and `seed.json` if you use one) in `/var/lib/finanzas/` **before** the first
start, owned by `finanzas`. The server upgrades a database from before accounts existed in place and gives all of it to the
owner account. Take a copy first.

## 2. HTTPS and the frontend (Caddy)

Caddy gets and renews the certificate by itself once the DNS name points at the server. A starting point
(`/etc/caddy/Caddyfile`):

```caddyfile
finanzas.example.com {
    encode gzip

    # The API sends its own security headers. /healthz is deliberately not exposed: monitor 127.0.0.1:8080 locally.
    handle /api/* {
        reverse_proxy 127.0.0.1:8080
    }

    # Everything else is the static frontend, with the headers the browser needs for the page itself.
    handle {
        root * /srv/finanzas/dist
        header {
            Strict-Transport-Security "max-age=31536000; includeSubDomains"
            X-Content-Type-Options nosniff
            Referrer-Policy no-referrer
            Permissions-Policy "camera=(), microphone=(), geolocation=()"
            Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
        }
        try_files {path} /index.html
        file_server
    }
}
```

Notes on the policy:

- `style-src-attr 'unsafe-inline'` exists because one progress bar sets its width through an inline `style` attribute.
  Everything else (scripts, stylesheets, fonts) is a file served from the same site.
- This policy has **not been tried in a browser yet**. After the first deploy, open the site with the developer console
  open and fix any "Refused to ..." message before relying on it.
- The backend sets `Cache-Control: no-store` on everything it answers, so temporary passwords and financial data are
  never cached. Do not add caching to `/api` in the proxy.

## 3. Backups (Litestream to S3)

SQLite is in write-ahead-log mode (the server sets it), which is what Litestream needs. Copying the `.db` file while the
server runs is **not** a valid backup; use Litestream, or `sqlite3 finanzas.db ".backup copy.db"`.

1. Create a private S3 bucket (block all public access) and an **IAM role for the instance** that can only list the bucket
   and read, write and delete objects under the prefix Litestream uses. Prefer the instance role over access keys.
2. Install Litestream and describe the database (`/etc/litestream.yml`):

   ```yaml
   dbs:
     - path: /var/lib/finanzas/finanzas.db
       replicas:
         - type: s3
           bucket: <your-bucket>
           path: finanzas
           region: <your-region>
   ```

3. Run it as a service next to Finanzas, and check that it is replicating (`litestream snapshots ...`).
4. **Practise the restore** on another machine or folder before you need it (`litestream restore -o /tmp/restored.db ...`),
   then start the server against the restored file and sign in. A backup you have never restored is a hope, not a backup.

## 4. Google sign-in in production

Follow [google-setup.md](google-setup.md), with these changes: register
`https://finanzas.example.com/api/auth/google/callback` as an authorized redirect URI, set `BASE_URL` to the same address,
and either keep the consent screen in Testing with every user added as a test user, or publish it.

## 5. Updating

1. Build the new binary and frontend, copy them next to the old ones (keep the previous binary as `finanzas.previous`).
2. `sudo systemctl restart finanzas`. The server finishes the requests in flight first.
3. Check `journalctl -u finanzas` and the site. To roll back, put the previous binary back and restart. Database changes so
   far only add tables or columns, but take a Litestream snapshot or a `.backup` before an upgrade anyway.

## Go-live checklist

- [ ] `BASE_URL` is `https://...` and the DNS name points at the server; the certificate is issued.
- [ ] `TRUSTED_PROXIES` lists the proxy and nothing broader; a failed login from your phone shows **your** address, not
      `127.0.0.1`, in the admin's Actividad log.
- [ ] Port 8080 is closed, 22 is limited to your address, and the settings file is not world-readable.
- [ ] `ADMIN_PASSWORD` and `OWNER_PASSWORD` are removed from the settings file after the first sign-in, and both accounts
      changed their password.
- [ ] Litestream is replicating and a restore was tested.
- [ ] The Content-Security-Policy shows no violations in the browser console.
- [ ] GitHub Actions is green, including the vulnerability scans (they also run every Monday), and Dependabot pull
      requests are being reviewed.
- [ ] You know where the logs are (`journalctl -u finanzas`) and the admin can read the Actividad log.

## Not covered

- Running more than one copy of the backend (SQLite has one writer).
- Email: there is no password-reset email; the admin resets passwords from the Usuarios page.
- Two-factor authentication, and a web application firewall or CDN in front of the site.
