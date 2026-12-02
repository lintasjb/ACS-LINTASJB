# Northbound Interface (NBI) — lintasjbACS

NBI adalah REST API GenieACS untuk mengelola perangkat, task, preset,
provision, dan file tanpa membuka UI.

> **Penting:** NBI GenieACS **tidak memiliki autentikasi bawaan**. Stack ini
> membatasi akses dengan dua lapis:
>
> 1. Port host `7557` hanya di-bind ke `127.0.0.1` (default).
> 2. Endpoint publik `/nbi/` di Nginx dilindungi Basic Auth + allow-list CIDR,
>    dan **non-aktif** kecuali `ENABLE_NBI_PUBLIC=true`.

---

## 1. Basis URL

| Mode | URL | Keterangan |
| --- | --- | --- |
| Lokal di VPS | `http://127.0.0.1:7557` | Default, paling aman |
| Publik via Nginx | `https://<domain>/nbi` | Perlu `ENABLE_NBI_PUBLIC=true` |

Semua contoh di bawah memakai `$NBI`:

```bash
NBI="http://127.0.0.1:7557"
```

Untuk `/nbi/` publik:

```bash
NBI="https://acs.example.com/nbi"
curl -u lintasjb:password "$NBI/devices/"
```

---

## 2. Endpoint utama

| Method | Path | Fungsi |
| --- | --- | --- |
| `GET` | `/devices/?query=<mongo-query>&projection=<fields>` | Cari perangkat |
| `GET` | `/devices/<device_id>/` | Detail satu perangkat |
| `DELETE` | `/devices/<device_id>` | Hapus perangkat |
| `GET` | `/tasks/?query=<mongo-query>` | Daftar task |
| `POST` | `/tasks/<task_id>/retry` | Ulangi task gagal |
| `DELETE` | `/tasks/<task_id>` | Hapus task |
| `POST` | `/devices/<device_id>/tasks?[connection_request]` | Kirim task |
| `POST` | `/devices/<device_id>/tags/<tag>` | Tambah tag |
| `DELETE` | `/devices/<device_id>/tags/<tag>` | Hapus tag |
| `GET` | `/faults/?query=<mongo-query>` | Daftar fault |
| `DELETE` | `/faults/<device_id>:<channel>` | Hapus fault |
| `GET` | `/presets/` | Daftar preset |
| `PUT` | `/presets/<nama>` | Buat/ubah preset |
| `DELETE` | `/presets/<nama>` | Hapus preset |
| `GET` | `/provisions/` | Daftar provision |
| `PUT` | `/provisions/<nama>` | Buat/ubah provision (body = JS) |
| `DELETE` | `/provisions/<nama>` | Hapus provision |
| `GET` | `/files/` | Daftar file |
| `PUT` | `/files/<nama>` | Unggah file (body biner, metadata via header) |
| `DELETE` | `/files/<nama>` | Hapus file |
| `GET` | `/objects/?query=...` | Query koleksi lain |

Query memakai sintaks MongoDB. Parameter khusus URL:

- `query` — JSON query, **harus URL-encoded**.
- `projection` — daftar field dipisah koma.
- `limit`, `skip` — paginasi.
- `connection_request` — (tanpa nilai) langsung hubungi CPE.
- `timeout` — timeout connection request (ms).

---

## 3. Contoh query

### Cari semua perangkat

```bash
curl -sS "$NBI/devices/" | jq .
```

### Cari berdasarkan ID

```bash
curl -sS -G "$NBI/devices/" \
  --data-urlencode 'query={"_id":"0022A1-HG8245H-123456"}'
```

### Cari berdasarkan MAC WAN (TR-098)

```bash
curl -sS -G "$NBI/devices/" \
  --data-urlencode 'query={"InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.MACAddress":"AA:BB:CC:DD:EE:FF"}'
```

### Perangkat yang belum inform > 1 hari

```bash
curl -sS -G "$NBI/devices/" \
  --data-urlencode 'query={"_lastInform":{"$lt":"2026-01-01 00:00:00 +0000"}}'
```

### Hanya ambil beberapa parameter

