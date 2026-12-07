#!/usr/bin/env bash
# =============================================================================
#  lintasjbACS — menerbitkan sertifikat Let's Encrypt dan memasangnya ke Nginx
#  Prasyarat:
#    - DNS A/AAAA domain sudah mengarah ke VPS.
#    - Port 80 terbuka (webroot ACME).
#    - LETSENCRYPT_EMAIL terisi di .env.
# =============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -f .env ]; then
  echo "ERROR: .env tidak ditemukan. Jalankan ./scripts/generate-env.sh dulu." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
. ./.env
set +a

DOMAIN="${ACS_DOMAIN:?ACS_DOMAIN belum diisi di .env}"
EMAIL="${LETSENCRYPT_EMAIL:-}"
PORTAL_DOMAIN="${PORTAL_DOMAIN:-}"
DOMAINS=(-d "$DOMAIN")
if [ -n "$PORTAL_DOMAIN" ] && [ "$PORTAL_DOMAIN" != "$DOMAIN" ]; then
  DOMAINS+=(-d "$PORTAL_DOMAIN")
fi

if [ -z "$EMAIL" ]; then
  echo "ERROR: LETSENCRYPT_EMAIL kosong di .env." >&2
  exit 1
fi

if printf '%s' "$DOMAIN" | grep -Eq '^[0-9.]+$'; then
  echo "ERROR: Let's Encrypt tidak bisa diterbitkan untuk IP address (${DOMAIN})." >&2
  echo "Gunakan domain dan arahkan DNS ke IP VPS." >&2
  exit 1
fi

# Pastikan stack hidup dan port 80 dapat diakses.
docker compose up -d nginx

mkdir -p data/certbot/www data/certbot/conf data/certs

echo "[lintasjbACS] Meminta sertifikat untuk ${DOMAIN}${PORTAL_DOMAIN:+ dan ${PORTAL_DOMAIN}}..."
docker run --rm \
  -v "$ROOT_DIR/data/certbot/conf:/etc/letsencrypt" \
  -v "$ROOT_DIR/data/certbot/www:/var/www/certbot" \
  certbot/certbot certonly \
  --webroot -w /var/www/certbot \
  "${DOMAINS[@]}" \
  --expand \
  --email "$EMAIL" \
  --agree-tos --no-eff-email \
  --non-interactive

echo "[lintasjbACS] Menyalin sertifikat ke data/certs..."
cp -L "data/certbot/conf/live/${DOMAIN}/fullchain.pem" data/certs/fullchain.pem
cp -L "data/certbot/conf/live/${DOMAIN}/privkey.pem" data/certs/privkey.pem
chmod 600 data/certs/privkey.pem

echo "[lintasjbACS] Reload Nginx..."
docker compose exec nginx nginx -s reload

# Sertifikat juga dipakai reverse-proxy nginx host (acs + portal).
if [ -f /etc/nginx/sites-enabled/lintasjbacs-ui ]; then
  nginx -t && systemctl reload nginx || true
fi

cat <<EOF

Sertifikat terpasang. Buka https://${DOMAIN}

Perpanjangan otomatis: tambahkan cron berikut (mis. /etc/cron.d/lintasjbacs-ssl):
  0 3 * * * root ${ROOT_DIR}/scripts/ssl-renew.sh >> /var/log/lintasjbacs-ssl.log 2>&1
EOF
