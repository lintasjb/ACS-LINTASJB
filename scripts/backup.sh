#!/usr/bin/env bash
# =============================================================================
#  lintasjbACS — backup database MongoDB + sertifikat
#  Hasil: data/backups/lintasjbacs-YYYYmmdd-HHMMSS.tar.gz
# =============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -f .env ]; then
  echo "ERROR: .env tidak ditemukan." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
. ./.env
set +a

STAMP="$(date +%Y%m%d-%H%M%S)"
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

mkdir -p data/backups "$WORK_DIR/certs"

echo "[lintasjbACS] Dump MongoDB..."
docker compose exec -T mongo mongodump \
  --archive --gzip \
  -u "${MONGO_ROOT_USER}" \
  -p "${MONGO_ROOT_PASSWORD}" \
  --authenticationDatabase admin \
  > "$WORK_DIR/db.archive.gz"

if [ -s data/certs/fullchain.pem ]; then
  cp data/certs/fullchain.pem "$WORK_DIR/certs/fullchain.pem"
  cp data/certs/privkey.pem "$WORK_DIR/certs/privkey.pem"
  chmod 600 "$WORK_DIR/certs/privkey.pem"
fi

cat > "$WORK_DIR/INFO.txt" <<EOF
lintasjbACS backup
Tanggal : $(date -Iseconds)
Host    : $(hostname)
Domain  : ${ACS_DOMAIN}
Versi   : ${GENIEACS_VERSION:-1.2.16}
EOF

OUT="data/backups/lintasjbacs-${STAMP}.tar.gz"
tar -czf "$OUT" -C "$WORK_DIR" .
chmod 600 "$OUT"

# Simpan 14 backup terakhir.
ls -1t data/backups/lintasjbacs-*.tar.gz 2>/dev/null | tail -n +15 | xargs -r rm -f

echo "[lintasjbACS] Backup selesai: ${OUT} ($(du -h "$OUT" | cut -f1))"
