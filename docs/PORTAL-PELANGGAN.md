# Portal Pelanggan — ubah nama & kata sandi WiFi

Portal terpisah dari UI admin GenieACS. Pelanggan **hanya** bisa:

- login dengan username PPPoE;
- melihat status ONT (online/offline, model, redaman optik, suhu);
- mengubah **nama WiFi (SSID)** dan **kata sandi WiFi** untuk 2.4G & 5G.

Tidak ada akses ke parameter TR-069 lain, tidak ada menu admin, dan kata sandi
WiFi tidak pernah ditampilkan kembali.

---

## 1. URL

| Lingkungan | URL |
| --- | --- |
| Produksi (subdomain) | `https://pelanggan.lintasjb.com` |
| Produksi (fallback path) | `https://acs.lintasjb.com/pelanggan/` |
| Lokal | `http://localhost:8090` (port `PORTAL_HOST_PORT`) |

Subdomain butuh **A record** `pelanggan.lintasjb.com` → IP VPS, lalu terbitkan
ulang sertifikat:

```bash
cd /opt/lintasjbACS
./scripts/ssl.sh          # otomatis menyertakan PORTAL_DOMAIN (SAN)
```

Tanpa subdomain, portal tetap bisa dipakai lewat `/pelanggan/` menggunakan
sertifikat domain ACS yang sudah ada.

---

## 2. Login pelanggan

- **Username**: username PPPoE yang terpasang di ONT
  (`VirtualParameters.PPPoEUsername`).
- **Kata sandi awal**: 6 karakter terakhir nomor seri ONT, huruf besar
  (mis. serial `CIOT17DE7830` → `DE7830`). Bila ONT tidak mengirim
  `DeviceID.SerialNumber`, portal mengambil bagian serial dari Device ID.
- Akun dibuat otomatis dari GenieACS (sinkronisasi tiap 5 menit dan saat login
  pertama). Tidak ada data pelanggan tambahan yang perlu diisi.

Ubah/reset kata sandi akun pelanggan (mis. pelanggan lupa):

```bash
cd /opt/lintasjbACS
docker compose exec -T portal node /app/reset-password.js --list
docker compose exec -T portal node /app/reset-password.js cry02ajat SandiBaru123
docker compose restart portal
```

---

## 3. Cara kerja

1. Portal mencari perangkat lewat NBI internal
   (`http://genieacs-nbi:7557`) berdasarkan username PPPoE.
2. Saat pelanggan menyimpan, portal membuat task `provisions` →
   `wifi_set` untuk instance `WLANConfiguration` utama 2.4G dan 5G.
   Provision ini hanya mengubah parameter yang **benar-benar ada** di
   perangkat, sehingga aman untuk Huawei maupun CIOT/ZTE.
3. Task dikirim saat Inform berikutnya (interval 60 detik). Portal juga meminta
   *connection request* agar perubahan langsung diterapkan bila ONT terjangkau.
4. Tidak ada port baru yang dibuka ke internet; ONT tidak perlu diakses balik
   untuk perubahan konfigurasi.

Parameter yang ditulis hanya:

- `InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.SSID`
- `InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.KeyPassphrase`
- `InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.PreSharedKey.1.KeyPassphrase`
- atau pasangan TR-181 `Device.WiFi.SSID.*.SSID` +
  `Device.WiFi.AccessPoint.*.Security.KeyPassphrase`

---

## 4. Konfigurasi `.env`

```env
PORTAL_DOMAIN=pelanggan.lintasjb.com
PORTAL_HOST_BIND=127.0.0.1
PORTAL_HOST_PORT=8090
PORTAL_COOKIE_SECURE=true
PORTAL_INITIAL_PASSWORD_MODE=serial6
PORTAL_INITIAL_PASSWORD=
PORTAL_SESSION_MINUTES=30
PORTAL_MAX_LOGIN_FAILS=10
# true = minta connection request agar perubahan langsung diterapkan.
# Biarkan false untuk pelanggan di balik CGNAT (perubahan tetap diterapkan
# otomatis saat Inform berikutnya, maksimal 1 menit).
PORTAL_CONNECTION_REQUEST=false
PORTAL_SUPPORT_TEXT="Butuh bantuan? Hubungi admin Lintas Jaringan Bersama."
```

