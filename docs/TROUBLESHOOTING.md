# Troubleshooting — lintasjbACS

Kumpulan masalah umum dan cara mendiagnosisnya.

---

## 1. Perintah diagnosa awal

```bash
# Status & kesehatan container
docker compose ps -a
./scripts/healthcheck.sh

# Log per service
docker compose logs --tail=200 nginx
docker compose logs --tail=200 genieacs-cwmp
docker compose logs --tail=200 genieacs-nbi
docker compose logs --tail=200 genieacs-fs
docker compose logs --tail=200 genieacs-ui
docker compose logs seed

# Resource
docker stats --no-stream
df -h
free -m
```

Jika container restart terus, cek `docker compose logs <service>` untuk error
pertama, bukan hanya log terakhir.

---

## 2. UI tidak bisa dibuka / 502 Bad Gateway

**Gejala:** `https://domain` menampilkan 502/504 atau koneksi ditolak.

1. Pastikan `genieacs-ui` healthy:

```bash
docker compose ps genieacs-ui
docker compose logs --tail=50 genieacs-ui
```

2. Cek Nginx:

```bash
docker compose logs --tail=100 nginx
```

3. Uji dari dalam VPS:

```bash
curl -k -sI https://127.0.0.1/
curl -s http://127.0.0.1:80/healthz
```

4. Penyebab umum:
   - UI crash karena dokumen `config` tidak valid (lihat bagian 5).
   - Port 443/80 sudah dipakai proses lain:

```bash
sudo ss -ltnp | grep -E ':(80|443|7547)\b'
```

   - Container Nginx gagal start karena template/env salah:

```bash
docker compose logs nginx | grep -i error
```

5. Jika memakai domain, pastikan DNS mengarah ke VPS dan tidak ada proxy yang
   salah konfigurasi.

---

## 3. Login gagal / lupa password

**Gejala:** “Incorrect username or password”.

1. Pastikan akun ada di database:

```bash
docker compose exec mongo mongosh \
  "mongodb://$MONGO_ROOT_USER:$MONGO_ROOT_PASSWORD@127.0.0.1:27017/genieacs?authSource=admin" \
  --quiet --eval 'db.users.find({}, {username:1, roles:1}).toArray()'
```

2. Reset password:

```bash
# set ADMIN_PASSWORD baru di .env, lalu:
docker compose run --rm -e SEED_FORCE_USERS=true seed
docker compose restart genieacs-ui
```

3. Penyebab umum:
   - `ADMIN_PASSWORD` mengandung karakter yang tidak di-escape saat mengedit
     `.env` (gunakan tanda kutip bila perlu).
   - Seed tidak pernah berjalan sukses (cek `docker compose logs seed`).
   - Login ke URL/port yang salah (UI vs CWMP).
   - `GENIEACS_UI_JWT_SECRET` kosong → UI menolak login dengan error 500.

---

## 4. Seed gagal

**Gejala:** container `seed` exit != 0, service lain tidak start.

```bash
docker compose logs seed
```

Penyebab umum:

| Pesan | Solusi |
| --- | --- |
| `MongoServerError: Authentication failed` | `MONGO_APP_USER/PASSWORD` tidak cocok dengan user yang dibuat saat volume pertama kali diinisialisasi |
| `ECONNREFUSED` | Mongo belum siap; tunggu healthcheck atau naikkan `WAIT_FOR_MONGO_TIMEOUT` |
| `PARSING FAILED` (di UI, bukan seed) | Ada dokumen `config` non-ekspresi; lihat bagian 5 |
| `E11000 duplicate key` | Data lama bentrok; gunakan `SEED_OVERWRITE=true` atau bersihkan koleksi terkait |

Jika password Mongo berubah setelah volume dibuat, user lama tetap ada. Pilihan:

- Kembalikan password lama di `.env`, atau
- Ubah password user lewat `mongosh`, atau
- (Hati-hati) hapus volume `mongo_data` dan deploy ulang.

---

## 5. UI crash berulang: `PARSING FAILED`

**Gejala:** log UI berisi:

```
Uncaught exception ... PARSING FAILED ... Expected: parameter
Worker died
```

Penyebab: setiap dokumen pada koleksi `config` dibaca sebagai **ekspresi**
GenieACS. Menyimpan JSON/teks biasa di `config` (mis. penanda seed) membuat
worker crash.

Perbaikan:

