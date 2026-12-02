# Operasional — lintasjbACS

Panduan menjalankan, merawat, dan memulihkan stack di VPS.

---

## 1. Instalasi Docker di VPS

Ubuntu/Debian:

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
sudo systemctl enable --now docker
```

Pastikan:

```bash
docker --version
docker compose version
```

---

## 2. Deploy pertama kali

```bash
sudo mkdir -p /opt/lintasjbACS
sudo chown "$USER":"$USER" /opt/lintasjbACS
# salin proyek ke /opt/lintasjbACS
cd /opt/lintasjbACS

./scripts/generate-env.sh
./scripts/deploy.sh
```

`generate-env.sh` akan:

- Menanyakan domain dan email Let's Encrypt.
- Membuat password acak untuk MongoDB, admin, NBI, dan JWT.
- Menulis `.env` dengan permission `600`.

Setelah selesai, cek:

```bash
./scripts/healthcheck.sh
docker compose ps
docker compose logs seed
```

Semua service harus `healthy`; `seed` harus `Exited (0)`.

---

## 3. Perintah harian

| Perintah | Fungsi |
| --- | --- |
| `docker compose ps` | Status container |
| `docker compose logs -f genieacs-cwmp` | Log CWMP real-time |
| `./scripts/logs.sh nginx 200` | Log Nginx |
| `./scripts/healthcheck.sh` | Cek endpoint & container |
| `./scripts/deploy.sh` | Build + start |
| `docker compose restart genieacs-ui` | Restart satu service — **setelah itu reload Nginx** (lihat catatan di bawah) |
| `docker compose down` | Hentikan stack (data tetap) |
| `docker compose down -v` | **Hapus data** (hati-hati) |

Semua log juga tersedia lewat `docker compose logs`. Driver `json-file`
dibatasi 20 MB × 5 file per container agar disk tidak penuh.

> **Penting:** Nginx container me-resolve nama `genieacs-ui`, `genieacs-cwmp`,
> `genieacs-fs`, dan `genieacs-nbi` saat process start. Jika Anda me-restart
> salah satu service itu saja, IP-nya bisa berubah dan Nginx masih memakai IP
> lama sehingga UI/FS/API mengembalikan **502 Bad Gateway**. Segera reload:
>
> ```bash
> docker compose exec nginx nginx -s reload
> ```
>
> `docker compose up -d --force-recreate` dan `./scripts/update.sh` sudah
> melakukan ini otomatis.

---

## 4. Update

```bash
./scripts/update.sh
```

Skrip akan:

1. Backup database.
2. Menarik image dasar terbaru.
3. Build ulang image aplikasi.
4. Recreate container.
5. Membersihkan image lama.

Untuk mengganti versi GenieACS, ubah `GENIEACS_VERSION` di `.env` lalu jalankan
`./scripts/update.sh`.

---

## 5. Backup

```bash
./scripts/backup.sh
```

Hasil: `data/backups/lintasjbacs-YYYYmmdd-HHMMSS.tar.gz` yang berisi:

- `db.archive.gz` — dump MongoDB (semua koleksi).
- `certs/` — sertifikat TLS (bila ada).
- `INFO.txt` — metadata.

Skrip menyimpan 14 backup terakhir. Jadwalkan lewat cron:

```cron
# /etc/cron.d/lintasjbacs-backup
0 2 * * * root /opt/lintasjbACS/scripts/backup.sh >> /var/log/lintasjbacs-backup.log 2>&1
```

Salin backup ke lokasi lain (S3, rsync, dsb.) — backup di VPS yang sama tidak
melindungi dari kehilangan server.

---

## 6. Restore

```bash
./scripts/restore.sh data/backups/lintasjbacs-20260101-020000.tar.gz
```

Skrip akan:

1. Meminta konfirmasi.
2. Menghentikan service GenieACS.
3. `mongorestore --drop`.
4. Memulihkan sertifikat bila ada.
5. Menjalankan kembali stack.

Setelah restore, cek UI dan login. Jika sertifikat dipulihkan, reload Nginx.

---

## 7. Sertifikat TLS

### Self-signed (default)

Dibuat otomatis saat container Nginx pertama kali start, berlaku 825 hari.

### Let's Encrypt

Prasyarat: DNS A/AAAA domain mengarah ke VPS, port 80 terbuka,
`LETSENCRYPT_EMAIL` terisi.

```bash
./scripts/ssl.sh
```

Perpanjangan otomatis:

```cron
# /etc/cron.d/lintasjbacs-ssl
0 3 * * * root /opt/lintasjbACS/scripts/ssl-renew.sh >> /var/log/lintasjbacs-ssl.log 2>&1
```

Sertifikat disalin ke `data/certs/` (bind mount Nginx), lalu Nginx di-reload.

> Jika memakai Cloudflare proxy, pastikan mode SSL sesuai (Full/Full Strict)
> dan port 80 tidak diblokir untuk ACME.

---

## 8. Kesehatan dan monitoring

Endpoint tanpa autentikasi:

| Endpoint | Isi |
| --- | --- |
| `GET /healthz` | `ok` (HTTP dan HTTPS) |
| `GET /status` | `OK` dari UI |

Monitoring eksternal sederhana:

```bash
curl -fsS https://acs.example.com/healthz
curl -fsS https://acs.example.com/status
```

Yang perlu dipantau:

- Container restart / unhealthy.
- Disk `data/` dan volume MongoDB.
- Jumlah perangkat online (grafik Overview).
- Fault menumpuk di UI **Faults**.
- Task gagal (NBI `/tasks/?query={"state":"fault"}`).
- Log error CWMP.

Untuk integrasi Loki/ELK, set `GENIEACS_LOG_FORMAT=json` lalu kirim log
container dengan driver logging yang sesuai.

---

## 9. Perawatan MongoDB

Cek ukuran database:

```bash
docker compose exec mongo mongosh \
  "mongodb://$MONGO_ROOT_USER:$MONGO_ROOT_PASSWORD@127.0.0.1:27017/genieacs?authSource=admin" \
  --quiet --eval 'db.stats()'