- `PORTAL_DOMAIN` kosong → blok subdomain di nginx container tidak dibuat.
- `PORTAL_INITIAL_PASSWORD_MODE=fixed` + `PORTAL_INITIAL_PASSWORD=...` bila
  ingin satu kata sandi awal untuk semua pelanggan (tidak disarankan).

---

## 5. Deploy / update

```bash
cd /opt/lintasjbACS

# 1. build & jalankan container portal
docker compose build portal
docker compose up -d portal

# 2. pastikan sehat
docker compose ps portal
curl -fsS http://127.0.0.1:8090/healthz

# 3. subdomain (opsional)
#    a. tambah DNS A record pelanggan.lintasjb.com -> IP VPS
#    b. terbitkan sertifikat yang mencakup subdomain
./scripts/ssl.sh
#    c. aktifkan site nginx host
cp host-nginx/lintasjbacs-portal.conf /etc/nginx/sites-available/lintasjbacs-portal
ln -sf /etc/nginx/sites-available/lintasjbacs-portal /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
```

Fallback `/pelanggan/` sudah aktif lebih dulu (lihat
`host-nginx/lintasjbacs-ui.conf`), jadi portal bisa diuji tanpa menunggu DNS.

---

## 6. Keamanan

- Endpoint API hanya `login`, `logout`, `state`, dan `wifi`; tidak ada endpoint
  generik untuk menulis parameter TR-069.
- Path parameter WiFi ditentukan **di server** dari dokumen perangkat, bukan
  dari input klien.
- Kata sandi akun di-hash `scrypt`; sesi 30 menit, cookie `HttpOnly`,
  `SameSite=Lax`, `Secure` (produksi).
- CSRF token per sesi untuk setiap perubahan.
- Rate limit: maksimal 10 kali gagal login per IP+username → kunci 15 menit.
- Audit log di volume `portal_data` (`audit.log`): login, logout, perubahan
  WiFi (tanpa mencatat kata sandi).
- Portal tidak di-publish ke internet; hanya `127.0.0.1:8090` di host VPS,
  diakses lewat nginx.

---

## 7. Batasan yang perlu diketahui

- **Kata sandi WiFi tidak bisa dibaca dari ONT** (Huawei/CIOT mengosongkan
  `KeyPassphrase` via TR-069). Portal hanya bisa **mengubah**, bukan
  menampilkan kata sandi lama.
- Bila ONT sedang offline, perubahan tetap disimpan sebagai task dan diterapkan
  otomatis saat ONT Inform berikutnya.
- ONT yang tidak mengirim `WLANConfiguration` (mis. mode bridge) akan
  mendapatkan pesan "belum mendukung pengaturan WiFi melalui portal".
- Mengganti nama/sandi WiFi memutus semua klien WiFi sementara.

---

## 8. Troubleshooting

| Gejala | Penyebab & solusi |
| --- | --- |
| "Akun tidak ditemukan" | Username PPPoE tidak cocok dengan `VirtualParameters.PPPoEUsername` di GenieACS. Cek di UI admin. |
| "Kata sandi salah" | Gunakan 6 karakter terakhir serial ONT (huruf besar), atau reset lewat `reset-password.js`. |
| "Perangkat Anda belum terhubung" | ONT belum pernah Inform. Cek ACS URL & koneksi ONT. |
| "Perangkat menolak perubahan" | Task fault. Cek `docker compose logs genieacs-cwmp` dan `/faults/` di NBI. |
| Halaman 502 | Container portal mati atau port salah: `docker compose ps portal`, `docker compose logs portal`. |
| Subdomain tidak bisa dibuka | DNS belum mengarah / sertifikat belum mencakup subdomain → jalankan `./scripts/ssl.sh`. |
