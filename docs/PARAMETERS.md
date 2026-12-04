# Referensi Parameter — lintasjbACS

Dokumen ini menjelaskan seluruh konfigurasi yang dapat diubah: variabel
lingkungan (`.env`), opsi GenieACS, preset, provision, virtual parameter, dan
katalog path TR-069.

---

## 1. Variabel `.env`

Semua variabel dimuat oleh Docker Compose. Salin `.env.example` menjadi `.env`
atau jalankan `./scripts/generate-env.sh`.

### 1.1 Umum

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `COMPOSE_PROJECT_NAME` | `lintasjbacs` | Prefix nama container/volume/network |
| `TZ` | `UTC` | Timezone container (mis. `Asia/Jakarta`) |

### 1.2 Domain & port

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `ACS_DOMAIN` | — | Domain/IP VPS untuk UI dan CWMP |
| `ACS_PUBLIC_IP` | kosong | IP publik VPS, dimasukkan ke SAN sertifikat self-signed |
| `LETSENCRYPT_EMAIL` | — | Email ACME; kosong = self-signed |
| `ACS_HTTP_PORT` | `80` | Port HTTP host (redirect + ACME) |
| `ACS_HTTPS_PORT` | `443` | Port HTTPS host |
| `ACS_CWMP_PORT` | `7547` | Port CWMP host untuk CPE |
| `NBI_HOST_BIND` | `127.0.0.1` | Alamat bind port NBI di host |
| `NBI_HOST_PORT` | `7557` | Port NBI di host |
| `ACS_PUBLIC_URL` | — | URL ACS yang dikirim ke CPE, mis. `http://acs.example.com:7547/` |
| `PUBLIC_UI_URL` | — | URL UI, dipakai untuk ringkasan/tools |
| `PUBLIC_FS_URL` | — | URL file server, **wajib** diakhiri `/`, mis. `https://acs.example.com/fs/` |

> `PUBLIC_FS_URL` menjadi `GENIEACS_FS_URL_PREFIX`. GenieACS membentuk URL
> download firmware sebagai `FS_URL_PREFIX + nama file`.

### 1.3 Branding

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `BRAND_NAME` | `LINTAS JARINGAN BERSAMA` | Nama pada judul & logo |
| `BRAND_TAGLINE` | `TR-069 Auto Configuration Server` | Teks di halaman login |
| `BRAND_PRIMARY` | `#004BA4` | Warna utama (`--color4`) |
| `BRAND_PRIMARY_DARK` | `#01284C` | Warna gelap (`--color5`) |
| `BRAND_ACCENT` | `#01AA6D` | Warna aksen (fokus input) |

### 1.4 MongoDB

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `MONGO_VERSION` | `7.0` | Tag image MongoDB |
| `MONGO_DB` | `genieacs` | Nama database |
| `MONGO_ROOT_USER` | `lintasjbroot` | User root MongoDB |
| `MONGO_ROOT_PASSWORD` | — | Password root (dibuat otomatis) |
| `MONGO_APP_USER` | `lintasjbacs` | User aplikasi (readWrite) |
| `MONGO_APP_PASSWORD` | — | Password user aplikasi |
| `MONGO_CACHE_GB` | `0.5` | `wiredTigerCacheSizeGB`; 2 GB RAM → `0.25`–`0.5`, 4 GB → `1.0` |

### 1.5 Akun UI

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `ADMIN_USER` | `admin` | Username admin |
| `ADMIN_PASSWORD` | — | Password admin |
| `OPERATOR_USER` | `operator` | Username operator |
| `OPERATOR_PASSWORD` | kosong | Kosong = akun operator tidak dibuat |
| `VIEWER_USER` | `viewer` | Username viewer |
| `VIEWER_PASSWORD` | kosong | Kosong = akun viewer tidak dibuat |
| `SEED_OVERWRITE` | `false` | `true` = timpa preset/provision/vparam/UI config saat seed |
| `SEED_FORCE_USERS` | `false` | `true` = reset password akun seed saat seed |

Hak akses yang di-seed:

| Role | Devices/Faults/Files | Presets/Provisions/Config/VParam | Permissions/Users |
| --- | --- | --- | --- |
| `admin` | admin (3) | admin (3) | admin (3) |
| `operator` | tulis (2) | baca (1) | — |
| `viewer` | baca (1) | baca (1) | — |

