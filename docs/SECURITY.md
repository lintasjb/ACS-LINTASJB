# Keamanan — lintasjbACS

ACS mengelola perangkat pelanggan dan menyimpan kredensial, sehingga hardening
sangat penting. Dokumen ini merangkum langkah minimum.

---

## 1. Model ancaman singkat

| Aset | Risiko |
| --- | --- |
| UI admin | Pengambilalihan seluruh jaringan CPE |
| NBI | Operasi massal (reboot, factory reset, ubah WiFi) |
| MongoDB | Seluruh data perangkat & kredensial |
| `.env` | Password DB, admin, NBI, JWT |
| CWMP 7547 | CPE palsu / flooding / eksploitasi ACS |
| File server | Firmware berbahaya / unduhan tidak sah |

---

## 2. Firewall

Hanya buka port yang perlu:

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp        # SSH (batasi ke IP admin bila bisa)
sudo ufw allow 80/tcp        # redirect + ACME
sudo ufw allow 443/tcp       # UI/FS/NBI (bila publik)
sudo ufw allow 7547/tcp      # CWMP untuk CPE
sudo ufw enable
```

Jangan buka `7557` (NBI) atau `27017` (MongoDB) ke publik. Default stack
mengikat NBI ke `127.0.0.1` dan MongoDB tidak dipublikasikan.

Jika CPE berada di jaringan privat, batasi `7547` hanya dari IP/CIDR tersebut.
Untuk cloud, gunakan Security Group selain `ufw`.

---

## 3. Rahasia

- `.env` berisi semua rahasia; permission harus `600`, owner user deploy.
- Jangan commit `.env`. `.gitignore` sudah mengecualikannya.
- Gunakan password acak (dibuat `generate-env.sh`).
- Rotasi bila ada indikasi bocor:
  - Admin UI: ubah `ADMIN_PASSWORD` + `seeds` dengan `SEED_FORCE_USERS=true`.
  - NBI: ubah `NBI_PASSWORD`, lalu recreate Nginx.
  - MongoDB: ubah password user, lalu perbarui `MONGO_APP_PASSWORD` +
    `MONGODB_CONNECTION_URL` (dibentuk otomatis oleh Compose) dan restart.
  - `GENIEACS_UI_JWT_SECRET`: mengganti secret akan membatalkan semua sesi UI.
- Backup juga berisi data sensitif. Enkripsi dan simpan di lokasi aman.

---

## 4. Akses UI

- Gunakan HTTPS dengan sertifikat tepercaya (Let's Encrypt).
- Batasi akses UI dengan firewall/VPN bila memungkinkan.
- Buat akun terpisah:
  - `admin` hanya untuk administrasi.
  - `operator` untuk operasional perangkat.
  - `viewer` untuk monitoring.
- Kosongkan `OPERATOR_PASSWORD`/`VIEWER_PASSWORD` jika tidak dipakai.
- Jangan berbagi akun; audit log akses ada di log UI (`Log in`, dsb.).

Contoh membatasi UI hanya dari kantor (Nginx):

```nginx
# di location /
allow 203.0.113.0/24;
allow 10.0.0.0/8;
deny all;
```

> Jika UI dibatasi, pastikan endpoint `/healthz` tetap dapat diakses monitor.

---

## 5. NBI

Default: hanya `127.0.0.1:7557`, tanpa auth. Ini aman selama VPS tidak
dikompromikan dan tidak ada port forwarding.

Jika harus publik:

```dotenv
ENABLE_NBI_PUBLIC=true
NBI_USER=lintasjb
NBI_PASSWORD=<password kuat>
NBI_ALLOW_CIDR=203.0.113.0/24
```

Lalu:

```bash
docker compose up -d --force-recreate nginx
```

Catatan:

- Basic Auth tanpa TLS = password terbaca di jaringan. Selalu lewat HTTPS.
- `NBI_ALLOW_CIDR` melihat IP klien **setelah** NAT Docker. Jika ada reverse
  proxy di depan, atur `real_ip` dengan benar.
- Untuk otomasi internal, lebih aman memanggil `127.0.0.1:7557` lewat SSH tunnel
  daripada mempublikasikan `/nbi/`.

---

## 6. CWMP (7547)

- CWMP berjalan **HTTP** (bukan HTTPS) sesuai kebiasaan CPE. Lindungi dengan
  firewall, bukan dengan berharap CPE mendukung TLS.
- Serangan umum: CPE palsu yang mendaftar, flooding Inform, atau eksploitasi
  parser. Mitigasi:
  - Batasi akses ke jaringan CPE.
  - Pantau lonjakan jumlah perangkat/fault.
  - Gunakan rate limit Nginx (opsional, lihat bawah).
  - Update GenieACS secara berkala.
- Jangan mengaktifkan `CONNECTION_REQUEST_ALLOW_BASIC_AUTH` kecuali perlu.
- Kredensial connection request dibuat deterministik per perangkat, bukan
  default yang sama untuk semua.

Contoh rate limit CWMP (opsional, sesuaikan):

```nginx
# http context
limit_req_zone $binary_remote_addr zone=cwmp:10m rate=20r/s;

