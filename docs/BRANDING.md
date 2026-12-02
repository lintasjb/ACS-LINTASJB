# Branding — lintasjbACS

Branding diterapkan **tanpa membangun ulang UI GenieACS**. Nginx menyisipkan
aset dan CSS saat merespons HTML UI.

---

## 1. Cara kerja

Saat container Nginx start, `docker/nginx/lintasjbacs-entrypoint.sh`:

1. Membuat sertifikat TLS bila belum ada.
2. Menyalin `logo.svg`, `favicon.svg`, dan `branding.js` ke
   `/usr/share/nginx/html/branding/`.
3. Merender `branding.css.template` → `branding.css` memakai variabel `.env`.
4. Menulis `config.js` berisi `window.LINTASJB_BRAND = { name, tagline }`.
5. Menyiapkan Basic Auth dan allow-list NBI.

Lalu Nginx `default.conf.template` memakai `sub_filter` pada respons UI:

| Yang diganti | Menjadi |
| --- | --- |
| `<title>GenieACS</title>` | `<title>lintasjbACS</title>` |
| `GenieACS UI requires JavaScript` | `lintasjbACS UI requires JavaScript` |
| `</head>` | `</head>` + favicon SVG + `branding.css` + `config.js` + `branding.js` |

Aset bawaan UI yang ber-hash juga dialihkan:

- `/logo-<hash>.svg` → logo lintasjbACS.
- `/favicon-<hash>.png` → favicon lintasjbACS.
- `/favicon.png` → favicon lintasjbACS.

Karena nama aset UI berubah antar versi, pola regex dipakai agar tetap bekerja.

> `sub_filter` hanya bekerja bila respons tidak terkompresi. Nginx mengirim
> `Accept-Encoding: ""` ke UI dan hanya memfilter `text/html`.

---

## 2. Berkas branding

| Berkas | Fungsi |
| --- | --- |
| `branding/logo.svg` | Logo header (viewBox 236×56) |
| `branding/favicon.svg` | Favicon |
| `branding/branding.css.template` | Tema CSS; variabel `${BRAND_*}` |
| `branding/branding.js` | Patch runtime: judul dokumen, alt/src logo, observer SPA |

Logo saat ini memakai teks **lintasjbACS** dengan aksen gradien biru–cyan.
Anda dapat menggantinya dengan SVG apa pun; pertahankan rasio sekitar 236×56
agar tidak terpotong.

---

## 3. Mengubah warna/tagline

Cukup ubah `.env`:

```dotenv
BRAND_NAME=lintasjbACS
BRAND_TAGLINE=Akses TR-069 terpadu untuk jaringan Anda
BRAND_PRIMARY=#0B63CE
BRAND_PRIMARY_DARK=#07182F
BRAND_ACCENT=#22D3EE
```

Lalu:

```bash
docker compose up -d --force-recreate nginx
```

Perubahan terlihat setelah hard refresh browser (Ctrl+Shift+R) karena CSS
di-cache 1 jam.

Variabel CSS yang tersedia:

| Variabel CSS | Sumber |
| --- | --- |
| `--color1`..`--color5` | Tema dasar GenieACS; `--color4`/`--color5` diisi brand |
| `--brand-primary` | `BRAND_PRIMARY` |
| `--brand-primary-dark` | `BRAND_PRIMARY_DARK` |
| `--brand-accent` | `BRAND_ACCENT` |

`--color1`..`--color3` diatur langsung di template untuk nuansa biru muda.
Sesuaikan di `branding/branding.css.template` bila ingin tema lain.

---

## 4. Mengubah logo/favicon

1. Ganti `branding/logo.svg` dan/atau `branding/favicon.svg`.
2. Build ulang image Nginx (file di-`COPY` ke image):

```bash
docker compose build nginx
docker compose up -d nginx
```

3. Hard refresh browser.

Tidak perlu menyentuh UI GenieACS atau aset ber-hash.

---

## 5. Menambah CSS/JS kustom

- CSS: tambahkan aturan di `branding/branding.css.template`. Gunakan variabel
  `${BRAND_*}` bila perlu, dan hindari karakter `$` lain yang tidak dimaksudkan
  untuk `envsubst` (escape atau tulis tanpa `$`).
- JS: tambahkan di `branding/branding.js`. Skrip dimuat setelah `config.js`.
- Aset baru: letakkan di `branding/`, lalu salin di entrypoint Nginx
  (`docker/nginx/lintasjbacs-entrypoint.sh`) dan build ulang.

Beberapa selector berguna:

| Selector | Elemen |
| --- | --- |
| `#header` | Header atas |
| `#header > .logo > img` | Logo |
| `#side-menu` | Menu samping |
| `#content.page-login` | Halaman login |
| `#content-wrapper` | Area konten |
| `button.primary` | Tombol utama |
| `table.table` | Tabel |

---

## 6. Verifikasi branding

```bash
# Judul dan injeksi
curl -k -s https://localhost/ | grep -E '<title>|branding|favicon'

# Aset
curl -k -sI https://localhost/branding/branding.css
curl -k -sI https://localhost/branding/logo.svg
curl -k -sI https://localhost/logo-3976e73d.svg
curl -k -sI https://localhost/favicon-96bfdbe3.png
```

Yang diharapkan:

- `<title>lintasjbACS</title>`
- `branding.css`, `config.js`, `branding.js` ada di `<head>`.
- Logo/favicon ber-hash mengembalikan `image/svg+xml` (bukan aset GenieACS).

Jika judul masih “GenieACS”:

- Pastikan request melewati Nginx (bukan langsung ke `:3000`).
- Pastikan `sub_filter` aktif dan UI tidak mengirim gzip.
- Cek `docker compose logs nginx` untuk error template.

Jika logo masih bawaan:

- Nama file logo UI mungkin berubah; regex `^/logo-...\.svg$` seharusnya tetap
  menangkapnya. Cek path dari DevTools → Network.
- Pastikan `branding.js` dimuat (blokir CSP/ekstensi browser).

---

## 7. Branding pada level GenieACS (opsional)

Nama pada UI sebagian besar berasal dari HTML/JS statis. Untuk mengganti teks
lain yang tidak tercakup `sub_filter`, opsi:

- Tambahkan aturan `sub_filter` baru di
  `docker/nginx/default.conf.template` (hanya untuk HTML).
- Patch JS aset melalui Nginx (`sub_filter_types application/javascript`) —
  lebih rapuh karena nama file ber-hash.
- Build UI GenieACS dari source (tidak diperlukan untuk stack ini).

Untuk kebutuhan branding yang lebih dalam (logo di PDF/email, dsb.), ubah
source UI GenieACS dan build image sendiri.

---

## 8. Catatan cache

- `branding.css`, logo, favicon: `Cache-Control: max-age=3600`.
- HTML UI: tidak di-cache oleh Nginx.
- Setelah perubahan, hard refresh atau buka jendela privat.
- Jika memakai CDN/Cloudflare, purge cache untuk `/branding/*` dan `/`.

---

## 9. Keamanan

- Jangan menyisipkan HTML/JS dari input pengguna ke `branding.js` atau
  `config.js`.
- `BRAND_NAME`/`BRAND_TAGLINE` dirender ke CSS/JS; hindari karakter
  `"` dan `</script>` pada nilai env. Gunakan teks biasa.
- `sub_filter` tidak boleh dipakai untuk menyisipkan konten dinamis per
  pengguna.
