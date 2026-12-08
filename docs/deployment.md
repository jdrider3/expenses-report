# Deploying (single server)

This is the plan for running Finanzas on **one small server**: the Go backend, SQLite, and the built frontend. It keeps
the app close to how it runs locally, and it runs on one **DigitalOcean droplet** for a low, flat price, with the database backups in **AWS S3**. The `deploy/`
folder and the Deploy workflow automate the server setup and the releases; they have not been run against a real server
yet.

> **Check before you rely on it.** Providers change their prices and offers, and tools
> such as Caddy and Litestream change their configuration syntax over time. Verify the current terms and the commands
> against their own documentation. The settings of the Finanzas server itself are the part that is certain.

## Plan and cost

The decision: **keep SQLite** (a file on the server's disk, WAL mode, continuously copied to S3 by Litestream) and launch
with friends and family, then add a membership fee. The database is not in memory: it is a file, so it survives restarts,
and the real risk is losing the disk, which Litestream covers. Figures are rough and from memory; confirm them on the
providers' pricing pages.

### Phase 1: friends and family (up to about 50-100 users)

| Item | Cost per month |
| --- | --- |
| DigitalOcean Basic droplet, 1 GB, with public IPv4 (disk and transfer included) | about $6 |
| Optional: weekly droplet backups (20% of the droplet) | about $1.20 |
| S3 for Litestream backups | under $1 |
| Host name: a free DuckDNS subdomain now, your own domain later (about $12 a year) | $0-1 |
| Uptime monitoring (free tier, for example UptimeRobot) | $0 |
| **Total** | **about $6-10** |

AWS Lightsail and EC2 were the first choice, but the account's server quota was zero, so the server is on DigitalOcean
(region NYC3, the closest one with this plan to Colombia). The server has no AWS role, so Litestream uses an access key
kept on the server, and deploys go over SSH. DigitalOcean bills a droplet even while it is powered off; destroy it to
stop the charge. If the AWS quota is granted later, the same `deploy/` files should work on an EC2 server.

No code changes are needed to launch. Docker is not needed either: the backend is one static binary, and running it under
systemd with Caddy in front uses less memory than containers on a 1 GB machine.

### Phase 2: membership fee (about 100-1,000 users)

- Resize to the 2 GB plan (about $12), and take droplet backups or snapshots.
- Buy your own domain before charging people.
- A payment processor takes a percentage plus a fixed fee per charge. Check which ones support Colombia and your
  currency (for example Stripe, Wompi, ePayco, Mercado Pago).
- **Code still to build:** a subscription state per user (active, expired, grace period), enforcement in `api`, payment
  webhooks, and tests on both sides (see the testing policy in `CLAUDE.md`).
- **Legal:** terms of service, a privacy policy, and the personal-data obligations that come with holding other people's
  financial data and charging for it (Colombia's data protection law may apply; get local advice).
- Estimated infrastructure total: about **$14-20 a month**, so a handful of paying members covers it.

### How far SQLite goes, and when to move to Postgres

A user makes a few dozen small writes a day. SQLite in WAL mode allows many concurrent readers and one writer, and a small
write takes about a millisecond. These are estimates, not measurements of this app:

- Up to about 1,000 registered users: comfortable.
- About 1,000-10,000: probably fine if only a few are active at once; watch memory and login bursts first.
- The first limit is usually not SQLite but login hashing: each argon2 check allocates 64 MiB and the concurrency gate
  answers 503 when it is full, so a burst of sign-ins on a 1-2 GB machine is the first thing to hit. Resizing the
  instance fixes that.

Consider **RDS or another managed Postgres** (about $13-20 a month more, plus a real porting job in `store`, `db/migrate.go`
and the tests) when any of these is true:

- You need a second app instance (zero-downtime deploys, high availability, load). The login limiter is also in memory,
  so it assumes one instance.
- A restore from S3 onto a new server takes longer than you can tolerate, and you want Multi-AZ failover.
- You see `database is locked` errors or sustained write contention.
- A contract or compliance requirement asks for managed point-in-time recovery or an SLA.

Watch these signals: p95 latency, any `database is locked` in the logs, 503s from the login gate, and how long a restore
drill takes.

## Quick path: DigitalOcean + GitHub Actions

This is the shortest route to a running site. The `deploy/` folder and `.github/workflows/deploy.yml` automate it; the
sections after this one explain each piece.

```text
GitHub Actions (Deploy, manual, from main, with an approval click)
  build backend linux/amd64 + frontend ──> scp to the server as the "deploy" user
  ssh: sudo /opt/finanzas/deploy.sh <sha256>
        check sha256, database copy, swap binary + frontend, restart, /healthz, roll back on failure
  then a check of https://<your-site>/api/auth/config
```

**One-time setup**

1. **Droplet** (DigitalOcean control panel): **Ubuntu 24.04 (LTS) x64**, Basic plan, Regular CPU, 1 GB, region NYC3,
   signing in with an **SSH key** (not a password), hostname `finanzas`. Turning on the free metrics agent gives memory
   and disk alerts.
2. **Firewall** (Networking > Firewalls): allow inbound **SSH 22**, **HTTP 80** and **HTTPS 443**, and apply it to the
   droplet. Port 22 stays open to everyone because GitHub's addresses change; the server accepts keys only.
3. **Host name:** point it at the droplet's public IPv4 (for DuckDNS, set "current ip"). A reserved IP is only needed
   if you want the address to survive replacing the droplet.
4. **S3 bucket**, private with all public access blocked, versioning and default encryption on. Add a lifecycle rule that
   expires noncurrent versions after 30 days.
5. **Backup user** (IAM > Users, no console access) with only this inline policy, using your bucket name. Create an
   access key for it; it goes on the server and nowhere else.

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       { "Effect": "Allow", "Action": ["s3:ListBucket", "s3:GetBucketLocation"], "Resource": "arn:aws:s3:::BUCKET" },
       { "Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"], "Resource": "arn:aws:s3:::BUCKET/finanzas/*" }
     ]
   }
   ```

6. **Deploy key**, made on your computer only for this (press Enter twice for no passphrase):

   ```powershell
   ssh-keygen -t ed25519 -C finanzas-deploy -f "$HOME\.ssh\finanzas_deploy"
   ```

7. **Prepare the server.** Sign in from your computer with your own key (`ssh -i <key> root@<droplet IP>`), then:

   ```bash
   git clone https://github.com/jdrider3/expenses-report.git
   cd expenses-report/deploy
   sudo DOMAIN=your-host BUCKET=your-bucket REGION=your-region DEPLOY_PUBKEY="<contents of finanzas_deploy.pub>" bash bootstrap.sh
   sudoedit /etc/finanzas/finanzas.env       # BASE_URL, admin and owner accounts (12+ character passwords)
   sudoedit /etc/finanzas/litestream.env     # the backup user's access key
   ```

8. **GitHub settings** (Settings > Environments > production; `main` is the only allowed branch and you are the required
   reviewer). Variables: `SSH_HOST` (your host name) and `SITE_URL` (`https://your-host`, no trailing slash). Secrets:
   `SSH_PRIVATE_KEY` (contents of `finanzas_deploy`) and `SSH_KNOWN_HOSTS` (the line `bootstrap.sh` printed at the end).