# server 7547
location / {
    limit_req zone=cwmp burst=40 nodelay;
    ...
}
```

Hati-hati: CPE di belakang NAT dapat berbagi IP; rate limit terlalu ketat
bisa memblokir banyak perangkat.

---

## 7. MongoDB

- Tidak diekspos ke host; hanya jaringan Docker `acs`.
- User aplikasi hanya `readWrite` pada database `genieacs`.
- User root hanya dipakai untuk admin/backup.
- Autentikasi aktif (`--auth` implisit oleh image dengan root user).
- Backup dienkripsi bila disimpan di luar VPS:

```bash
gpg --symmetric --cipher-algo AES256 data/backups/lintasjbacs-*.tar.gz
```

- Batasi akses shell ke container Mongo.

---

## 8. TLS dan header

Nginx mengirim:

- `Strict-Transport-Security`? Belum aktif secara default. Aktifkan setelah
  yakin HTTPS stabil:

```nginx
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
```

- `X-Frame-Options: SAMEORIGIN`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`

TLS: `TLSv1.2` + `TLSv1.3`, cipher `HIGH:!aNULL:!MD5`.

---

## 9. File firmware

- Unggah hanya dari sumber tepercaya dan verifikasi checksum.
- Metadata file (`oui`, `productClass`, `version`) harus cocok dengan target.
- Jangan biarkan endpoint `/fs/` mengekspos file non-publik. Saat ini `/fs/`
  mem-proxy seluruh file GenieACS; jika perlu, batasi dengan auth atau
  allow-list.
- Hapus firmware lama secara berkala.

---

## 10. Update dan patch

- Jalankan `./scripts/update.sh` minimal bulanan.
- Pantau advisory GenieACS, Node.js, MongoDB, dan Nginx.
- Image dasar di-pin ke versi minor; uji di staging sebelum produksi.
- Rebuild setelah patch keamanan image dasar.

---

## 11. Log dan audit

- Log akses UI mencatat login berhasil/gagal.
- Log CWMP mencatat sesi perangkat.
- Simpan log minimal 30 hari bila kebijakan mengizinkan; driver json-file
  dibatasi agar tidak memenuhi disk.
- Kirim log ke sistem terpusat (Loki/ELK) untuk retensi dan korelasi.
- Jangan mencatat password/token ke log kustom.

---

## 12. Respons insiden

1. Isolasi: tutup port `443`/`7557`, blokir IP sumber.
2. Rotasi rahasia: admin, NBI, MongoDB, JWT.
3. Periksa task mencurigakan:
   `GET /tasks/?query={"name":{"$in":["factoryReset","download"]}}`.
4. Periksa perubahan preset/provision dan file yang diunggah.
5. Restore dari backup bersih bila perlu.
6. Audit akses SSH dan Docker.
7. Perbarui image dan dependensi.

---

## 13. Checklist hardening

- [ ] Firewall hanya 22/80/443/7547.
- [ ] `.env` permission `600`, bukan milik user umum.
- [ ] Password admin/operator/viewer kuat dan unik.
- [ ] `ENABLE_NBI_PUBLIC=false` (atau Basic Auth + CIDR).
- [ ] MongoDB & NBI tidak terbuka ke publik.
- [ ] Sertifikat TLS valid dan auto-renew.
- [ ] Backup rutin + uji restore.
- [ ] Log dipantau, disk tidak penuh.
- [ ] Update berkala.
- [ ] Akses UI dibatasi (VPN/IP allow-list) bila memungkinkan.
- [ ] Firmware diverifikasi sebelum diunggah.
