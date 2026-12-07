# lintasjbACS

Aplikasi **TR-069 Auto Configuration Server (ACS)** siap VPS berbasis
[GenieACS](https://genieacs.com) 1.2.16, dengan branding **lintasjbACS**,
konfigurasi lengkap, provisioning siap pakai, dan tooling operasional.

Seluruh stack berjalan dengan Docker Compose:

| Komponen | Container | Fungsi |
| --- | --- | --- |
| `genieacs-cwmp` | `lintasjbACS` | Endpoint TR-069 untuk CPE (port 7547) |
| `genieacs-nbi` | `lintasjbACS` | Northbound Interface / REST API (port 7557) |
| `genieacs-fs` | `lintasjbACS` | File server firmware/config (port 7567) |
| `genieacs-ui` | `lintasjbACS` | Web UI (port 3000) |
| `mongo` | `mongo:7.0` | Database |
| `nginx` | `nginx:1.27` | TLS, reverse proxy, branding, proteksi NBI |
| `portal` | `lintasjbACS` | Portal pelanggan: status ONT, WiFi, pemakaian & reboot |
| `seed` | `lintasjbACS` | Seeder idempoten (user, preset, provision, vparam, UI) |

---

## 1. Fitur

- **Satu perintah deploy** dengan Docker Compose; tidak perlu build UI GenieACS.
- **Branding penuh** Lintas Jaringan Bersama: logo perusahaan, favicon,
  logo header, warna tema, halaman login, dan footer.
- **Inform 1 menit**: `PeriodicInformInterval` dipaksakan ke `60` detik agar
  status ONT cepat ter-update di UI.
- **TLS otomatis**: sertifikat self-signed dibuat saat pertama kali jalan,
  atau terbitkan Let's Encrypt dengan satu skrip.
- **Akun & permission siap pakai**: admin, operator, viewer (dapat diaktifkan
  lewat `.env`).
- **Preset otomatis**: bootstrap, default, inform, connection request,
  virtual parameter.
- **Preset contoh non-aktif**: WiFi, PPPoE, firmware upgrade, set parameter,
  reboot, factory reset, refresh penuh.
- **±40 virtual parameter**: status online, WAN IP/MAC/status/mode, SSID,
  channel, security, jumlah client, uptime, CPU, memory, traffic, redaman
  optik, suhu ONT, versi firmware, serial, dan lainnya.
- **Panel ONT di UI**: tombol **Panel ONT** pada halaman perangkat untuk
  monitoring client, redaman/suhu/uptime, ubah SSID & password WiFi, ubah
  kredensial PPPoE, summon/refresh, dan reboot — tanpa membuka NBI ke publik.
- **UI kaya parameter**: filter, kolom daftar perangkat, ringkasan perangkat,
  tabel host LAN, fault, semua parameter, aksi perangkat, grafik online.
- **Dukungan TR-098 dan TR-181** pada provision dan virtual parameter.
- **NBI aman**: bind ke `127.0.0.1` dan opsional dipublikasikan lewat
  `/nbi/` dengan Basic Auth + allow-list CIDR.
- **Portal pelanggan**: halaman terpisah untuk pelanggan memantau status ONT
  (uptime, redaman, pemakaian, perangkat terhubung), mengubah nama & kata
  sandi WiFi, serta reboot ONT (login username PPPoE), tanpa akses ke UI admin.
- **Operasional**: backup/restore, healthcheck, update, logs, dan CLI NBI.

---

## 2. Arsitektur

```
                        Internet / CPE
                              |
          +-------------------+-------------------+
          |                                       |
   :7547 CWMP (HTTP)                     :443 HTTPS (UI/FS/NBI)
          |                                       |
   +------v------+                        +-------v-------+
   |    nginx    |                        |    nginx      |
   |  (stream)   |                        | (TLS, brand,  |
   +------+------+                        |  auth NBI)    |
          |                               +---+----+----+-+
          |                                   |    |    |
   +------v------+              +-------------+    |    +-------------+
   |genieacs-cwmp|              |                  |                  |
   +------+------+        +-----v-----+     +------v------+    +------v-----+
          |               |genieacs-ui|     |genieacs-fs  |    |genieacs-nbi|
          |               +-----+-----+     +------+------+    +------+-----+
          |                     |                  |                  |
          +---------------------+---------+--------+------------------+
                                        |
                                  +-----v-----+
                                  |   mongo   |
                                  +-----------+
```

Catatan:

- Nginx mengirim header RFC 7239 `Forwarded` ke GenieACS agar IP publik CPE
  tercatat dengan benar. GenieACS **tidak** membaca `X-Forwarded-For`.
- `Accept-Encoding` ke UI dimatikan agar `sub_filter` dapat menyisipkan
  branding.
- NBI tidak memiliki autentikasi bawaan; karena itu default-nya hanya
  di-bind ke localhost VPS.

---

## 3. Kebutuhan VPS

Minimum yang disarankan:

| Resource | Minimum | Nyaman |
| --- | --- | --- |
| CPU | 2 vCPU | 4 vCPU |
| RAM | 2 GB | 4 GB |
| Disk | 20 GB | 50 GB+ |
| OS | Ubuntu 22.04/24.04, Debian 12 | sama |

Perangkat lunak:

- Docker Engine 24+ dan Docker Compose v2 (`docker compose`).
- Port yang terbuka di firewall:
  - `7547/tcp` — CWMP untuk CPE (wajib).
  - `80/tcp` — redirect HTTPS + ACME Let's Encrypt.
  - `443/tcp` — UI, file server, NBI publik (opsional).
  - `7557/tcp` — **jangan** dibuka ke publik; cukup localhost.

> Untuk uji coba lokal, port host dapat diubah lewat `.env`
> (`ACS_HTTP_PORT`, `ACS_HTTPS_PORT`, `ACS_CWMP_PORT`).

---

## 4. Quick start

```bash
# 1. Masuk ke direktori proyek
cd /opt/lintasjbACS

# 1b. Pastikan skrip dapat dieksekusi (bila disalin lewat zip/scp)
chmod +x scripts/*.sh tools/*.sh

# 2. Buat file .env (interaktif, password dibuat otomatis)
./scripts/generate-env.sh

# 3. Deploy
./scripts/deploy.sh
```

Atau manual:

```bash
cp .env.example .env
# edit .env: ACS_DOMAIN, password, dsb.
docker compose up -d --build
```

> **Penting:** `.env` yang ada di folder pengembangan ini adalah konfigurasi
> **uji lokal** (localhost, port 8080/8443, password test). Jangan dipakai di
> produksi. Di VPS, jalankan `./scripts/generate-env.sh` agar dibuatkan
> password dan JWT secret baru. File `.env` sudah dikecualikan lewat
> `.gitignore`.

Setelah selesai:

- UI: `https://<ACS_DOMAIN>` — login memakai `ADMIN_USER` / `ADMIN_PASSWORD`
  dari `.env`.
- CWMP untuk CPE: `http://<ACS_DOMAIN>:7547/`.
- Cek kesehatan: `./scripts/healthcheck.sh`.

Jika memakai sertifikat self-signed, browser akan menampilkan peringatan.
Terbitkan sertifikat tepercaya dengan:

```bash
# Arahkan DNS A/AAAA domain ke IP VPS dan buka port 80
./scripts/ssl.sh
```

---

## 5. Konfigurasi CPE

Atur pada perangkat (ONT/router/modem):

| Parameter | Nilai |
| --- | --- |
| ACS URL | `http://<ACS_DOMAIN>:7547/` |
| ACS Username | (kosongkan, atau sesuai kebijakan) |
| ACS Password | (kosongkan, atau sesuai kebijakan) |
| Periodic Inform Enable | `1` / `true` |
| Periodic Inform Interval | `60` (detik) |
| Connection Request Username | diisi otomatis oleh ACS (provision) |
| Connection Request Password | diisi otomatis oleh ACS (provision) |

Setelah CPE melakukan Inform, perangkat akan muncul di menu **Devices**.
Preset `bootstrap` dan `default` akan mengisi parameter manajemen dasar.

---

## 6. Struktur proyek

```
.
├── docker-compose.yml          # Topologi stack
├── Dockerfile                  # Image GenieACS + seeder
├── .env.example                # Template konfigurasi lengkap
├── branding/                   # Logo, favicon, CSS tema, JS branding
├── docker/
│   ├── entrypoint.sh           # Menunggu MongoDB lalu menjalankan service
│   ├── mongo-init.js           # Membuat user MongoDB aplikasi
│   └── nginx/                  # Template Nginx + entrypoint TLS/branding
├── seed/
│   ├── seed.js                 # Seeder idempoten
│   └── data/
│       ├── presets.js
│       ├── provisions/*.js
│       ├── ui-config.js
│       └── virtual-parameters.js
├── scripts/                    # deploy, ssl, backup, restore, healthcheck, ...
├── tools/nbi.sh                # CLI NBI
└── docs/                       # Dokumentasi lengkap
```

---

## 7. Preset & provisioning

Preset yang **aktif otomatis**:

| Preset | Event | Provision | Kegunaan |
| --- | --- | --- | --- |
| `bootstrap` | `0 BOOTSTRAP`, `1 BOOT` | `bootstrap` | Set ACS URL, interval, timezone/NTP, kredensial connection request |
| `default` | setiap sesi | `default` | Refresh parameter penting + pastikan kebijakan dasar |
| `inform` | setiap sesi | `inform` | Pastikan periodic inform tetap aktif |
| `connection-request` | `0 BOOTSTRAP`, `1 BOOT` | `connection_request` | Siapkan kredensial connection request |
| `virtual-parameters` | setiap sesi | `virtual_params` | Hitung dan simpan virtual parameter |

Preset contoh yang **non-aktif** (`precondition: "false"`):
`example-wifi-config`, `example-wifi-config-5g`, `example-pppoe-config`,
`example-firmware-upgrade`, `example-set-parameter`, `example-reboot`,
`example-factory-reset`, `example-refresh-all`.

Untuk mengaktifkan, ubah `precondition` menjadi `"true"` (atau kosong) melalui
UI **Admin → Presets**, atau via NBI. Baca
[docs/PARAMETERS.md](docs/PARAMETERS.md#preset-dan-provision) untuk argumen
lengkap setiap provision.

---

## 8. Dokumentasi

| Dokumen | Isi |
| --- | --- |
| [docs/MIKROTIK-L2TP.md](docs/MIKROTIK-L2TP.md) | Hubungkan MikroTik ke VPS via L2TP/IPsec agar VPS menjangkau ONT `10.75.75.x` |
| [docs/ISP-REQUEST.md](docs/ISP-REQUEST.md) | Template resmi ke ISP untuk public IP / port forwarding 7547 agar Summon & task instan berfungsi |
| [docs/VPS-SETUP.md](docs/VPS-SETUP.md) | **Mulai dari VPS kosong**: install Docker, copy proyek, bootstrap, deploy, verifikasi |
| [docs/PARAMETERS.md](docs/PARAMETERS.md) | Referensi seluruh env, config GenieACS, preset, provision, virtual parameter, dan katalog path TR-069 |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Deploy, update, backup/restore, logs, healthcheck, scaling, perawatan MongoDB |
| [docs/NBI.md](docs/NBI.md) | REST API NBI, autentikasi, contoh tugas, query, dan CLI `tools/nbi.sh` |
| [docs/BRANDING.md](docs/BRANDING.md) | Cara kerja branding, kustomisasi logo/warna/teks |
| [docs/PORTAL-PELANGGAN.md](docs/PORTAL-PELANGGAN.md) | Portal pelanggan: login PPPoE, ubah nama & kata sandi WiFi, reset akun |
| [docs/SECURITY.md](docs/SECURITY.md) | Hardening VPS, firewall, NBI, rahasia, TLS |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | Solusi masalah umum |

---

## 9. Keamanan singkat

- Ganti semua password default di `.env`.
- Batasi port dengan firewall; hanya `7547`, `80`, `443` yang publik.
- Jangan buka `NBI_HOST_PORT` ke publik. Jika perlu, aktifkan
  `ENABLE_NBI_PUBLIC=true` + Basic Auth + `NBI_ALLOW_CIDR`.
- Simpan `.env` dengan permission `600`; file ini berisi seluruh rahasia.
- Lakukan backup rutin dan uji restore.
- Ikuti update GenieACS (`./scripts/update.sh`) dan image dasar.

Detail: [docs/SECURITY.md](docs/SECURITY.md).

---

## 10. Lisensi dan komponen pihak ketiga

Proyek ini menggunakan GenieACS (AGPL-3.0), MongoDB (SSPL), Nginx (BSD-2),
dan komponen open source lain. Pastikan kepatuhan lisensi untuk penggunaan
Anda, terutama bila mendistribusikan ulang layanan.

Branding, skrip, dan dokumentasi `lintasjbACS` disediakan apa adanya untuk
memudahkan operasional. Uji terlebih dahulu di lingkungan non-produksi.