9. **Deploy:** Actions > Deploy > Run workflow (branch `main`), approve it, and watch the log. The first deploy installs
   the program and starts the service. Then, on the server, run `sudo systemctl restart litestream` and check
   `sudo bash -c 'set -a; . /etc/finanzas/litestream.env; litestream snapshots /var/lib/finanzas/finanzas.db'`.
10. **After the first sign-in:** remove `ADMIN_PASSWORD` and `OWNER_PASSWORD` from `/etc/finanzas/finanzas.env`, restart,
    open the site with the browser console open to check the Content-Security-Policy, and do the restore drill (see
    Backups below).

Later deploys are just the workflow run of step 9. If a deploy fails its health check, the server rolls back to the
previous version and the workflow turns red with the server's log in its output. Changes to anything in `deploy/` reach
the server only by pulling the repository there and running `bootstrap.sh` again.

## The picture

```text
Browser ──https──> Caddy (HTTPS certificates, static frontend)
                     ├── /           files from frontend/dist (index.html for app routes)
                     └── /api/*      reverse proxy ──> Finanzas on 127.0.0.1:8080 ──> SQLite (WAL)
                                                                                    │
                                              Litestream ── continuous copy ──────> S3 bucket
```

- **One origin.** Caddy serves the frontend and forwards `/api` to the backend on the same host name, so the session
  cookie and the Google or Microsoft sign-in stay same-origin (no CORS).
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
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | optional | Turn on sign-in with personal Microsoft accounts; see [microsoft-setup.md](microsoft-setup.md). They go together with `BASE_URL`. |
| `MAX_USERS` | optional | Opens self-service signup: anyone with a Google account, or a Microsoft address, gets an account on their first sign-in, until there are this many regular accounts, active or not. Needs Google or Microsoft (the server will not start without one). Unset or `0` keeps signup off. Accounts the admin creates count toward the number but are not stopped by it. One address can create 5 accounts a day. |

