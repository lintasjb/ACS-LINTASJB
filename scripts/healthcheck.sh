#!/usr/bin/env bash
# =============================================================================
#  lintasjbACS — pemeriksaan kesehatan stack
# =============================================================================
set -uo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

echo "== Container =="
docker compose ps

echo
echo "== Endpoint =="

check() {
  local name="$1"
  local url="$2"
  local code
  code="$(curl -k -s -o /dev/null -w '%{http_code}' --max-time 8 "$url" || echo "000")"
  printf '%-22s %-45s HTTP %s\n' "$name" "$url" "$code"
}

check "UI status"        "https://127.0.0.1:${ACS_HTTPS_PORT:-443}/status"
check "Branding CSS"     "https://127.0.0.1:${ACS_HTTPS_PORT:-443}/branding/branding.css"
check "Branding logo"    "https://127.0.0.1:${ACS_HTTPS_PORT:-443}/branding/logo.svg"
check "Healthz HTTPS"    "https://127.0.0.1:${ACS_HTTPS_PORT:-443}/healthz"
check "Healthz HTTP"     "http://127.0.0.1:${ACS_HTTP_PORT:-80}/healthz"
check "NBI (internal)"   "http://127.0.0.1:${NBI_HOST_PORT:-7557}/devices/"
check "CWMP (healthz)"   "http://127.0.0.1:${ACS_CWMP_PORT:-7547}/healthz"

echo
echo "== Disk =="
df -h . | tail -n 1

echo
echo "== Log error terakhir (jika ada) =="
docker compose logs --tail=20 genieacs-cwmp 2>/dev/null | grep -iE 'error|fault|exception' || true
