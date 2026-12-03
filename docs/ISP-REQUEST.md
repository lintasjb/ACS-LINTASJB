# Permintaan ke ISP — menghilangkan CGNAT agar TR-069 penuh

## Ringkasan masalah

ONT/ONU mendapat **IP privat `10.75.75.x`** (CGNAT). Karena itu:

- ONT **bisa** menghubungi ACS (Inform berjalan, perangkat tampil online).
- ACS **tidak bisa** menghubungi ONT untuk **Connection Request / Summon**, karena
  `ConnectionRequestURL` yang dilaporkan ONT adalah alamat privat, misalnya:

```
http://10.75.75.65:7547/21fea7399332570b70dd4cbd987ad409
```

Dampaknya: reboot, ubah SSID/password WiFi, PPPoE, dan task lain harus menunggu
Inform berikutnya (maks. 5 menit) dan tombol **Summon** selalu gagal.

---

## Data teknis yang perlu disampaikan ke ISP

| Item | Nilai |
| --- | --- |
| IP publik VPS / ACS | `191.222.39.246` |
| Domain ACS | `acs.lintasjb.com` |
| CWMP URL saat ini | `http://acs.lintasjb.com/cwmp/` |
| Port CWMP | `7547/tcp` |
| IP WAN ONT (privat) | `10.75.75.65` (contoh), `10.75.75.160` (ONT lain) |
| Connection Request URL | `http://10.75.75.65:7547/<token>` |
| Connection Request username | = Device ID ONT |
| Connection Request password | nilai yang tersimpan di ACS (bisa dibaca di halaman perangkat/NBI) |
| Device ID contoh | `00259E-HG8245H5-48575443CD4293A0` |

> Token, username, dan password bisa Anda ambil dari menu **Devices → pilih ONT →
> All parameters → `InternetGatewayDevice.ManagementServer.*`**.

---

## Opsi yang diminta (pilih salah satu)

### Opsi 1 — Public IP / rute publik ke ONT (paling baik)

- Berikan IP publik (routable) pada interface manajemen WAN ONT, **atau**
- Pastikan ONT tidak berada di CGNAT untuk layanan ini.
- Izinkan **inbound TCP 7547** dari IP ACS `191.222.39.246`.

### Opsi 2 — Port forwarding statis (umumnya paling mudah)

- Forward **TCP port 7547** dari IP publik ISP ke `10.75.75.65:7547`.
- Path/token harus tetap diteruskan apa adanya (jangan diubah).
- Whitelist sumber IP `191.222.39.246` bila memungkinkan.
- Lakukan untuk setiap ONT yang dikelola (port publik berbeda per ONT bila IP publiknya sama).

### Opsi 3 — IPv6 global

- Berikan prefix IPv6 global (`/64`) pada WAN ONT.
- Pastikan ONT bisa menerima koneksi masuk di port 7547 via IPv6.
- VPS juga perlu IPv6 global (saat ini VPS belum memilikinya).

---

## Template pesan untuk ISP (copy–paste)

```
Subjek: Permintaan port forwarding / public IP untuk TR-069 ACS (port 7547)

Yth. Tim NOC/Support ISP,

Kami mengelola perangkat ONT/ONU kami menggunakan server TR-069 (ACS) sendiri
di alamat https://acs.lintasjb.com dengan IP publik 191.222.39.246.

Saat ini ONT mendapat IP privat 10.75.75.x (CGNAT). Inform dari ONT ke ACS sudah
berjalan normal, namun ACS tidak dapat melakukan Connection Request / Summon ke
ONT karena ConnectionRequestURL yang dilaporkan perangkat adalah alamat privat:

  http://10.75.75.65:7547/<token>

Mohon bantu salah satu dari berikut:

1. Berikan IP publik/routable untuk interface manajemen ONT, dan izinkan inbound
   TCP 7547 dari IP ACS 191.222.39.246; ATAU
2. Buatkan port forwarding statis TCP 7547 dari IP publik ke 10.75.75.65:7547
   untuk Device ID 00259E-HG8245H5-48575443CD4293A0 (dan perangkat lain yang
   akan kami daftarkan), dengan whitelist sumber 191.222.39.246 bila memungkinkan;
   ATAU
3. Jika tersedia, berikan IPv6 global (/64) pada WAN ONT agar koneksi balik
   ACS → ONT bisa dilakukan via IPv6.

Setelah perubahan diterapkan, mohon informasikan:
- IP/publik atau alamat IPv6 yang digunakan ONT,
- port yang dipetakan,
- apakah ada filtering yang perlu kami sesuaikan.

Tujuan kami agar perintah reboot, perubahan SSID/WiFi, PPPoE, dan pembacaan
status ONT dapat dijalankan langsung (real time) tanpa menunggu Inform berikutnya.

Atas perhatian dan bantuannya, kami ucapkan terima kasih.

Salam,
LintasJB — Admin Jaringan
```

---

## Verifikasi setelah ISP aktifkan

Dari VPS:

```bash
# Ganti <PUBLIC_IP> dan <TOKEN> dengan nilai yang diberikan ISP
curl -v --max-time 8 http://<PUBLIC_IP>:7547/<TOKEN>
```

Respons HTTP (bukan timeout) berarti ONT sudah bisa dijangkau.

Lalu di UI GenieACS:

1. Buka **Devices → pilih ONT → Summon**.
2. Pastikan tidak muncul banner merah "Device is offline".
3. Coba task **Reboot** — task harus langsung berstatus selesai, bukan mengantre.

---

## Penyesuaian di ACS setelah jalur publik tersedia

Jika ISP memberikan IP publik/forwarding, beri tahu saya untuk:

1. Mengubah `ACS_PUBLIC_URL` menjadi langsung:
   ```
   ACS_PUBLIC_URL=http://<PUBLIC_IP>:7547/
   ```
2. Seed ulang preset (`bootstrap`, `default`, `inform`) agar ONT memperbarui
   ACS URL-nya.
3. (Opsional) Melepas proxy `/cwmp/` di nginx host dan memakai langsung
   `http://acs.lintasjb.com:7547/` setelah port 7547 dibuka di firewall VPS.

---

## Catatan

- Pastikan ISP **tidak** memaksa ONT memakai ACS milik ISP. Jika ada
  auto-provisioning dari ISP, minta mereka mengecualikan perangkat ini atau
  koordinasikan ACS URL-nya.
- Bila ISP menolak, opsi terbaik tanpa mereka adalah **WireGuard/site-to-site VPN**
  dari perangkat always-on di jaringan ONT ke VPS, lalu routing `10.75.75.0/24`
  lewat tunnel.
- Sementara itu, task tetap bekerja lewat Inform berkala (default 5 menit).