```

Koleksi besar biasanya `devices`, `tasks`, `faults`, dan `files`.

Hapus perangkat yang sudah lama tidak inform:

```bash
# Contoh: perangkat tidak inform > 90 hari
docker compose exec mongo mongosh \
  "mongodb://$MONGO_ROOT_USER:$MONGO_ROOT_PASSWORD@127.0.0.1:27017/genieacs?authSource=admin" \
  --quiet --eval '
    const cutoff = new Date(Date.now() - 90*24*3600*1000);
    printjson(db.devices.deleteMany({ _lastInform: { $lt: cutoff } }));
  '
```

Hapus task/fault lama:

```bash
docker compose exec mongo mongosh ... --eval '
  const cutoff = new Date(Date.now() - 30*24*3600*1000);
  printjson(db.tasks.deleteMany({ timestamp: { $lt: cutoff } }));
  printjson(db.faults.deleteMany({ timestamp: { $lt: cutoff } }));
'
```

> Selalu backup sebelum operasi massal.

Jika disk penuh karena file firmware, hapus file lama melalui UI **Files** atau:

```bash
./tools/nbi.sh raw DELETE /files/nama-file.bin
```

---

## 10. Scaling

- **Worker proses**: `GENIEACS_*_WORKER_PROCESSES=0` berarti otomatis
  mengikuti CPU (minimal 2). Untuk VPS 8 vCPU, biarkan otomatis.
- **MongoDB cache**: naikkan `MONGO_CACHE_GB` bila RAM mencukupi.
- **Banyak CPE**: naikkan `GENIEACS_MAX_CONCURRENT_REQUESTS`, tetapi pantau
  CPU dan MongoDB.
- **File firmware besar**: `client_max_body_size` Nginx 512 MB; sesuaikan bila
  perlu.
- **UI lambat**: kurangi jumlah kolom `ui.index` atau jumlah perangkat per
  halaman.

Stack ini single-node. Untuk skala besar, pisahkan MongoDB ke server sendiri
dan jalankan beberapa instance GenieACS di belakang load balancer (perhatikan
lalu lintas CWMP yang stateful per sesi).

---

## 11. Mengganti domain

1. Ubah `ACS_DOMAIN`, `ACS_PUBLIC_URL`, `PUBLIC_UI_URL`, `PUBLIC_FS_URL` di
   `.env`.
2. Terbitkan sertifikat baru: `./scripts/ssl.sh`.
3. `docker compose up -d`.
4. Perbarui ACS URL pada CPE (atau biarkan preset `bootstrap`/`default`
   memperbaruinya pada sesi berikutnya).

---

## 12. Reset password admin

Cara aman: set `SEED_FORCE_USERS=true` dan `ADMIN_PASSWORD` baru di `.env`, lalu
jalankan ulang seed:

```bash
docker compose run --rm -e SEED_FORCE_USERS=true seed
docker compose restart genieacs-ui
```

Setelah berhasil, kembalikan `SEED_FORCE_USERS=false`.

---

## 13. Migrasi ke VPS baru

1. Di VPS lama: `./scripts/backup.sh`, lalu salin file backup + `.env`.
2. Di VPS baru: salin proyek dan `.env`.
3. `docker compose up -d --build` (tanpa restore dulu) untuk menyiapkan volume.
4. `./scripts/restore.sh <file-backup>`.
5. Arahkan DNS ke IP baru, lalu `./scripts/ssl.sh` bila perlu.

Pastikan `.env` memiliki `MONGO_*_PASSWORD` yang sama dengan backup agar user
MongoDB cocok. Jika tidak, restore data tetapi buat ulang user aplikasi.

---

## 14. Catatan seed

- Seed berjalan otomatis setiap `docker compose up` (service `seed`).
- Default `SEED_OVERWRITE=false`: data yang sudah ada **tidak** ditimpa.
- `SEED_OVERWRITE=true`: preset/provision/vparam/UI config ditimpa dari file.
- `SEED_FORCE_USERS=true`: password akun seed di-reset setiap seed berjalan.
  Jangan biarkan `true` secara permanen.
- Setelah mengubah file di `seed/data/`, jalankan:

```bash
docker compose run --rm -e SEED_OVERWRITE=true seed
docker compose restart genieacs-cwmp genieacs-nbi genieacs-fs genieacs-ui
```

---

## 15. Troubleshooting cepat

Lihat [TROUBLESHOOTING.md](TROUBLESHOOTING.md). Perintah awal yang berguna:

```bash
docker compose ps
docker compose logs --tail=100 nginx
docker compose logs --tail=100 genieacs-cwmp
docker compose exec mongo mongosh --eval 'db.adminCommand({ping:1})'
```
