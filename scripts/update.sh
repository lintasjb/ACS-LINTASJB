#!/usr/bin/env bash
# =============================================================================
#  lintasjbACS — update image GenieACS / stack
# =============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -f .env ]; then
  echo "ERROR: .env tidak ditemukan." >&2
  exit 1
fi

echo "[lintasjbACS] Backup sebelum update..."
bash ./scripts/backup.sh

echo "[lintasjbACS] Menarik image terbaru..."
docker compose pull --ignore-buildable || true

echo "[lintasjbACS] Build ulang image aplikasi..."
docker compose build --pull

echo "[lintasjbACS] Recreate container..."
docker compose up -d --remove-orphans

# Nginx menyimpan IP upstream saat start; pastikan cache DNS diperbarui.
docker compose exec -T nginx nginx -s reload || true

echo "[lintasjbACS] Membersihkan image lama..."
docker image prune -f

docker compose ps
echo "[lintasjbACS] Update selesai."