Flags: `-addr` (default `127.0.0.1:8080`) and `-db` (default `data/finanzas.db`).

What the server does on its own: it validates all settings **before** it opens the database and stops with a clear message
if one is wrong; it has request and header timeouts so slow clients cannot hold it open; on `SIGTERM` it stops accepting
connections and lets requests in flight finish (up to 15 seconds); and `GET /healthz` answers `{"status":"ok"}` (or `503`
when the database does not answer) for monitors, with nothing else in the answer.

## 1. The server

`deploy/bootstrap.sh` does the installing and file setup of this section and sections 2 and 3 (Ubuntu 24.04, x86_64),
and the Deploy workflow does the build and copy, so the steps below are what those files do, kept for reference and for a
manual setup.

1. Create the droplet. Firewall: inbound **80**, **443** and **22** (SSH keys only). The backend port (8080)
   is never opened.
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
   listens on, and whether Google and Microsoft sign-in are on. It never prints passwords or secrets.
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

1. Create a private S3 bucket (block all public access) and an **IAM user** that can only list the bucket and read,
   write and delete objects under the prefix Litestream uses. The server has no AWS role, so its access key lives in
   `/etc/finanzas/litestream.env` (root only). Rotate it if you suspect the server was exposed.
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

## 4. Google and Microsoft sign-in in production

Once either is configured, regular users sign in only that way (only the admin keeps a password), so give every existing
regular account its email on the Usuarios page. Follow [google-setup.md](google-setup.md) and
[microsoft-setup.md](microsoft-setup.md), registering `https://finanzas.example.com/api/auth/google/callback` and
`.../api/auth/microsoft/callback`, with `BASE_URL` set to the same address. Google's consent screen can stay in Testing:
it does not restrict who signs in, the app does. Microsoft client secrets expire, so note the date.

## 5. Updating

1. Build the new binary and frontend, copy them next to the old ones (keep the previous binary as `finanzas.previous`).
2. `sudo systemctl restart finanzas`. The server finishes the requests in flight first.
3. Check `journalctl -u finanzas` and the site. To roll back, put the previous binary back and restart. Database changes so
   far only add tables or columns, but take a Litestream snapshot or a `.backup` before an upgrade anyway.

## Go-live checklist

- [ ] `BASE_URL` is `https://...` and the DNS name points at the server; the certificate is issued.
- [ ] `TRUSTED_PROXIES` lists the proxy and nothing broader; a failed login from your phone shows **your** address, not
      `127.0.0.1`, in the admin's Actividad log.
- [ ] Port 8080 is closed, SSH refuses password logins, and the files in `/etc/finanzas` are not world-readable.
- [ ] `ADMIN_PASSWORD` and `OWNER_PASSWORD` are removed from the settings file after the first sign-in, and both accounts
      changed their password.
- [ ] Litestream is replicating and a restore was tested.
- [ ] The Content-Security-Policy shows no violations in the browser console.
- [ ] GitHub Actions is green, including the vulnerability scans (they also run every Monday), and Dependabot pull
      requests are being reviewed.
- [ ] You know where the logs are (`journalctl -u finanzas`) and the admin can read the Actividad log.
- [ ] Two-factor authentication is on for the AWS and GitHub accounts, and an AWS billing alert is set.
- [ ] The S3 backup bucket is private, encrypted and versioned.
- [ ] Monitoring exists: an uptime check, a disk-space alert and a backup-freshness alert (`/healthz` is not exposed
      through Caddy, so check it locally on the server or monitor the site's home page).
- [ ] The restore drill was timed, so you know the real recovery time.

## Not covered

- Running more than one copy of the backend (SQLite has one writer).
- Email: there is no password-reset email; the admin resets passwords from the Usuarios page.
- Two-factor authentication in the app, and a web application firewall or CDN in front of the site.
- Membership billing: payments, subscription state and the legal documents are Phase 2 work and not built yet.
