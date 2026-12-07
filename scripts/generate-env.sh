#!/usr/bin/env bash
# =============================================================================
#  lintasjbACS — membuat file .env dari .env.example
#  Penggunaan:
#    ./scripts/generate-env.sh
#    ACS_DOMAIN=acs.contoh.id ./scripts/generate-env.sh
# =============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v openssl >/dev/null 2>&1; then
  echo "ERROR: openssl tidak ditemukan. Install openssl terlebih dahulu." >&2
  exit 1
fi

if [ -f .env ]; then
  if [ "${FORCE:-false}" != "true" ]; then
    printf '.env sudah ada. Timpa? [y/N] '
    read -r answer
    case "$answer" in
      y|Y|yes|YES) ;;
      *) echo "Dibatalkan."; exit 0 ;;
    esac
  fi
  cp .env ".env.backup.$(date +%Y%m%d-%H%M%S)"
fi

if [ -z "${ACS_DOMAIN:-}" ]; then
  if [ -t 0 ]; then
    printf 'Domain atau IP VPS untuk lintasjbACS [acs.contoh.id]: '
    read -r ACS_DOMAIN
  fi
  ACS_DOMAIN="${ACS_DOMAIN:-acs.contoh.id}"
fi

if [ -z "${LETSENCRYPT_EMAIL:-}" ] && [ -t 0 ]; then
  printf "Email Let's Encrypt (boleh kosong untuk self-signed): "
  read -r LETSENCRYPT_EMAIL || true
fi
LETSENCRYPT_EMAIL="${LETSENCRYPT_EMAIL:-}"

TZ_VALUE="${TZ:-}"
if [ -z "$TZ_VALUE" ]; then
  if [ -f /etc/timezone ]; then
    TZ_VALUE="$(cat /etc/timezone)"
  elif command -v timedatectl >/dev/null 2>&1; then
    TZ_VALUE="$(timedatectl show -p Timezone --value 2>/dev/null || true)"
  fi
fi
TZ_VALUE="${TZ_VALUE:-UTC}"

CWMP_PORT="${ACS_CWMP_PORT:-7547}"
HTTP_PORT="${ACS_HTTP_PORT:-80}"
HTTPS_PORT="${ACS_HTTPS_PORT:-443}"

if [ "$HTTPS_PORT" = "443" ]; then
  PUBLIC_UI_URL="https://${ACS_DOMAIN}"
  PUBLIC_FS_URL="https://${ACS_DOMAIN}/fs/"
else
  PUBLIC_UI_URL="https://${ACS_DOMAIN}:${HTTPS_PORT}"
  PUBLIC_FS_URL="https://${ACS_DOMAIN}:${HTTPS_PORT}/fs/"
fi

if [ "$CWMP_PORT" = "7547" ] && [ "$HTTP_PORT" = "80" ]; then
  ACS_PUBLIC_URL="http://${ACS_DOMAIN}:${CWMP_PORT}/"
else
  ACS_PUBLIC_URL="http://${ACS_DOMAIN}:${CWMP_PORT}/"
fi

# Portal pelanggan: default subdomain "pelanggan.<domain>" (hanya untuk domain,
# bukan IP). Bisa ditimpa lewat PORTAL_DOMAIN.
if [ -n "${PORTAL_DOMAIN:-}" ]; then
  PORTAL_DOMAIN="$PORTAL_DOMAIN"
elif printf '%s' "$ACS_DOMAIN" | grep -Eq '^[0-9.]+$'; then
  PORTAL_DOMAIN=""
else
  PORTAL_DOMAIN="pelanggan.${ACS_DOMAIN}"
fi

MONGO_ROOT_PASSWORD="${MONGO_ROOT_PASSWORD:-$(openssl rand -hex 24)}"
MONGO_APP_PASSWORD="${MONGO_APP_PASSWORD:-$(openssl rand -hex 24)}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | cut -c1-20)}"
NBI_PASSWORD="${NBI_PASSWORD:-$(openssl rand -hex 16)}"
UI_JWT_SECRET="${UI_JWT_SECRET:-$(openssl rand -hex 48)}"

cp .env.example .env

# Timpa nilai port host bila diberikan lewat environment.
set_key() {
  local key="$1"
  local value="$2"
  [ -n "$value" ] || return 0
  sed -i "s|^${key}=.*|${key}=${value}|" .env
}
set_key ACS_HTTP_PORT "$HTTP_PORT"
set_key ACS_HTTPS_PORT "$HTTPS_PORT"
set_key ACS_CWMP_PORT "$CWMP_PORT"
set_key NBI_HOST_BIND "${NBI_HOST_BIND:-}"
set_key NBI_HOST_PORT "${NBI_HOST_PORT:-}"
set_key ACS_PUBLIC_IP "${ACS_PUBLIC_IP:-}"

replace() {
  local key="$1"
  local value="$2"
  # Gunakan | sebagai delimiter; escape karakter khusus sed pada value.
  local escaped
  escaped="$(printf '%s' "$value" | sed -e 's/[&|\\]/\\&/g')"
  sed -i "s|${key}|${escaped}|g" .env
}

replace "__TZ__" "$TZ_VALUE"
replace "__ACS_DOMAIN__" "$ACS_DOMAIN"
replace "__LETSENCRYPT_EMAIL__" "$LETSENCRYPT_EMAIL"
replace "__ACS_PUBLIC_URL__" "$ACS_PUBLIC_URL"
replace "__PUBLIC_UI_URL__" "$PUBLIC_UI_URL"
replace "__PUBLIC_FS_URL__" "$PUBLIC_FS_URL"
replace "__PORTAL_DOMAIN__" "$PORTAL_DOMAIN"
replace "__MONGO_ROOT_PASSWORD__" "$MONGO_ROOT_PASSWORD"
replace "__MONGO_APP_PASSWORD__" "$MONGO_APP_PASSWORD"
replace "__ADMIN_PASSWORD__" "$ADMIN_PASSWORD"
replace "__NBI_PASSWORD__" "$NBI_PASSWORD"
replace "__UI_JWT_SECRET__" "$UI_JWT_SECRET"
replace "__TRUSTED_PROXY_CIDR__" "172.16.0.0/12"

chmod 600 .env

cat <<EOF

[lintasjbACS] .env berhasil dibuat.

  Domain            : ${ACS_DOMAIN}
  UI (HTTPS)        : ${PUBLIC_UI_URL}
  CWMP (CPE)        : ${ACS_PUBLIC_URL}
  File server       : ${PUBLIC_FS_URL}
  Portal pelanggan  : $([ -n "$PORTAL_DOMAIN" ] && printf 'https://%s' "$PORTAL_DOMAIN" || printf 'https://%s/pelanggan/' "$ACS_DOMAIN")

  Admin UI          : ${ADMIN_USER:-admin}
  Password admin    : ${ADMIN_PASSWORD}

  NBI (Basic Auth)  : ${NBI_USER:-lintasjb} / ${NBI_PASSWORD}
  MongoDB root      : ${MONGO_ROOT_USER:-lintasjbroot} / ${MONGO_ROOT_PASSWORD}
  MongoDB app       : ${MONGO_APP_USER:-lintasjbacs} / ${MONGO_APP_PASSWORD}

Simpan kredensial ini di tempat aman. File .env bersifat rahasia.
Langkah berikutnya: ./scripts/deploy.sh
EOF
