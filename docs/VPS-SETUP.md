# Panduan VPS — dari nol sampai lintasjbACS berjalan

Panduan ini untuk VPS **Ubuntu 22.04/24.04** atau **Debian 12** yang **belum terpasang Docker**.

---

## 1. Yang perlu disiapkan

- VPS dengan akses **root** (atau user sudo).
- Minimal 2 vCPU / 2 GB RAM / 20 GB disk.
- Domain/subdomain yang akan dipakai, mis. `acs.contoh.id`.
- Akses ke DNS untuk membuat record **A** (IPv4) / **AAAA** (IPv6) ke IP VPS.
- Port terbuka di VPS/cloud firewall: `22`, `80`, `443`, `7547`.

> Jika belum punya domain, pakai IP VPS untuk sementara. UI akan memakai
> sertifikat self-signed dan CWMP tetap bisa dipakai lewat IP.

---

## 2. Salin proyek ke VPS

Dari PowerShell di komputer Anda, masuk ke folder proyek:

```powershell
cd "C:\Users\ThinkPad\Documents\project lintasjbACS"

# Upload seluruh folder (ganti IP dan port SSH VPS)
scp -P 20175 -r . root@IP_VPS:/opt/lintasjbACS
```

Lalu di VPS, hapus konfigurasi uji lokal agar tidak terpakai:

```bash
rm -f /opt/lintasjbACS/.env
rm -rf /opt/lintasjbACS/data
```

> Hindari `tar --exclude='./data'` — pada sebagian implementasi `tar`, pola itu
> juga mengecualikan `seed/data` sehingga seeder gagal dengan
> `Cannot find module './data/presets'`.

---

## 3. Jalankan bootstrap (satu perintah)

Masuk ke VPS:

```bash
ssh root@IP_VPS
cd /opt/lintasjbACS
```

Jalankan:

```bash
ACS_DOMAIN=acs.contoh.id \
LETSENCRYPT_EMAIL=admin@contoh.id \
SETUP_FIREWALL=true \
bash scripts/vps-bootstrap.sh
```

Skrip ini akan:

1. Install Docker Engine, containerd, Buildx, dan Compose plugin dari repo resmi Docker.
2. Mengaktifkan service Docker.
3. (Opsional, `SETUP_FIREWALL=true`) Mengatur UFW: SSH, 80, 443, 7547.
4. Membuat `.env` dengan password acak untuk MongoDB, admin, NBI, dan JWT.
5. Build image, menjalankan seluruh stack, lalu healthcheck.

Simpan kredensial yang ditampilkan di akhir proses. File `.env` berisi semua rahasia.

> **Penting:** jalankan DNS A/AAAA ke IP VPS **sebelum** `scripts/ssl.sh`.
> Untuk CWMP, CPE hanya perlu IP/domain dan port 7547, tidak perlu sertifikat.

---

## 4. Verifikasi

```bash
cd /opt/lintasjbACS
./scripts/healthcheck.sh
docker compose ps
```

Yang diharapkan:

- Semua service `healthy`, `seed` `Exited (0)`.
- `https://<domain>/status` → `OK`.
- `https://<domain>/healthz` → `ok`.
- `http://<IP-VPS>:7547/healthz` → `ok` (405 pada `/` itu normal; CWMP menerima POST).
- `http://127.0.0.1:7557/devices/` → `200` (diakses dari dalam VPS).

Login UI memakai `ADMIN_USER` / `ADMIN_PASSWORD` dari `.env`.

---

## 5. Sertifikat HTTPS tepercaya (Let's Encrypt)

Saat pertama kali, Nginx membuat sertifikat self-signed. Untuk sertifikat asli:

```bash
# Pastikan DNS sudah mengarah ke VPS dan port 80 terbuka
./scripts/ssl.sh
```

Perpanjangan otomatis:

```bash
cat >/etc/cron.d/lintasjbacs-ssl <<'EOF'
0 3 * * * root /opt/lintasjbACS/scripts/ssl-renew.sh >> /var/log/lintasjbacs-ssl.log 2>&1
EOF
```

---

## 6. Atur CPE / ONT / router

| Parameter | Nilai |
| --- | --- |
| ACS URL | `http://<domain-atau-IP>:7547/` |
| Periodic Inform Enable | `1` / `true` |
| Periodic Inform Interval | `300` |
| Connection Request Username | diisi otomatis oleh provision |
| Connection Request Password | diisi otomatis oleh provision |

Setelah CPE melakukan Inform, perangkat muncul di menu **Devices**. Cek juga:

```bash
curl -s http://127.0.0.1:7557/devices/ | jq '.[]._id'
docker compose logs -f genieacs-cwmp
```

---

## 7. Operasional harian

```bash
./scripts/backup.sh                      # backup DB + sertifikat
./scripts/restore.sh <file-backup>       # restore
./scripts/update.sh                      # update image + backup dulu
./scripts/logs.sh nginx 200              # log
docker compose restart genieacs-ui       # restart service
```

Jadwalkan backup:

```bash
cat >/etc/cron.d/lintasjbacs-backup <<'EOF'
0 2 * * * root /opt/lintasjbACS/scripts/backup.sh >> /var/log/lintasjbacs-backup.log 2>&1
EOF
```

Rahasia harus tetap aman:

```bash
chmod 600 /opt/lintasjbACS/.env
```

---

## 8. Instal manual (tanpa skrip bootstrap)

Kalau ingin langkah demi langkah:

```bash
apt-get update
apt-get install -y ca-certificates curl gnupg
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
chmod a+r /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker

cd /opt/lintasjbACS
ACS_DOMAIN=acs.contoh.id bash scripts/generate-env.sh
./scripts/deploy.sh
```

Untuk Debian, ganti `ubuntu` menjadi `debian` pada URL repo.

---

## 9. Masalah umum di VPS

| Gejala | Solusi |
| --- | --- |
| `docker: command not found` | Jalankan ulang bootstrap sebagai root |
| `permission denied` saat `docker compose` | `usermod -aG docker $USER`, lalu logout/login |
| Port 80/443 dipakai | `ss -ltnp \| grep -E ':(80\|443)\b'` lalu hentikan proses pemakai |
| UI 502 | `docker compose logs nginx` dan `docker compose logs genieacs-ui` |
| CPE tidak muncul | Cek firewall 7547 dan ACS URL di perangkat |
| Sertifikat browser tidak tepercaya | Jalankan `./scripts/ssl.sh` dengan domain valid |
| `SELinux/AppArmor` menolak | Umumnya tidak terjadi di Ubuntu/Debian standar |

Dokumentasi lanjutan: [OPERATIONS.md](OPERATIONS.md), [SECURITY.md](SECURITY.md),
[TROUBLESHOOTING.md](TROUBLESHOOTING.md).

---

## 10. Kalau ingin saya yang menjalankan remotely

Saya bisa melakukan instalasi dan deploy lewat SSH jika Anda berikan:

- IP/host VPS dan port SSH (bila bukan 22),
- username (mis. `root`),
- metode login (private key atau password),
- domain yang akan dipakai.

Saya akan menjalankan bootstrap di atas, verifikasi endpoint, lalu melaporkan hasilnya.
Untuk keamanan, putar password/kredensial setelah selesai jika Anda membagikannya di chat.