```bash
curl -sS -G "$NBI/devices/" \
  --data-urlencode 'query={"_id":"0022A1-HG8245H-123456"}' \
  --data-urlencode 'projection=Device.DeviceInfo.SoftwareVersion,VirtualParameters.WANIP'
```

### Perangkat dengan tag tertentu

```bash
curl -sS -G "$NBI/devices/" \
  --data-urlencode 'query={"_tags":"lintasjbacs"}'
```

---

## 4. Task

Task dikirim ke `POST /devices/<device_id>/tasks`. Tambahkan
`?connection_request` agar CPE dihubungi segera; tanpa itu task menunggu
Inform berikutnya.

### Reboot

```bash
curl -sS -X POST "$NBI/devices/0022A1-HG8245H-123456/tasks?connection_request" \
  -H 'Content-Type: application/json' \
  -d '{"name":"reboot"}'
```

### Refresh objek

```bash
curl -sS -X POST "$NBI/devices/0022A1-HG8245H-123456/tasks?connection_request" \
  -H 'Content-Type: application/json' \
  -d '{"name":"refreshObject","objectName":"InternetGatewayDevice.DeviceInfo"}'
```

### Get parameter values

```bash
curl -sS -X POST "$NBI/devices/0022A1-HG8245H-123456/tasks?connection_request" \
  -H 'Content-Type: application/json' \
  -d '{"name":"getParameterValues","parameterNames":["Device.DeviceInfo.SoftwareVersion","Device.DeviceInfo.UpTime"]}'
```

### Set parameter values

```bash
curl -sS -X POST "$NBI/devices/0022A1-HG8245H-123456/tasks?connection_request" \
  -H 'Content-Type: application/json' \
  -d '{"name":"setParameterValues","parameterValues":[["Device.ManagementServer.PeriodicInformInterval",300,"xsd:unsignedInt"]]}'
```

Tanpa tipe juga boleh:

```json
{"name":"setParameterValues","parameterValues":[["Device.ManagementServer.PeriodicInformEnable",true]]}
```

### Tambah / hapus objek

```bash
curl -sS -X POST "$NBI/devices/<id>/tasks?connection_request" \
  -H 'Content-Type: application/json' \
  -d '{"name":"addObject","objectName":"InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection"}'

curl -sS -X POST "$NBI/devices/<id>/tasks?connection_request" \
  -H 'Content-Type: application/json' \
  -d '{"name":"deleteObject","objectName":"InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.2"}'
```

### Download firmware

Dua bentuk yang diterima:

```bash
# a) memakai nama file + tipe
curl -sS -X POST "$NBI/devices/<id>/tasks?connection_request" \
  -H 'Content-Type: application/json' \
  -d '{"name":"download","fileType":"1 Firmware Upgrade Image","fileName":"firmware.bin"}'

# b) memakai ID file
curl -sS -X POST "$NBI/devices/<id>/tasks?connection_request" \
  -H 'Content-Type: application/json' \
  -d '{"name":"download","file":"<file_id>"}'
```

### Jalankan provision

```bash
curl -sS -X POST "$NBI/devices/<id>/tasks?connection_request" \
  -H 'Content-Type: application/json' \
  -d '{"name":"provisions","provisions":[["wifi_config",["SSID-Baru","PasswordBaru123","1"]]]}'
```

### Factory reset (hati-hati)

```bash
curl -sS -X POST "$NBI/devices/<id>/tasks?connection_request" \
  -H 'Content-Type: application/json' \
  -d '{"name":"factoryReset"}'
```

---

## 5. Melihat dan mengelola task

```bash
# Semua task untuk satu perangkat
curl -sS -G "$NBI/tasks/" \
  --data-urlencode 'query={"device":"0022A1-HG8245H-123456"}' | jq .

# Retry task gagal
curl -sS -X POST "$NBI/tasks/<task_id>/retry"

# Hapus task
curl -sS -X DELETE "$NBI/tasks/<task_id>"
```

Status HTTP saat mengirim task:

- `200` — task langsung dieksekusi (connection request berhasil).
- `202` — task diantrikan sampai Inform berikutnya.