### 1.6 Kebijakan provisioning

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `GENIEACS_VERSION` | `1.2.16` | Versi npm `genieacs` |
| `DEFAULT_INFORM_INTERVAL` | `60` | Periodic inform (detik) yang dipaksakan |
| `DEFAULT_TIMEZONE` | kosong | `Asia/Jakarta`, `WIB-7`, dsb. Kosong = tidak diubah |
| `DEFAULT_NTP` | kosong | Daftar server NTP dipisah koma |

### 1.7 NBI publik (`/nbi/`)

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `ENABLE_NBI_PUBLIC` | `false` | `true` = izinkan `/nbi/` lewat Nginx |
| `NBI_USER` | `lintasjb` | Username Basic Auth |
| `NBI_PASSWORD` | — | Password Basic Auth |
| `NBI_ALLOW_CIDR` | kosong | Allow-list CIDR, mis. `10.0.0.0/8,192.168.0.0/16` |

### 1.8 Opsi GenieACS

Semua variabel berprefix `GENIEACS_` diteruskan ke binary GenieACS. Nama
setelah prefix sama dengan kunci konfigurasi.

| Variabel | Nilai di stack | Keterangan |
| --- | --- | --- |
| `GENIEACS_UI_JWT_SECRET` | — | **Wajib**. Secret cookie JWT UI |
| `GENIEACS_CWMP_WORKER_PROCESSES` | `0` | 0 = otomatis (min. 2) |
| `GENIEACS_NBI_WORKER_PROCESSES` | `0` | idem |
| `GENIEACS_FS_WORKER_PROCESSES` | `0` | idem |
| `GENIEACS_UI_WORKER_PROCESSES` | `0` | idem |
| `GENIEACS_SESSION_TIMEOUT` | `30` | Timeout sesi CWMP (detik) |
| `GENIEACS_CONNECTION_REQUEST_TIMEOUT` | `2000` | Timeout connection request (ms) |
| `GENIEACS_CONNECTION_REQUEST_ALLOW_BASIC_AUTH` | `false` | Izinkan Basic Auth pada connection request |
| `GENIEACS_DOWNLOAD_TIMEOUT` | `3600` | Timeout download firmware (detik) |
| `GENIEACS_RETRY_DELAY` | `300` | Jeda retry task (detik) |
| `GENIEACS_MAX_CONCURRENT_REQUESTS` | `20` | Batas permintaan bersamaan |
| `GENIEACS_GPN_NEXT_LEVEL` | `0` | Perilaku GetParameterNames |
| `GENIEACS_GPV_BATCH_SIZE` | `32` | Ukuran batch GetParameterValues |
| `GENIEACS_MAX_DEPTH` | `16` | Kedalaman maksimum data model |
| `GENIEACS_MAX_COMMIT_ITERATIONS` | `96` | Batas iterasi commit provision (naik untuk banyak virtual parameter) |
| `GENIEACS_DEVICE_ONLINE_THRESHOLD` | `4000` | Ambang online (ms) |
| `GENIEACS_DATETIME_MILLISECONDS` | `true` | Sertakan milidetik pada dateTime |
| `GENIEACS_BOOLEAN_LITERAL` | `true` | Gunakan `true`/`false` (bukan `1`/`0`) |
| `GENIEACS_MAX_CACHE_TTL` | `86400` | TTL cache preset (detik) |
| `GENIEACS_EXT_TIMEOUT` | `3000` | Timeout extension (ms) |
| `GENIEACS_UDP_CONNECTION_REQUEST_PORT` | `0` | Port UDP connection request (0 = nonaktif) |
| `GENIEACS_LOG_FORMAT` | `simple` | `simple` atau `json` |
| `GENIEACS_ACCESS_LOG_FORMAT` | kosong | Format access log |
| `GENIEACS_DEBUG` | `false` | Log debug |
| `GENIEACS_DEBUG_FORMAT` | `yaml` | Format debug |
| `GENIEACS_XMPP_JID` | kosong | XMPP connection request |
| `GENIEACS_XMPP_PASSWORD` | kosong | Password XMPP |
| `GENIEACS_COOKIES_PATH` | kosong | Path cookie UI |
| `GENIEACS_FORWARDED_HEADER` | `172.16.0.0/12` | CIDR proxy tepercaya untuk header `Forwarded` |