```bash
# Hapus dokumen config yang tidak valid (contoh)
docker compose exec mongo mongosh \
  "mongodb://$MONGO_ROOT_USER:$MONGO_ROOT_PASSWORD@127.0.0.1:27017/genieacs?authSource=admin" \
  --quiet --eval 'db.config.deleteOne({_id:"lintasjbacs.seed"})'

docker compose restart genieacs-ui
```

Seeder versi ini menyimpan penanda di koleksi `lintasjbacsMeta`, bukan
`config`, sehingga aman.

Jika muncul error ekspresi lain, cari `_id` yang disebut di log dan perbaiki
nilainya (harus ekspresi, mis. `'Teks'`, `DeviceID.SerialNumber`,
`DATE_STRING(Events.Inform)`).

---

## 6. CPE tidak muncul di UI

1. **Cek port 7547 dari luar:**

```bash
curl -v http://<IP-VPS>:7547/
```

Harus mendapat respons HTTP (bukan timeout). Jika timeout, buka firewall/cloud
security group.

2. **Cek log CWMP saat CPE melakukan Inform:**

```bash
docker compose logs -f genieacs-cwmp
```

Jika tidak ada log sama sekali, request tidak sampai ke container.

3. **Periksa ACS URL pada CPE.** Harus `http://domain:7547/` (tanpa `/cwmp`),
   dan CPE punya akses keluar ke VPS.

4. **Periksa waktu CPE.** Jika jam CPE jauh berbeda, sertifikat/TLS tidak
   relevan untuk CWMP HTTP, tetapi log dan event bisa aneh. Set NTP.

5. **Cek Nginx merusak request.** Untuk sementara, uji langsung ke container:

```bash
docker compose exec genieacs-cwmp curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:7547/
```

6. **CPE di belakang NAT ganda / ISP memblokir 7547.** Gunakan port lain
   (ubah `ACS_CWMP_PORT`) dan sesuaikan ACS URL CPE.

7. **Inform ditolak karena ACS URL tidak cocok.** Beberapa CPE membandingkan
   URL persis. Pastikan trailing slash dan skema (`http`) benar.

---

## 7. Connection request gagal

**Gejala:** task tetap `202` dan tidak dieksekusi; UI “Connection request
failed”.

Penyebab:

- CPE tidak dapat dijangkau dari VPS (CGNAT, firewall CPE, port tertutup).
- `ConnectionRequestURL` di perangkat salah/berubah.
- Username/password connection request tidak cocok.

Tindakan:

```bash
# Lihat URL & kredensial yang tercatat
./tools/nbi.sh device <device_id> \
  'Device.ManagementServer.ConnectionRequestURL,Device.ManagementServer.ConnectionRequestUsername'
```

- Pastikan preset `connection-request` berjalan (event BOOTSTRAP/BOOT).
- Untuk perangkat baru, tunggu Inform berikutnya; task akan dijalankan.
- Uji manual dari VPS:

```bash
curl -v "http://<IP-CPE>:<port>/path"
```

Jika CPE memakai Basic Auth pada connection request, set
`GENIEACS_CONNECTION_REQUEST_ALLOW_BASIC_AUTH=true` hanya bila diperlukan.

### Banner merah "Device is offline" padahal status "Online now"

Banner ini **bukan** berarti perangkat sedang offline. Banner muncul ketika
tombol **Summon** (connection request) ditekan dan ACS gagal menghubungi alamat
yang dilaporkan perangkat, misalnya:

```
ConnectionRequestURL = http://10.75.75.65:7547/<token>
```

Alamat `10.x.x.x` adalah IP privat/CGNAT, sehingga tidak bisa dijangkau dari
VPS. Status hijau **“Online now”** tetap benar karena perangkat rutin mengirim
Inform.

Tindakan:

- Cukup **refresh halaman** — banner adalah state UI dari Summon yang gagal.
- Jangan pakai **Summon** untuk perangkat CGNAT; task tetap akan dijalankan
  otomatis pada Inform berikutnya (default 5 menit).
- Jika Summon wajib berfungsi, minta ISP menyediakan `ConnectionRequestURL`
  yang bisa dijangkau publik (port forwarding) atau letakkan ACS di jaringan
  yang sama/VPN dengan perangkat.

### Fault `Invalid virtual parameter value attribute`