---

## 6. File / firmware

Upload:

```bash
curl -sS -X PUT "$NBI/files/firmware-v1.2.3.bin" \
  -H 'fileType: 1 Firmware Upgrade Image' \
  -H 'oui: 0022A1' \
  -H 'productClass: HG8245H' \
  -H 'version: V1.2.3' \
  --data-binary @firmware-v1.2.3.bin
```

Daftar & hapus:

```bash
curl -sS "$NBI/files/" | jq .
curl -sS -X DELETE "$NBI/files/firmware-v1.2.3.bin"
```

File akan tersedia untuk CPE melalui `PUBLIC_FS_URL`, mis.
`https://acs.example.com/fs/firmware-v1.2.3.bin`.

---

## 7. Preset dan provision via NBI

Buat preset:

```bash
curl -sS -X PUT "$NBI/presets/inform-600" \
  -H 'Content-Type: application/json' \
  -d '{
    "weight": 50,
    "channel": "default",
    "events": {},
    "precondition": "",
    "configurations": [
      {
        "type": "value",
        "name": "Device.ManagementServer.PeriodicInformInterval",
        "value": "600"
      }
    ]
  }'
```

Buat provision (body adalah JavaScript):

```bash
curl -sS -X PUT "$NBI/provisions/hello" \
  --data-binary 'log("hello from " + declare("DeviceID.ID", {value: 1}).value[0]);'
```

Lihat semua:

```bash
curl -sS "$NBI/presets/" | jq .
curl -sS "$NBI/provisions/" | jq .
```

> Perubahan preset/provision langsung terlihat setelah cache GenieACS
> di-refresh (sekitar 5 detik).

---

## 8. CLI `tools/nbi.sh`

Skrip pembantu membungkus operasi umum dan menangani URL-encoding.

```bash
./tools/nbi.sh devices
./tools/nbi.sh devices '{"_lastInform":{"$gt":"2026-01-01"}}'
./tools/nbi.sh device 0022A1-HG8245H-123456
./tools/nbi.sh tasks '{"device":"0022A1-HG8245H-123456"}'

./tools/nbi.sh reboot 0022A1-HG8245H-123456
./tools/nbi.sh refresh 0022A1-HG8245H-123456 InternetGatewayDevice.DeviceInfo
./tools/nbi.sh set 0022A1-HG8245H-123456 Device.ManagementServer.PeriodicInformInterval 300
./tools/nbi.sh provision 0022A1-HG8245H-123456 wifi_config "SSID" "Password123" "1"
./tools/nbi.sh download 0022A1-HG8245H-123456 firmware.bin "1 Firmware Upgrade Image"
./tools/nbi.sh task 0022A1-HG8245H-123456 '{"name":"reboot"}'
./tools/nbi.sh tag 0022A1-HG8245H-123456 managed
./tools/nbi.sh untag 0022A1-HG8245H-123456 managed
./tools/nbi.sh delete 0022A1-HG8245H-123456
./tools/nbi.sh raw GET /devices/
```

Skrip membaca `.env` untuk `NBI_HOST_PORT` dan memakai `jq` bila tersedia.

---

## 9. Error umum

| Kode | Arti | Solusi |
| --- | --- | --- |
| `400` | Body/query tidak valid | Pastikan JSON valid dan query di-URL-encode |
| `401` | Basic Auth gagal (via `/nbi/`) | Cek `NBI_USER` / `NBI_PASSWORD` |
| `403` | IP tidak diizinkan | Cek `NBI_ALLOW_CIDR` / `ENABLE_NBI_PUBLIC` |
| `404` | Device/task tidak ditemukan | Cek ID (perhatikan encoding) |
| `500` | Task tidak valid | Cek nama task dan properti wajib |
| `202` | Task diantrikan | CPE belum bisa dihubungi; tunggu Inform |

Jika connection request gagal, periksa:

- CPE dapat dijangkau dari VPS (NAT/firewall).
- `ConnectionRequestURL`, username, dan password di perangkat benar.
- Task tetap diantrikan dan akan dijalankan pada Inform berikutnya.
