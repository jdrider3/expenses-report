#!/usr/bin/env bash
# Installs a release built by the Deploy workflow. The workflow copies the tarball to the deploy user's home and then runs,
# over SSH, the only command that user may run with sudo:
#
#   sudo /opt/finanzas/deploy.sh <sha256 of the tarball>
#
# The tarball holds `finanzas` (the backend binary) and `dist/` (the built frontend). If the new version does not answer
# /healthz within 30 seconds, the previous binary and frontend are put back and the script exits with an error, so the
# workflow fails instead of leaving a broken site. Only bootstrap.sh installs this script: a release cannot replace it,
# because it runs as root.
set -euo pipefail

sha="${1:?usage: deploy.sh <sha256>}"
[[ "$sha" =~ ^[0-9a-f]{64}$ ]] || { echo "not a sha256: $sha" >&2; exit 1; }

upload=/home/deploy/release.tar.gz
bin=/opt/finanzas/finanzas
site=/srv/finanzas/dist
db=/var/lib/finanzas/finanzas.db
backups=/var/lib/finanzas/backups

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# Work on a root-owned copy, so the file cannot change between the checksum and the extraction.
[ -f "$upload" ] && [ ! -L "$upload" ] || { echo "no release at $upload" >&2; exit 1; }
cp "$upload" "$work/release.tar.gz"
echo "$sha  $work/release.tar.gz" | sha256sum -c -
mkdir "$work/release"
tar -xzf "$work/release.tar.gz" -C "$work/release" --no-same-owner
if [ -n "$(find "$work/release" ! -type f ! -type d)" ]; then
  echo "release holds links or special files" >&2
  exit 1
fi
for f in finanzas dist/index.html; do
  [ -f "$work/release/$f" ] || { echo "release is missing $f" >&2; exit 1; }
done

# A copy of the database before the change, as the service user so file ownership stays right. Keeps the last five.
if [ -f "$db" ]; then
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  runuser -u finanzas -- sqlite3 "$db" ".backup '$backups/pre-deploy-$stamp.db'"
  ls -1t "$backups"/pre-deploy-*.db 2>/dev/null | tail -n +6 | xargs -r rm -f
fi

# Swap in the new binary and frontend, keeping the previous ones for a rollback.
install -m 0755 "$work/release/finanzas" "$bin.new"
[ -f "$bin" ] && mv "$bin" "$bin.previous"
mv "$bin.new" "$bin"

rm -rf "$site.new" "$site.previous"
cp -r "$work/release/dist" "$site.new"
chmod -R a+rX "$site.new"
[ -d "$site" ] && mv "$site" "$site.previous"
mv "$site.new" "$site"

systemctl restart finanzas

healthy=0
for _ in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:8080/healthz 2>/dev/null | grep -q '"ok"'; then
    healthy=1
    break
  fi
  sleep 1
done

if [ "$healthy" -ne 1 ]; then
  echo "The new version did not become healthy. Last log lines:" >&2
  journalctl -u finanzas -n 25 --no-pager >&2 || true
  if [ -f "$bin.previous" ]; then
    echo "Rolling back." >&2
    mv "$bin.previous" "$bin"
    if [ -d "$site.previous" ]; then
      rm -rf "$site"
      mv "$site.previous" "$site"
    fi
    systemctl restart finanzas
  fi
  exit 1
fi

rm -f "$upload"
echo "Deployed $sha"
