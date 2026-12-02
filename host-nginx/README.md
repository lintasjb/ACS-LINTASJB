# Reverse proxy di nginx host VPS

Gunakan dua file ini **hanya jika** port `8443` dan/atau `7547` tidak bisa dibuka
di firewall provider, sementara port `80`/`443` sudah terbuka dan dipakai
aplikasi lain (mis. `lintasjb-nms`).

Kedua blok hanya aktif untuk `server_name acs.lintasjb.com`, sehingga tidak
mengubah perilaku domain lain pada nginx host.

## Pemasangan

```bash
sudo cp host-nginx/lintasjbacs-acme.conf /etc/nginx/sites-available/lintasjbacs-acme
sudo cp host-nginx/lintasjbacs-ui.conf   /etc/nginx/sites-available/lintasjbacs-ui
sudo ln -sfn /etc/nginx/sites-available/lintasjbacs-acme /etc/nginx/sites-enabled/
sudo ln -sfn /etc/nginx/sites-available/lintasjbacs-ui   /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

## Fungsi

| File | Port host | Fungsi |
| --- | --- | --- |
| `lintasjbacs-acme.conf` | 80 | ACME HTTP-01 + proxy CWMP `/cwmp/` → `127.0.0.1:7547` |
| `lintasjbacs-ui.conf` | 443 | Proxy UI/FS → `https://127.0.0.1:8443` |

## Penyesuaian `.env` bila memakai proxy ini

```dotenv
ACS_PUBLIC_URL=http://acs.lintasjb.com/cwmp/
PUBLIC_UI_URL=https://acs.lintasjb.com
PUBLIC_FS_URL=https://acs.lintasjb.com/fs/
```

Lalu:

```bash
docker compose run --rm -e SEED_OVERWRITE=true seed
docker compose up -d --force-recreate
```

## Catatan

- `scripts/ssl.sh` tetap bisa dipakai: tantangan ACME dilayani oleh blok port 80.
- `scripts/ssl-renew.sh` memperbarui `data/certs`; reload nginx host juga perlu
  dilakukan agar sertifikat di blok 443 ikut berubah.
- Bila port `7547` bisa dibuka di provider, proxy CWMP tidak diperlukan —
  pakai langsung `http://acs.lintasjb.com:7547/`.
