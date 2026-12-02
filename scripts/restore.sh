#!/usr/bin/env bash
# =============================================================================
#  lintasjbACS — restore database + sertifikat dari file backup
#  Penggunaan: ./scripts/restore.sh data/backups/lintasjbacs-20260101-030000.tar.gz
# =============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

BACKUP_FILE="${1:-}"
if [ -z "$BACKUP_FILE" ] || [ ! -f "$BACKUP_FILE" ]; then
  echo "Penggunaan: $0 <file-backup.tar.gz>" >&2
  exit 1
fi

if [ ! -f .env ]; then
  echo "ERROR: .env tidak ditemukan." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
. ./.env
set +a

printf 'Restore akan MENGGANTI database saat ini. Lanjutkan? [y/N] '
read -r answer
case "$answer" in
  y|Y|yes|YES) ;;
  *) echo "Dibatalkan."; exit 0 ;;
esac

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

tar -xzf "$BACKUP_FILE" -C "$WORK_DIR"

if [ ! -s "$WORK_DIR/db.archive.gz" ]; then
  echo "ERROR: db.archive.gz tidak ditemukan di backup." >&2
  exit 1
fi

echo "[lintasjbACS] Menghentikan layanan GenieACS..."
docker compose stop genieacs-cwmp genieacs-nbi genieacs-fs genieacs-ui seed || true

echo "[lintasjbACS] Restore MongoDB..."
docker compose exec -T mongo mongorestore \
  --archive --gzip --drop \
  -u "${MONGO_ROOT_USER}" \
  -p "${MONGO_ROOT_PASSWORD}" \
  --authenticationDatabase admin \
  < "$WORK_DIR/db.archive.gz"

if [ -s "$WORK_DIR/certs/fullchain.pem" ]; then
  echo "[lintasjbACS] Memulihkan sertifikat..."
  mkdir -p data/certs
  cp "$WORK_DIR/certs/fullchain.pem" data/certs/fullchain.pem
  cp "$WORK_DIR/certs/privkey.pem" data/certs/privkey.pem
  chmod 600 data/certs/privkey.pem
fi

echo "[lintasjbACS] Menjalankan kembali stack..."
docker compose up -d
docker compose ps

echo "[lintasjbACS] Restore selesai."
