# Portal Monitoring lintasjbACS

Portal adalah antarmuka tambahan (terpisah dari UI GenieACS) untuk monitoring
dan operasional ONT/ONU. Data diambil langsung dari **NBI** lewat jaringan
internal Docker, sehingga NBI tetap tidak perlu dibuka ke publik.

## Akses

```
https://acs.lintasjb.com/portal/
```

Login memakai kredensial admin yang sama dengan UI GenieACS
(`ADMIN_USER` / `ADMIN_PASSWORD` di `.env`).

## Fitur

### Monitoring client

- Daftar semua perangkat dengan auto-refresh **15 detik**.
- Kolom: status (hijau=online, merah=offline), serial number, vendor,
  product class, WAN IP, SSID, redaman/optical Rx, suhu, uptime, jumlah client,
  dan waktu Inform terakhir.
- Tab filter vendor: **Semua, Huawei, FiberHome, ZTE, Nokia, China Mobile,
  Zimlink, CData, Vsol, Lainnya**.
- Pencarian cepat berdasarkan serial, product class, WAN IP, atau SSID.
- Tombol **Detail** menampilkan perangkat yang terhubung di router ONT
  (hosts/associated devices) dan parameter penting.

### Aksi perangkat

| Aksi | Keterangan |
| --- | --- |
| **Reboot** | Mengirim task `reboot` ke perangkat. |
| **WiFi** | Mengubah SSID dan/atau password WiFi (provision `wifi_config`, instance bisa dipilih). |
| **PPPoE** | Mengubah username/password PPPoE (provision `pppoe_config`). |

Semua aksi dibuat sebagai **task yang diantrikan**. Task akan dijalankan pada
Inform berikutnya (default 5 menit). Ini disengaja agar tetap bekerja untuk ONT
di belakang CGNAT yang tidak bisa dijangkau lewat connection request.

Validasi: SSID wajib diisi, password WiFi minimal 8 karakter.

## Cara kerja singkat

- Container `portal` (Node 22, tanpa dependency) berjalan di jaringan `acs`.
- Backend memanggil `http://genieacs-nbi:7557` secara internal.
- Frontend melakukan polling `/api/devices` tiap 15 detik (real-time mendekati).
- Sesi login disimpan di memory dengan cookie HttpOnly `ljb_sid` (TTL 8 jam).

## Endpoint internal

| Endpoint | Fungsi |
| --- | --- |
| `GET /portal/api/devices` | Ringkasan semua perangkat + daftar vendor |
| `GET /portal/api/device/<id>` | Detail & parameter perangkat |
| `POST /portal/api/device/<id>/reboot` | Task reboot |
| `POST /portal/api/device/<id>/wifi` | Task ubah WiFi |
| `POST /portal/api/device/<id>/pppoe` | Task ubah PPPoE |
| `POST /portal/api/login` | Login |
| `GET /portal/api/logout` | Logout |

## Catatan

- Nilai redaman/suhu diambil dari parameter yang tersedia di data model
  perangkat. Tidak semua vendor/ONT menyediakan parameter ini; jika tidak ada,
  kolom menampilkan `N/A`.
- Deteksi vendor memakai OUI dan teks manufacturer/product class. Untuk vendor
  yang belum dikenal, perangkat masuk ke kategori **Lainnya**.
- Jika menambah vendor baru, tambahkan entri di `VENDORS` pada
  `portal/server.js`, lalu rebuild image portal.
- Portal **tidak** menggantikan UI GenieACS; tautan "UI GenieACS" di header
  menuju antarmuka standar.
