#!/usr/bin/env bash
# =============================================================================
#  lintasjbACS — deploy stack ke VPS
# =============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v docker >/dev/null 2>&1; then
  echo "ERROR: Docker tidak ditemukan." >&2
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "ERROR: Docker Compose v2 tidak ditemukan." >&2
  exit 1
fi

if [ ! -f .env ]; then
  echo "[lintasjbACS] .env belum ada, menjalankan generate-env..."
  bash ./scripts/generate-env.sh
fi

# Tolak .env yang masih berisi placeholder dari .env.example.
if grep -qE '__[A-Z_]+__' .env; then
  echo "ERROR: .env masih berisi placeholder (__...__)." >&2
  echo "Jalankan ./scripts/generate-env.sh atau isi nilainya terlebih dahulu." >&2
  exit 1
fi

# Validasi konfigurasi compose tanpa menjalankan container.
docker compose config >/dev/null

echo "[lintasjbACS] Build image..."
docker compose build

echo "[lintasjbACS] Menjalankan stack..."
docker compose up -d

echo "[lintasjbACS] Menunggu layanan siap..."
for i in $(seq 1 60); do
  if docker compose ps --format '{{.Service}} {{.Health}}' 2>/dev/null | grep -q '^nginx healthy'; then
    break
  fi
  sleep 3
done

docker compose ps

# Baca domain dari .env untuk ringkasan.
set -a
# shellcheck disable=SC1091
. ./.env
set +a

cat <<EOF

[lintasjbACS] Stack berjalan.

  UI       : ${PUBLIC_UI_URL}
  CWMP     : ${ACS_PUBLIC_URL}
  NBI      : http://127.0.0.1:${NBI_HOST_PORT:-7557}/ (atau /nbi/ bila diaktifkan)
  Login    : ${ADMIN_USER:-admin} (password ada di .env)

Perintah berguna:
  docker compose ps
  docker compose logs -f genieacs-cwmp
  ./scripts/healthcheck.sh
  ./scripts/backup.sh
EOF
