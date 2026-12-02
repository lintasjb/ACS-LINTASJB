#!/usr/bin/env bash
# =============================================================================
#  lintasjbACS — perpanjang sertifikat Let's Encrypt
#  Cocok dijalankan dari cron dua kali sehari.
# =============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

set -a
# shellcheck disable=SC1091
. ./.env
set +a

DOMAIN="${ACS_DOMAIN:?ACS_DOMAIN belum diisi}"
EMAIL="${LETSENCRYPT_EMAIL:-}"

if [ -z "$EMAIL" ] || printf '%s' "$DOMAIN" | grep -Eq '^[0-9.]+$'; then
  echo "[lintasjbACS] Lewati perpanjangan: domain/email tidak valid untuk Let's Encrypt."
  exit 0
fi

docker run --rm \
  -v "$ROOT_DIR/data/certbot/conf:/etc/letsencrypt" \
  -v "$ROOT_DIR/data/certbot/www:/var/www/certbot" \
  certbot/certbot renew --quiet --webroot -w /var/www/certbot

cp -L "data/certbot/conf/live/${DOMAIN}/fullchain.pem" data/certs/fullchain.pem
cp -L "data/certbot/conf/live/${DOMAIN}/privkey.pem" data/certs/privkey.pem
chmod 600 data/certs/privkey.pem

docker compose exec nginx nginx -s reload

# Jika sertifikat juga dipakai reverse-proxy di nginx host VPS, reload juga.
if [ -f /etc/nginx/sites-enabled/lintasjbacs-ui ]; then
  systemctl reload nginx || true
fi

echo "[lintasjbACS] Sertifikat diperiksa/diperpanjang dan Nginx di-reload."
