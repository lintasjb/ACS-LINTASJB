# syntax=docker/dockerfile:1
FROM nginx:1.27-alpine

RUN apk add --no-cache openssl gettext curl \
 && rm -f /etc/nginx/conf.d/default.conf

COPY branding /opt/lintasjbacs/branding
COPY docker/nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY docker/nginx/portal.conf.template /opt/lintasjbacs/nginx/portal.conf.template
COPY docker/nginx/lintasjbacs-entrypoint.sh /docker-entrypoint.d/40-lintasjbacs.sh

RUN chmod +x /docker-entrypoint.d/40-lintasjbacs.sh
