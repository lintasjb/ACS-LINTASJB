#!/bin/sh
# Dijalankan otomatis oleh entrypoint resmi image nginx, sebelum nginx start.
set -eu

BRAND_DIR="/usr/share/nginx/html/branding"
mkdir -p "$BRAND_DIR" /etc/nginx/certs /var/www/certbot /etc/nginx/auth

# ---------------------------------------------------------------------------
# TLS: gunakan sertifikat yang sudah ada (Let's Encrypt), atau buat self-signed.
# ---------------------------------------------------------------------------
if [ ! -s /etc/nginx/certs/fullchain.pem ] || [ ! -s /etc/nginx/certs/privkey.pem ]; then
  DOMAIN="${ACS_DOMAIN:-localhost}"
  case "$DOMAIN" in
    *[!0-9.]*)
      SAN="DNS:${DOMAIN},DNS:localhost,IP:127.0.0.1"
      ;;
    *)
      SAN="IP:${DOMAIN},IP:127.0.0.1,DNS:localhost"
      ;;
  esac

  # Sertakan IP publik bila diberikan, agar akses via IP tidak mismatch.
  if [ -n "${ACS_PUBLIC_IP:-}" ]; then
    SAN="${SAN},IP:${ACS_PUBLIC_IP}"
  fi

  echo "[lintasjbACS] Membuat sertifikat self-signed untuk: ${DOMAIN}"
  openssl req -x509 -nodes -newkey rsa:2048 -sha256 -days 825 \
    -keyout /etc/nginx/certs/privkey.pem \
    -out /etc/nginx/certs/fullchain.pem \
    -subj "/CN=${DOMAIN}" \
    -addext "subjectAltName=${SAN}" >/dev/null 2>&1
  chmod 600 /etc/nginx/certs/privkey.pem
fi

# ---------------------------------------------------------------------------
# Branding (logo, favicon, CSS bertema, config JS).
# ---------------------------------------------------------------------------
cp /opt/lintasjbacs/branding/logo.png "$BRAND_DIR/logo.png"
cp /opt/lintasjbacs/branding/favicon.png "$BRAND_DIR/favicon.png"
if [ -f /opt/lintasjbacs/branding/logo.svg ]; then
  cp /opt/lintasjbacs/branding/logo.svg "$BRAND_DIR/logo.svg"
fi
if [ -f /opt/lintasjbacs/branding/favicon.svg ]; then
  cp /opt/lintasjbacs/branding/favicon.svg "$BRAND_DIR/favicon.svg"
fi
cp /opt/lintasjbacs/branding/branding.js "$BRAND_DIR/branding.js"

envsubst '${BRAND_PRIMARY} ${BRAND_PRIMARY_DARK} ${BRAND_ACCENT} ${BRAND_NAME} ${BRAND_TAGLINE}' \
  < /opt/lintasjbacs/branding/branding.css.template \
  > "$BRAND_DIR/branding.css"

brand_name="${BRAND_NAME:-lintasjbACS}"
brand_tagline="${BRAND_TAGLINE:-Akses TR-069 terpadu untuk jaringan Anda}"
cat > "$BRAND_DIR/config.js" <<EOF
window.LINTASJB_BRAND = { name: "${brand_name}", tagline: "${brand_tagline}" };
EOF

# ---------------------------------------------------------------------------
# Basic auth untuk endpoint NBI (/nbi/).
# ---------------------------------------------------------------------------
NBI_USER_VALUE="${NBI_USER:-lintasjb}"
if [ -n "${NBI_PASSWORD:-}" ]; then
  printf '%s:%s\n' "$NBI_USER_VALUE" "$(openssl passwd -apr1 "$NBI_PASSWORD")" \
    > /etc/nginx/auth/nbi.htpasswd
  chmod 600 /etc/nginx/auth/nbi.htpasswd
else
  # Basic auth tidak bisa dinonaktifkan; gunakan password acak yang tidak diketahui.
  printf '%s:%s\n' "disabled" "$(openssl passwd -apr1 "$(openssl rand -hex 24)")" \
    > /etc/nginx/auth/nbi.htpasswd
  chmod 600 /etc/nginx/auth/nbi.htpasswd
fi

# ---------------------------------------------------------------------------
# Allow-list NBI.
#   ENABLE_NBI_PUBLIC=false -> tolak semua akses lewat /nbi/ (NBI tetap bisa
#   diakses dari host melalui 127.0.0.1:NBI_HOST_PORT).
#   ENABLE_NBI_PUBLIC=true  -> izinkan semua, atau hanya CIDR di NBI_ALLOW_CIDR.
# ---------------------------------------------------------------------------
: > /etc/nginx/auth/nbi.allow
if [ "${ENABLE_NBI_PUBLIC:-false}" = "true" ]; then
  if [ -n "${NBI_ALLOW_CIDR:-}" ]; then
    for cidr in $(printf '%s' "$NBI_ALLOW_CIDR" | tr ',' ' '); do
      [ -n "$cidr" ] && printf 'allow %s;\n' "$cidr" >> /etc/nginx/auth/nbi.allow
    done
    printf 'deny all;\n' >> /etc/nginx/auth/nbi.allow
  else
    printf 'allow all;\n' >> /etc/nginx/auth/nbi.allow
  fi
else
  printf 'deny all;\n' >> /etc/nginx/auth/nbi.allow
fi

echo "[lintasjbACS] Branding siap: ${brand_name}"

# ---------------------------------------------------------------------------
# Portal pelanggan (subdomain opsional).
# Hanya dibuat bila PORTAL_DOMAIN diisi. Sertifikat memakai cert utama; jalankan
# scripts/ssl.sh setelah DNS subdomain mengarah ke VPS agar cert mencakupnya.
# ---------------------------------------------------------------------------
PORTAL_CONF="/etc/nginx/conf.d/portal.conf"
rm -f "$PORTAL_CONF"
if [ -n "${PORTAL_DOMAIN:-}" ] && [ -f /opt/lintasjbacs/nginx/portal.conf.template ]; then
  envsubst '${PORTAL_DOMAIN}' \
    < /opt/lintasjbacs/nginx/portal.conf.template > "$PORTAL_CONF"
  echo "[lintasjbACS] Portal pelanggan: https://${PORTAL_DOMAIN}"
fi
