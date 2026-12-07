# syntax=docker/dockerfile:1
# Portal Pelanggan lintasjbACS — hanya Node.js, tanpa dependensi npm.
FROM node:20-alpine

WORKDIR /app

COPY portal/package.json portal/server.js portal/reset-password.js /app/
COPY portal/public /app/public
COPY branding/logo.png branding/favicon.png /app/public/

ENV NODE_ENV=production \
    PORT=8090 \
    DATA_DIR=/data

RUN mkdir -p /data && chown -R node:node /app /data
USER node

EXPOSE 8090

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8090/healthz >/dev/null || exit 1

CMD ["node", "/app/server.js"]