Fault ini muncul bila sebuah virtual parameter mengembalikan tipe nilai yang
tidak dikenal GenieACS. Tipe yang didukung: `xsd:int`, `xsd:unsignedInt`,
`xsd:boolean`, `xsd:string`, `xsd:dateTime`, `xsd:base64`, `xsd:hexBinary`.
**`xsd:unsignedLong` tidak didukung** — simpan angka besar sebagai
`xsd:string`:

```js
return { writable: false, value: [String(n), "xsd:string"] };
```

Setelah mengubah `seed/data/virtual-parameters.js`, **build ulang image** agar
file ikut masuk ke container:

```bash
docker compose build genieacs-ui seed
docker compose run --rm -e SEED_OVERWRITE=true seed
docker compose up -d --force-recreate
docker compose exec nginx nginx -s reload
```


---

## 8. Download firmware gagal

1. Pastikan `PUBLIC_FS_URL` benar dan **berakhiran slash**:

```dotenv
PUBLIC_FS_URL=https://acs.example.com/fs/
```

2. Uji dari VPS dan dari jaringan CPE:

```bash
curl -I https://acs.example.com/fs/firmware.bin
```

3. Cek file ada di NBI:

```bash
./tools/nbi.sh raw GET /files/
```

4. Cek log FS dan CWMP:

```bash
docker compose logs --tail=100 genieacs-fs
docker compose logs --tail=100 genieacs-cwmp | grep -i download
```

5. Penyebab umum:
   - CPE tidak bisa resolve/akses domain (DNS/firewall).
   - Sertifikat HTTPS tidak tepercaya di CPE (gunakan HTTP untuk `/fs/` bila
     perangkat tidak mendukung CA kustom, atau pasang CA yang benar).
   - Nama file pada task tidak sama dengan nama file yang diunggah.
   - `fileType` tidak cocok dengan yang diharapkan CPE.

6. Untuk CPE lama, pertimbangkan menyajikan `/fs/` lewat HTTP (port 80)
   terpisah, dengan risiko keamanan yang lebih tinggi.

---

## 9. Fault 9005 / 9003 / 9007 pada perangkat

| Fault | Arti | Tindakan |
| --- | --- | --- |
| `9005` | Parameter tidak valid | Perangkat tidak mendukung path (mis. TR-181 pada perangkat TR-098). Periksa data model; gunakan path yang sesuai |
| `9003` | Parameter read-only | Jangan set parameter tersebut |
| `9007` | Invalid parameter value | Cek tipe/nilai (boolean, unsignedInt, string) |
| `9001` | Request denied | CPE menolak (kebijakan/lock) |
| `9002` | Internal error CPE | Coba ulang; cek firmware CPE |

Abaikan/ hapus fault lama:

```bash
./tools/nbi.sh raw DELETE /faults/<device_id>:<channel>
```

Provision yang disertakan sudah membatasi set ke data model yang terdeteksi,
tetapi perangkat dengan implementasi tidak standar tetap bisa menghasilkan
fault. Sesuaikan path di `seed/data/provisions/*.js` bila perlu.

---

## 10. NBI 401/403/404

| Kode | Penyebab | Solusi |
| --- | --- | --- |
| `401` | Basic Auth salah | Cek `NBI_USER`/`NBI_PASSWORD`; password di-hash ulang saat Nginx start |
| `403` | `ENABLE_NBI_PUBLIC=false` atau IP tidak di allow-list | Set `ENABLE_NBI_PUBLIC=true`, atur `NBI_ALLOW_CIDR`, recreate Nginx |
| `404` | Path/ID salah | NBI memakai trailing slash pada koleksi: `/devices/` |
| `000` | Tidak bisa konek | NBI bind ke `127.0.0.1`; akses dari VPS atau SSH tunnel |

Tes lokal:

```bash
curl -sS http://127.0.0.1:7557/devices/
```

Tes publik:

```bash
curl -u lintasjb:password https://domain/nbi/devices/
```

---

## 11. Nginx tidak start / template error

```bash
docker compose logs nginx
```

Penyebab umum:

- `ACS_DOMAIN` kosong → `server_name` tidak valid (sebenarnya tetap jalan,
  tetapi periksa).
- Port host sudah dipakai.
- Sertifikat tidak ada dan entrypoint gagal membuat self-signed (openssl
  hilang—tidak mungkin di image, tetapi cek permission volume `data/certs`).
- Volume `data/certs` tidak writable oleh user container.

Perbaikan permission:

