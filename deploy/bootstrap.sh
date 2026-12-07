#!/usr/bin/env bash
# One-time setup of the server (Ubuntu 24.04 LTS, x86_64, e.g. a DigitalOcean droplet). Run it as root from a copy of
# the repository's deploy/ folder:
#
#   sudo DOMAIN=finanzas.example.com BUCKET=my-finanzas-bucket REGION=us-east-1 \
#        DEPLOY_PUBKEY="ssh-ed25519 AAAA... finanzas-deploy" ./bootstrap.sh
#
# It installs Caddy and Litestream, creates the service and deploy users and folders, turns off SSH password logins, and
# installs the service and configuration files. It is safe to run again. It does not start Finanzas: fill in the two
# files under /etc/finanzas, then run the Deploy workflow, which installs the program and starts the service.
set -euo pipefail

: "${DOMAIN:?set DOMAIN, the public host name (finanzas.example.com)}"
: "${BUCKET:?set BUCKET, the S3 bucket for backups}"
: "${REGION:?set REGION, the AWS region of the bucket}"
: "${DEPLOY_PUBKEY:?set DEPLOY_PUBKEY, the public SSH key the Deploy workflow signs in with}"
LITESTREAM_VERSION="${LITESTREAM_VERSION:-0.3.13}"

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this as root (sudo)." >&2
  exit 1
fi
here="$(cd "$(dirname "$0")" && pwd)"

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y apt-transport-https ca-certificates curl gpg sqlite3

# Caddy (official package repository).
if ! command -v caddy >/dev/null; then
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt -o /etc/apt/sources.list.d/caddy-stable.list
  apt-get update
  apt-get install -y caddy
fi

# Litestream.
if ! command -v litestream >/dev/null; then
  tmp="$(mktemp -d)"
  curl -fsSL "https://github.com/benbjohnson/litestream/releases/download/v${LITESTREAM_VERSION}/litestream-v${LITESTREAM_VERSION}-linux-amd64.deb" -o "$tmp/litestream.deb"
  apt-get install -y "$tmp/litestream.deb"
  rm -rf "$tmp"
fi

# Service user and folders.
id finanzas >/dev/null 2>&1 || useradd --system --home /var/lib/finanzas --shell /usr/sbin/nologin finanzas
install -d -o finanzas -g finanzas -m 0750 /var/lib/finanzas
install -d -o finanzas -g finanzas -m 0750 /var/lib/finanzas/backups
install -d -m 0755 /opt/finanzas /srv/finanzas
install -d -m 0750 -o root -g finanzas /etc/finanzas

# The user the Deploy workflow signs in as. Its key allows no forwarding or terminal, and sudo only runs deploy.sh.
id deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash deploy
install -d -o deploy -g deploy -m 0700 /home/deploy/.ssh
echo "restrict ${DEPLOY_PUBKEY}" >/home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 0600 /home/deploy/.ssh/authorized_keys
echo 'deploy ALL=(root) NOPASSWD: /opt/finanzas/deploy.sh' >/etc/sudoers.d/finanzas-deploy
chmod 0440 /etc/sudoers.d/finanzas-deploy
visudo -cf /etc/sudoers.d/finanzas-deploy

# SSH is open to the internet so GitHub can deploy: keys only.
printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\n' >/etc/ssh/sshd_config.d/00-finanzas.conf
sshd -t
systemctl reload ssh

# The S3 access key for Litestream, readable by root only. Created once, never overwritten.
if [ ! -f /etc/finanzas/litestream.env ]; then
  printf 'LITESTREAM_ACCESS_KEY_ID=\nLITESTREAM_SECRET_ACCESS_KEY=\n' >/etc/finanzas/litestream.env
  chmod 0600 /etc/finanzas/litestream.env
fi
install -d /etc/systemd/system/litestream.service.d
printf '[Service]\nEnvironmentFile=/etc/finanzas/litestream.env\n' >/etc/systemd/system/litestream.service.d/env.conf

# Configuration. The settings file is created once and never overwritten, because it holds your passwords.
if [ ! -f /etc/finanzas/finanzas.env ]; then
  sed "s#https://finanzas.example.com#https://${DOMAIN}#" "$here/finanzas.env.example" >/etc/finanzas/finanzas.env
  chown root:finanzas /etc/finanzas/finanzas.env
  chmod 0640 /etc/finanzas/finanzas.env
fi
sed "s#finanzas.example.com#${DOMAIN}#" "$here/Caddyfile" >/etc/caddy/Caddyfile
sed -e "s#BUCKET_NAME#${BUCKET}#" -e "s#AWS_REGION#${REGION}#" "$here/litestream.yml" >/etc/litestream.yml
install -m 0644 "$here/finanzas.service" /etc/systemd/system/finanzas.service
install -m 0755 "$here/deploy.sh" /opt/finanzas/deploy.sh

systemctl daemon-reload
systemctl enable finanzas litestream
systemctl enable --now caddy
systemctl reload caddy || systemctl restart caddy

cat <<MESSAGE

Server ready. Next:
  1. sudoedit /etc/finanzas/finanzas.env      (admin and owner passwords, 12+ characters)
  2. sudoedit /etc/finanzas/litestream.env    (the access key of the backup user)
  3. Run the Deploy workflow in GitHub Actions. It installs the program and starts Finanzas.
  4. Start the backups:  sudo systemctl restart litestream

GitHub secret SSH_KNOWN_HOSTS (this server's identity):
${DOMAIN} $(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)
MESSAGE