> Opsi lain yang tersedia di GenieACS tetapi tidak diekspos di template:
> `CWMP_SSL_CERT/KEY`, `NBI_SSL_CERT/KEY`, `FS_SSL_CERT/KEY`, `UI_SSL_CERT/KEY`,
> `*_LOG_FILE`, `*_ACCESS_LOG_FILE`. Stack ini menerminasi TLS di Nginx, jadi
> opsi SSL GenieACS tidak diperlukan.

---

## 2. Preset dan provision

### 2.1 Format preset

Dokumen pada koleksi `presets`:

```json
{
  "_id": "bootstrap",
  "weight": 0,
  "channel": "bootstrap",
  "events": { "0 BOOTSTRAP": true, "1 BOOT": true },
  "precondition": "",
  "configurations": [
    { "type": "provision", "name": "bootstrap", "args": ["60", "", "", "http://acs:7547/"] }
  ]
}
```

- `weight` kecil dijalankan lebih dulu.
- `events` kosong = setiap sesi.
- `precondition` adalah ekspresi; `"false"` = non-aktif.
- `channel` dapat dipakai sebagai whitelist/blacklist eksekusi.

### 2.2 Preset bawaan

| `_id` | Weight | Channel | Event | Provision | Args |
| --- | --- | --- | --- | --- | --- |
| `bootstrap` | 0 | `bootstrap` | `0 BOOTSTRAP`, `1 BOOT` | `bootstrap` | interval, timezone, NTP, ACS URL |
| `default` | 10 | `default` | semua | `default` | interval, timezone, NTP, ACS URL |
| `inform` | 20 | `default` | semua | `inform` | interval |
| `connection-request` | 30 | `bootstrap` | `0 BOOTSTRAP`, `1 BOOT` | `connection_request` | — |
| `virtual-parameters` | 40 | `default` | semua | `virtual_params` | — |
| `vendor-tags` | 45 | `default` | semua | `vendor_tags` | — |
| `example-wifi-config` | 100 | `wifi_config` | semua | `wifi_config` | SSID, passphrase, index |
| `example-wifi-config-5g` | 101 | `wifi_config` | semua | `wifi_config` | SSID 5G, passphrase, index |
| `example-pppoe-config` | 102 | `pppoe_config` | semua | `pppoe_config` | username, password |
| `example-firmware-upgrade` | 103 | `firmware_upgrade` | semua | `firmware_upgrade` | fileType, fileName, targetFileName |
| `example-set-parameter` | 104 | `set_parameter` | semua | `set_parameter` | path, value, ... |
| `example-reboot` | 105 | `reboot` | semua | `reboot` | delay detik |
| `example-factory-reset` | 106 | `factory_reset` | semua | `factory_reset` | — |
| `example-refresh-all` | 107 | `refresh_all` | semua | `refresh_all` | — |

Semua preset `example-*` memiliki `precondition: "false"`.

### 2.3 Provision

| Provision | Args | Perilaku |
| --- | --- | --- |
| `bootstrap` | `[interval, timezone, ntp, acsUrl]` | Deteksi TR-098/TR-181, set PeriodicInform, ACS URL, kredensial connection request, NTP/timezone, tag `lintasjbacs` |
| `default` | `[interval, timezone, ntp, acsUrl]` | Refresh parameter penting (cache per jam/hari), pastikan kebijakan manajemen, tag |
| `inform` | `[interval]` | Pastikan `PeriodicInformEnable` dan interval |
| `connection_request` | — | Set username = DeviceID, password deterministik |
| `virtual_params` | — | Deklarasikan semua virtual parameter (cache per jam/hari/minggu) |
| `wifi_config` | `[ssid, passphrase, index]` | Set SSID/passphrase TR-098 & TR-181 pada instance |
| `pppoe_config` | `[username, password]` | Set kredensial PPPoE pada semua instance PPP |
| `firmware_upgrade` | `[fileType, fileName, targetFileName]` | Mulai download firmware dari file server |
| `set_parameter` | `[path, value, path, value, ...]` | Set parameter generik |
| `reboot` | `[delayDetik]` | Kirim perintah reboot |
| `factory_reset` | — | Kirim perintah factory reset (berisiko) |
| `refresh_all` | — | Bersihkan cache data model agar diambil ulang |
| `vendor_tags` | — | Deteksi vendor (Huawei, FiberHome, ZTE, Nokia, China Mobile, Zimlink, CData, Vsol) dan beri tag `vendor_*` untuk filter Overview |

