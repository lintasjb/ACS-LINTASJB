# Portal Pelanggan — status ONT, WiFi, pemakaian & reboot

Portal terpisah dari UI admin GenieACS. Pelanggan **hanya** bisa:

- login dengan username PPPoE;
- melihat status ONT (online/offline, model, redaman optik, suhu, uptime);
- melihat pemakaian (byte unduh/unggah) dan daftar perangkat yang terhubung;
- mengubah **nama WiFi (SSID)** dan **kata sandi WiFi** untuk 2.4G & 5G;
- **reboot ONT** bila internet bermasalah.

Tidak ada akses ke parameter TR-069 lain, tidak ada menu admin, dan kata sandi
WiFi terakhir yang diubah melalui portal ditampilkan tersembunyi dengan tombol
**Lihat** dan **Salin** per frekuensi (tidak dicatat di `audit.log`).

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
2. Pengaturan WiFi 2.4G dan 5G terpisah. Saat pelanggan menyimpan salah satu
   frekuensi, portal membuat task `provisions` → `wifi_set` hanya untuk instance
   `WLANConfiguration` frekuensi yang dipilih tanpa mengubah frekuensi lainnya.
   Provision ini hanya mengubah parameter yang **benar-benar ada** di
   perangkat, sehingga aman untuk Huawei maupun CIOT/ZTE.
3. Task dikirim saat Inform berikutnya (interval 60 detik). Portal juga meminta
   *connection request* agar perubahan langsung diterapkan bila ONT terjangkau.
4. Tidak ada port baru yang dibuka ke internet; ONT tidak perlu diakses balik
   untuk perubahan konfigurasi.

Data monitoring diambil dari dokumen perangkat yang sudah dilaporkan lewat
Inform (tidak memicu pembacaan tambahan):

- **uptime** dari `DeviceInfo.UpTime` (ditampilkan hari/jam/menit/detik);
- **pemakaian** dari `WANDevice.*.WANCommonInterfaceConfig.TotalBytesReceived/
  TotalBytesSent`; bila tidak ada, portal memakai counter WAN connection atau
  total WiFi sebagai perkiraan (dengan catatan di UI);
- **client terhubung** dari `LANDevice.*.Hosts.Host.*` yang `Active=true`
  (fallback ke `AssociatedDevice` WiFi);
- **reboot** mengirim task `{"name":"reboot"}` ke NBI, dibatasi satu perintah
  per akun setiap 2 menit.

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

- Endpoint API hanya `login`, `logout`, `state`, `wifi`, dan `reboot`; tidak ada
  endpoint generik untuk menulis parameter TR-069. Endpoint `reboot` hanya
  menerima aksi `reboot`, bukan aksi perangkat lain.
- Path parameter WiFi ditentukan **di server** dari dokumen perangkat, bukan
  dari input klien.
- Kata sandi akun di-hash `scrypt`; sesi 30 menit, cookie `HttpOnly`,
  `SameSite=Lax`, `Secure` (produksi).
- CSRF token per sesi untuk setiap perubahan.
- Rate limit: maksimal 10 kali gagal login per IP+username → kunci 15 menit;
  reboot dibatasi 2 menit per akun.
- Audit log di volume `portal_data` (`audit.log`): login, logout, perubahan
  WiFi (tanpa mencatat kata sandi), dan reboot.
- Portal tidak di-publish ke internet; hanya `127.0.0.1:8090` di host VPS,
  diakses lewat nginx.

---

## 7. Batasan yang perlu diketahui

- **Kata sandi WiFi lama sebelum penggunaan portal tidak bisa dibaca dari ONT**
  (Huawei/CIOT mengosongkan `KeyPassphrase` via TR-069). Setelah pelanggan
  mengganti kata sandi melalui portal, kata sandi terakhir per frekuensi (2.4G
  dan 5G) disimpan di server portal (`customers.json`) agar dapat ditampilkan
  tersembunyi dengan tombol **Lihat** dan **Salin**, dan tetap tidak pernah
  dicatat di `audit.log`.
- Bila ONT sedang offline, perubahan tetap disimpan sebagai task dan diterapkan
  otomatis saat ONT Inform berikutnya.
- ONT yang tidak mengirim `WLANConfiguration` (mis. mode bridge) akan
  mendapatkan pesan "belum mendukung pengaturan WiFi melalui portal".
- Mengganti nama/sandi WiFi memutus semua klien WiFi sementara.
- **Pemakaian bukan tagihan bulanan**: nilainya kumulatif sejak ONT menyala dan
  akan kembali ke nol setelah reboot. Tidak semua ONT melaporkan counter WAN;
  bila tidak ada, portal menampilkan perkiraan dari lalu lintas WiFi.
- Client yang terhubung hanya yang dilaporkan ONT saat Inform terakhir; device
  yang baru bergabung bisa muncul beberapa saat kemudian.
- Reboot memutus internet sementara (biasanya 2-5 menit). Pastikan pelanggan
  mengonfirmasi dialog sebelum melanjutkan.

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