```bash
mkdir -p data/certs data/certbot/www
sudo chown -R 101:101 data/certs   # uid nginx di image alpine
```

Biasanya entrypoint berjalan sebagai root dan tidak perlu ini; gunakan hanya
bila muncul error permission.

---

## 12. Let's Encrypt gagal

| Pesan | Solusi |
| --- | --- |
| `DNS problem` | A/AAAA belum mengarah ke VPS atau propagasi belum selesai |
| `Connection refused` / timeout | Port 80 tertutup / firewall |
| `unauthorized` | Domain/IP salah, atau ada proxy yang menangani ACME |
| `too many requests` | Tunggu, gunakan staging untuk uji |

Uji tanpa limit:

```bash
docker run --rm -v "$PWD/data/certbot/conf:/etc/letsencrypt" \
  -v "$PWD/data/certbot/www:/var/www/certbot" \
  certbot/certbot certonly --webroot -w /var/www/certbot \
  -d domain --email email --agree-tos --dry-run
```

Pastikan `/.well-known/acme-challenge/` dapat diakses lewat HTTP.

---

## 13. Branding tidak berubah

- Pastikan mengakses lewat Nginx (`https://domain`), bukan `:3000`.
- Hard refresh (Ctrl+Shift+R) / jendela privat.
- Cek respons HTML:

```bash
curl -k -s https://localhost/ | grep -E 'lintasjbACS|branding'
```

- Cek aset:

```bash
curl -k -sI https://localhost/branding/branding.css
```

- Jika `sub_filter` tidak bekerja, pastikan UI tidak mengirim gzip
  (`proxy_set_header Accept-Encoding ""` ada di template).
- Setelah mengubah file branding, build ulang image Nginx:

```bash
docker compose build nginx && docker compose up -d nginx
```

---

## 14. Container unhealthy

| Service | Healthcheck | Jika gagal |
| --- | --- | --- |
| `mongo` | `ping` dengan auth | Cek password/root user, volume, RAM |
| `genieacs-cwmp` | HTTP ke `127.0.0.1:7547/` | Cek log, port, Mongo |
| `genieacs-nbi` | `GET /devices/` | Cek log, Mongo |
| `genieacs-fs` | HTTP ke `127.0.0.1:7567/` | Cek log |
| `genieacs-ui` | `GET /status` berisi `OK` | Cek crash config, JWT secret |
| `nginx` | `GET /healthz` | Cek template, cert, dependency |

Naikkan `start_period`/`retries` bila VPS lambat, atau periksa resource.

---

## 15. Disk penuh

```bash
df -h
du -sh data/* | sort -h
docker system df
```

Pembersihan aman:

```bash
# Hapus image/container/network tak terpakai (bukan volume)
docker system prune -f

# Hapus build cache
docker builder prune -f

# Backup lama (skrip menyimpan 14 terakhir; hapus manual bila perlu)
ls -lh data/backups/
```

Jangan hapus `mongo_data` kecuali Anda siap kehilangan data.

---

## 16. Waktu/timezone salah

- Set `TZ=Asia/Jakarta` di `.env`, lalu recreate container.
- UI menampilkan waktu sesuai timezone browser/GenieACS.
- Untuk CPE, atur `DEFAULT_TIMEZONE` dan `DEFAULT_NTP` agar provision
  menyesuaikan perangkat.

---

## 17. Mengumpulkan diagnostik untuk bantuan

```bash
{
  echo "== date =="; date -Is
  echo "== compose =="; docker compose ps -a
  echo "== version =="; docker compose version; docker --version
  echo "== disk =="; df -h
  echo "== mem =="; free -m
  echo "== nginx =="; docker compose logs --tail=120 nginx 2>&1
  echo "== cwmp =="; docker compose logs --tail=120 genieacs-cwmp 2>&1
  echo "== ui =="; docker compose logs --tail=120 genieacs-ui 2>&1
  echo "== seed =="; docker compose logs --tail=80 seed 2>&1
} > /tmp/lintasjbacs-diag.txt

# Sensor rahasia sebelum dibagikan!
grep -viE 'password|secret|token|authorization' /tmp/lintasjbacs-diag.txt > /tmp/lintasjbacs-diag-safe.txt
```

Sertakan juga:

- Versi GenieACS (`GENIEACS_VERSION`).
- Model/firmware CPE yang bermasalah.
- Waktu kejadian dan device ID (boleh disamarkan).
- Perubahan terakhir pada `.env`/preset.