Kredensial connection request dihitung deterministik dari `DeviceID`, sehingga
tidak berubah setiap sesi.

---

## 3. Virtual parameter

Virtual parameter disimpan di koleksi `virtualParameters` dan muncul sebagai
`VirtualParameters.<Nama>`.

| Nama | Tipe | Sumber utama |
| --- | --- | --- |
| `DeviceStatus` | string | `Events.Inform` (online jika < 5 menit) |
| `WANIP` | string | `...WANIPConnection.ExternalIPAddress`, PPP, IPv4 TR-181 |
| `WANMAC` | string | `...WANIPConnection.MACAddress`, PPP |
| `WANStatus` | string | `ConnectionStatus` / `Device.IP.Interface.Status` |
| `WANMode` | string | Ada instance PPP → `PPPoE`, IP → `IPoE` |
| `WifiSSID` | string | SSID pertama (TR-098/TR-181) |
| `WifiSSID5G` | string | SSID terakhir (biasanya instance 5G) |
| `WifiChannel` | string | `Channel` / `Device.WiFi.Radio.Channel` |
| `WifiSecurity` | string | `BeaconType` / `Security.ModeEnabled` |
| `WifiClients` | unsignedInt | Jumlah host/associated device |
| `Uptime` | unsignedInt | `DeviceInfo.UpTime` |
| `ActiveWANConnections` | unsignedInt | Jumlah instance WAN connection |
| `CPUUsage` | unsignedInt | `Device.DeviceInfo.ProcessStatus.CPUUsage` |
| `FreeMemory` | unsignedInt | `Device.DeviceInfo.MemoryStatus.Free` |
| `TotalMemory` | unsignedInt | `Device.DeviceInfo.MemoryStatus.Total` |
| `WANBytesSent` | unsignedLong | `Device.IP.Interface.*.Stats.BytesSent` |
| `WANBytesReceived` | unsignedLong | `Device.IP.Interface.*.Stats.BytesReceived` |
| `LastInform` | string | ISO timestamp dari `Events.Inform` |
| `SoftwareVersion` | string | `DeviceInfo.SoftwareVersion` |
| `FirmwareVersion` | string | `DeviceInfo.SoftwareVersion` (cache 7 hari) |
| `HardwareVersion` | string | `DeviceInfo.HardwareVersion` |
| `Manufacturer` | string | `DeviceInfo.Manufacturer` |
| `ModelName` | string | `DeviceInfo.ModelName` |
| `SerialNumber` | string | `DeviceID.SerialNumber` |
| `ProductClass` | string | `DeviceID.ProductClass` |
| `OUI` | string | `DeviceID.OUI` |
| `InformInterval` | unsignedInt | `ManagementServer.PeriodicInformInterval` |
| `ConnectionRequestURL` | string | `ManagementServer.ConnectionRequestURL` |
| `ACSURL` | string | `ManagementServer.URL` |
| `LanIP` | string | LAN IP / IPv4 pertama |
| `PPPoEUsername` | string | `WANPPPConnection.Username` / `Device.PPP.Interface.Username` |
| `DeviceModel` | string | Gabungan `Manufacturer` + `ModelName` |
| `OpticalRxPower` | string | Redaman/optical Rx (Huawei `X_GponInterafceConfig.RXPower`, TR-181, dll.) |
| `OpticalTxPower` | string | Daya optical Tx |
| `OntTemperature` | string | Suhu ONT / transceiver |
| `ConnectedClients` | unsignedInt | Jumlah perangkat yang terhubung di router |
| `ConnectedDevices` | string | Daftar `MAC | IP | hostname` perangkat yang terhubung |

Semua virtual parameter bersifat read-only (`writable: false`).

---

## 4. Katalog path TR-069

### 4.1 Manajemen (TR-098 / TR-181)

