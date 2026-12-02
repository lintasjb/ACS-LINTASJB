#!/usr/bin/env bash
# =============================================================================
#  lintasjbACS — bootstrap VPS (Ubuntu/Debian)
#  Menginstal Docker + Compose, menyiapkan firewall, lalu men-deploy stack.
#
#  Penggunaan (sebagai root):
#    ACS_DOMAIN=acs.example.com \
#    LETSENCRYPT_EMAIL=admin@example.com \
#    SETUP_FIREWALL=true \
#    bash scripts/vps-bootstrap.sh
# =============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

log() { printf '\n[lintasjbACS VPS] %s\n' "$*"; }
fail() { echo "ERROR: $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || fail "Jalankan sebagai root: sudo bash scripts/vps-bootstrap.sh"
[ -f docker-compose.yml ] || fail "docker-compose.yml tidak ditemukan di ${ROOT_DIR}"

# -----------------------------------------------------------------------------
# 1. Docker
# -----------------------------------------------------------------------------
if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  log "Docker sudah terpasang: $(docker version --format '{{.Server.Version}}')"
else
  if [ ! -f /etc/os-release ]; then
    fail "/etc/os-release tidak ditemukan. OS belum didukung."
  fi
  # shellcheck disable=SC1091
  . /etc/os-release
  case "${ID:-}" in
    ubuntu|debian) ;;
    *) fail "OS '${ID:-unknown}' belum didukung otomatis. Install Docker manual." ;;
  esac

  export DEBIAN_FRONTEND=noninteractive
  log "Install paket dasar (${ID} ${VERSION_ID:-})..."
  apt-get update -y
  apt-get install -y --no-install-recommends \
    ca-certificates curl gnupg openssl git ufw

  install -m 0755 -d /etc/apt/keyrings
  if [ ! -s /etc/apt/keyrings/docker.gpg ]; then
    log "Menambahkan kunci GPG Docker..."
    curl -fsSL "https://download.docker.com/linux/${ID}/gpg" \
      | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
    chmod a+r /etc/apt/keyrings/docker.gpg
  fi

  CODENAME="${VERSION_CODENAME:-${UBUNTU_CODENAME:-}}"
  [ -n "$CODENAME" ] || fail "VERSION_CODENAME tidak terdeteksi."
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/${ID} ${CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list

  log "Install Docker Engine + Compose plugin..."
  apt-get update -y
  apt-get install -y --no-install-recommends \
    docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

  systemctl enable --now docker
fi

log "Docker: $(docker version --format '{{.Server.Version}}')"
log "Compose: $(docker compose version --short)"

# -----------------------------------------------------------------------------
# 2. Firewall (opsional, default tidak diubah)
# -----------------------------------------------------------------------------
CWMP_PORT="${ACS_CWMP_PORT:-7547}"
if [ "${SETUP_FIREWALL:-false}" = "true" ]; then
  # Deteksi port SSH agar tidak terkunci.
  SSH_PORT="$(awk '/^[[:space:]]*Port[[:space:]]/ {print $2; exit}' /etc/ssh/sshd_config 2>/dev/null || true)"
  SSH_PORT="${SSH_PORT:-22}"
  log "Mengatur UFW (SSH=${SSH_PORT}, HTTP=80, HTTPS=443, CWMP=${CWMP_PORT})..."
  ufw default deny incoming
  ufw default allow outgoing
  ufw allow "${SSH_PORT}/tcp" comment 'SSH'
  ufw allow 80/tcp comment 'HTTP + ACME'
  ufw allow 443/tcp comment 'HTTPS UI/FS/NBI'
  ufw allow "${CWMP_PORT}/tcp" comment 'TR-069 CWMP'
  ufw --force enable
  ufw status
else
  log "Firewall tidak diubah. Pastikan port ${SSH_PORT:-22}/80/443/${CWMP_PORT} dibuka di VPS."
fi

# -----------------------------------------------------------------------------
# 3. Konfigurasi lingkungan
# -----------------------------------------------------------------------------
if [ ! -f .env ]; then
  if [ -z "${ACS_DOMAIN:-}" ]; then
    fail "ACS_DOMAIN wajib di-set saat .env belum ada. Contoh: ACS_DOMAIN=acs.example.com"
  fi
  log "Membuat .env dengan password acak..."
  ACS_DOMAIN="$ACS_DOMAIN" \
  LETSENCRYPT_EMAIL="${LETSENCRYPT_EMAIL:-}" \
    bash ./scripts/generate-env.sh
else
  log "File .env sudah ada, dipakai apa adanya."
fi

chmod +x scripts/*.sh tools/*.sh

# -----------------------------------------------------------------------------
# 4. Deploy + verifikasi
# -----------------------------------------------------------------------------
log "Menjalankan deploy..."
bash ./scripts/deploy.sh

log "Pemeriksaan kesehatan..."
bash ./scripts/healthcheck.sh || true

log "SELESAI."
echo
echo "  UI     : $(grep -E '^PUBLIC_UI_URL=' .env | cut -d= -f2-)"
echo "  CWMP   : $(grep -E '^ACS_PUBLIC_URL=' .env | cut -d= -f2-)"
echo "  Login  : $(grep -E '^ADMIN_USER=' .env | cut -d= -f2-) (password ada di .env)"
echo
echo "Langkah berikutnya:"
echo "  1. Arahkan DNS A/AAAA ${ACS_DOMAIN:-$(grep -E '^ACS_DOMAIN=' .env | cut -d= -f2-)} ke IP VPS ini."
echo "  2. Terbitkan TLS tepercaya: ./scripts/ssl.sh"
echo "  3. Atur ACS URL pada CPE: $(grep -E '^ACS_PUBLIC_URL=' .env | cut -d= -f2-)"
