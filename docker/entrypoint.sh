#!/bin/sh
set -eu

# Tunggu MongoDB siap sebelum service GenieACS / seed dijalankan.
# Seed service & service GenieACS memakai entrypoint yang sama.
if [ "${SKIP_WAIT_FOR_MONGO:-false}" != "true" ]; then
  node /opt/lintasjbacs/seed/wait-for-mongo.js
fi

exec "$@"