| TR-098 | TR-181 |
| --- | --- |
| `InternetGatewayDevice.ManagementServer.URL` | `Device.ManagementServer.URL` |
| `InternetGatewayDevice.ManagementServer.Username` | `Device.ManagementServer.Username` |
| `InternetGatewayDevice.ManagementServer.Password` | `Device.ManagementServer.Password` |
| `InternetGatewayDevice.ManagementServer.PeriodicInformEnable` | `Device.ManagementServer.PeriodicInformEnable` |
| `InternetGatewayDevice.ManagementServer.PeriodicInformInterval` | `Device.ManagementServer.PeriodicInformInterval` |
| `InternetGatewayDevice.ManagementServer.ConnectionRequestUsername` | `Device.ManagementServer.ConnectionRequestUsername` |
| `InternetGatewayDevice.ManagementServer.ConnectionRequestPassword` | `Device.ManagementServer.ConnectionRequestPassword` |

### 4.2 Device info

| TR-098 | TR-181 |
| --- | --- |
| `InternetGatewayDevice.DeviceInfo.Manufacturer` | `Device.DeviceInfo.Manufacturer` |
| `InternetGatewayDevice.DeviceInfo.ModelName` | `Device.DeviceInfo.ModelName` |
| `InternetGatewayDevice.DeviceInfo.SerialNumber` | `Device.DeviceInfo.SerialNumber` |
| `InternetGatewayDevice.DeviceInfo.HardwareVersion` | `Device.DeviceInfo.HardwareVersion` |
| `InternetGatewayDevice.DeviceInfo.SoftwareVersion` | `Device.DeviceInfo.SoftwareVersion` |
| `InternetGatewayDevice.DeviceInfo.UpTime` | `Device.DeviceInfo.UpTime` |

### 4.3 WAN

| TR-098 | TR-181 |
| --- | --- |
| `InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.ExternalIPAddress` | `Device.IP.Interface.*.IPv4Address.*.IPAddress` |
| `InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.MACAddress` | `Device.IP.Interface.*.MACAddress` |
| `InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.ConnectionStatus` | `Device.IP.Interface.*.Status` |
| `InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.Username` | `Device.PPP.Interface.*.Username` |
| `InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.Password` | `Device.PPP.Interface.*.Password` |

### 4.4 WiFi

| TR-098 | TR-181 |
| --- | --- |
| `InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.SSID` | `Device.WiFi.SSID.*.SSID` |
| `InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.KeyPassphrase` | `Device.WiFi.AccessPoint.*.Security.KeyPassphrase` |
| `InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.Channel` | `Device.WiFi.Radio.*.Channel` |
| `InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.BeaconType` | `Device.WiFi.AccessPoint.*.Security.ModeEnabled` |

### 4.5 LAN hosts

| TR-098 | TR-181 |
| --- | --- |
| `InternetGatewayDevice.LANDevice.*.Hosts.Host.*.HostName` | `Device.Hosts.Host.*.HostName` |
| `InternetGatewayDevice.LANDevice.*.Hosts.Host.*.IPAddress` | `Device.Hosts.Host.*.IPAddress` |
| `InternetGatewayDevice.LANDevice.*.Hosts.Host.*.MACAddress` | `Device.Hosts.Host.*.MACAddress` |

### 4.6 Statistik & waktu

| TR-098 | TR-181 |
| --- | --- |
| `InternetGatewayDevice.Time.NTPServer1..4` | `Device.Time.NTPServer1..4` |
| `InternetGatewayDevice.Time.LocalTimeZone` | `Device.Time.LocalTimeZone` |
| `InternetGatewayDevice.DeviceInfo.UpTime` | `Device.DeviceInfo.UpTime` |

---

## 5. Konfigurasi UI yang di-seed

Koleksi `config` dengan prefix `ui.` mengatur tampilan. Ringkasannya:

| Key | Isi |
| --- | --- |
| `ui.filters.*` | Filter daftar perangkat: serial, product class, tag |
| `ui.index.*` | Kolom daftar perangkat: serial, product class, software, WAN IP, SSID, last inform, tags |
| `ui.device.0` | `tags` |
| `ui.device.1` | `ping` |
| `ui.device.2` | Ringkasan parameter (last inform + 21 parameter/vparam) |
| `ui.device.3` | Tabel host LAN (nama, IP, MAC) |
| `ui.device.4` | Fault perangkat |
| `ui.device.5` | Semua parameter |
| `ui.device.6` | Aksi perangkat (refresh, reboot, dsb.) |
| `ui.overview.*` | Grafik online (online now / 24 jam / lainnya) + grafik **Distribusi vendor** (8 vendor) |

