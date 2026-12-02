# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim

ARG GENIEACS_VERSION=1.2.16
LABEL org.opencontainers.image.title="lintasjbACS" \
      org.opencontainers.image.description="TR-069 ACS (GenieACS) dengan branding lintasjbACS" \
      org.opencontainers.image.version="${GENIEACS_VERSION}"

ENV NODE_ENV=production \
    NODE_OPTIONS=--enable-source-maps

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl tini \
 && rm -rf /var/lib/apt/lists/*

# GenieACS resmi (npm). Menyediakan genieacs-cwmp, nbi, fs, dan ui.
RUN npm install -g "genieacs@${GENIEACS_VERSION}" \
 && npm cache clean --force

WORKDIR /opt/lintasjbacs

# Driver MongoDB untuk seed database (idempoten, dijalankan sekali).
RUN npm init -y >/dev/null 2>&1 \
 && npm install mongodb@4.17.2 --omit=dev --no-audit --no-fund \
 && npm cache clean --force

COPY docker/entrypoint.sh /usr/local/bin/lintasjbacs-entrypoint
COPY seed /opt/lintasjbacs/seed

RUN chmod +x /usr/local/bin/lintasjbacs-entrypoint

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/lintasjbacs-entrypoint"]
CMD ["genieacs-cwmp"]
