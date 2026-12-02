#!/usr/bin/env bash
# =============================================================================
#  lintasjbACS — lihat log
#  Penggunaan: ./scripts/logs.sh [service] [tail]
# =============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

SERVICE="${1:-}"
TAIL="${2:-200}"

if [ -z "$SERVICE" ]; then
  docker compose logs --tail="$TAIL" -f
else
  docker compose logs --tail="$TAIL" -f "$SERVICE"
fi