Nilai adalah ekspresi GenieACS, mis. `DATE_STRING(Events.Inform)` atau
`'Serial number'`. Jangan menyimpan JSON biasa pada koleksi `config`—UI akan
mencoba mem-parsing-nya sebagai ekspresi.

---

## 5b. Fitur monitoring & akses ONT

Sembilan fitur ONT tersedia langsung di UI GenieACS. Buka halaman detail
perangkat (`#!/devices/<id>`), lalu klik tombol mengambang **Panel ONT** di
kanan bawah. Panel memiliki empat tab:

| Tab | Isi |
| --- | --- |
| **Monitoring** | Status online/offline, uptime, redaman Rx/Tx + kualitas, suhu + status, jumlah client, dan tabel host (hostname/IP/MAC) |
| **WiFi** | Daftar instance WLAN (2.4G/5G) dengan form ubah SSID dan password |
| **PPPoE** | Daftar instance PPPoE dengan status koneksi, IP WAN, serta form ubah username/password |
| **Aksi** | Tombol **Summon/Refresh data** dan **Reboot ONT** |

Panel memakai API UI GenieACS yang sama (cookie sesi, permission level 3),
sehingga NBI tidak perlu dibuka ke publik.

| Kebutuhan | Implementasi |
| --- | --- |
| Monitoring client | Tab **Monitoring** + tabel host; vparam `ConnectedClients`, `ConnectedDevices` |
| Reboot modem | Tab **Aksi** (task `reboot`) atau preset `example-reboot` |
| Ubah SSID | Tab **WiFi** → task `provisions` `wifi_set` (per instance, TR-098/TR-181) |
| Ubah password WiFi | Tab **WiFi** → `wifi_set` argumen passphrase (8–63 karakter) |
| Cek device terhubung | Tabel host pada tab **Monitoring** + panel **Client terhubung (LAN hosts)** |
| Cek redaman ONT | `VirtualParameters.OpticalRxPower`, `OpticalTxPower`, `OpticalQuality` |
| Cek suhu ONT | `VirtualParameters.OntTemperature`, `TemperatureStatus` |
| Uptime ONT | `VirtualParameters.Uptime`, `UptimeText` |
| Config PPPoE | Tab **PPPoE** → task `provisions` `pppoe_set` |

Provision lama `wifi_config` / `pppoe_config` tetap tersedia untuk penerapan
massal lewat preset `example-*` (default non-aktif) atau NBI:

```bash
./tools/nbi.sh provision <device_id> wifi_config "SSID-Baru" "PasswordBaru123" "1"
./tools/nbi.sh provision <device_id> pppoe_config "user@isp" "password-pppoe"
```

Provision baru untuk panel UI menerima path instance secara eksplisit:

```bash
# TR-098: InternetGatewayDevice.LANDevice.1.WLANConfiguration.1
./tools/nbi.sh provision <device_id> wifi_set \
  "InternetGatewayDevice.LANDevice.1.WLANConfiguration.1" "SSID-Baru" "PasswordBaru123"
# TR-181: Device.WiFi.SSID.1
./tools/nbi.sh provision <device_id> wifi_set "Device.WiFi.SSID.1" "SSID-Baru" "PasswordBaru123"

# TR-098: InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1
./tools/nbi.sh provision <device_id> pppoe_set \
  "InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1" \
  "user@isp" "password-pppoe"
```

Karena ONT berada di belakang CGNAT, connection request bisa gagal. Panel akan
menampilkan pesan `No contact from CPE`; ulangi saat ONT sedang Inform (maks.
5 menit) atau tunggu jadwal Inform berikutnya.

## 6. Parameter berkas firmware

Saat mengunggah firmware melalui UI **Files**, isi metadata:

| Metadata | Contoh | Keterangan |
| --- | --- | --- |
| `fileType` | `1 Firmware Upgrade Image` | Tipe file TR-069 |
| `oui` | `0022A1` | OUI perangkat target |
| `productClass` | `HG8245H` | Product class target |
| `version` | `V5R019C10S150` | Versi firmware |

Untuk memicu upgrade, gunakan preset `example-firmware-upgrade` atau NBI:

```bash
./tools/nbi.sh download <device_id> firmware.bin "1 Firmware Upgrade Image"
```

Pastikan `PUBLIC_FS_URL` dapat diakses oleh CPE dan berakhiran `/`.
