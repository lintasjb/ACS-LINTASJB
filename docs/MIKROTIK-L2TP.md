# Menghubungkan MikroTik ke VPS via L2TP/IPsec

Tujuan: VPS bisa menjangkau jaringan ONT `10.75.75.0/24` (khususnya
`10.75.75.65:7547`) sehingga **Summon**, reboot, dan task TR-069 bisa langsung
dijalankan, tanpa menunggu Inform.

## Topologi

```
Internet ── ONT (WAN 10.75.75.65, LAN 192.168.100.1) ── MikroTik ── LAN
                ▲                                        │
                │  TCP 7547                              │ L2TP/IPsec client
                └────────── VPS 191.222.39.246 ◄──────────┘
                             (L2TP server, 192.168.77.1)
```

## Data koneksi

Isi nilai di bawah dengan kredensial yang diberikan bersama panduan ini:

| Item | Nilai |
| --- | --- |
| Server L2TP | `191.222.39.246` |
| User VPN | `<VPN_USER>` |
| Password VPN | `<VPN_PASS>` |
| IPsec PSK | `<PSK>` |
| IP VPS di tunnel | `192.168.77.1` |
| IP MikroTik di tunnel | `192.168.77.2` |
| Subnet ONT | `10.75.75.0/24` |

> Kredensial VPN **berbeda** dengan login UI/ACS. Jangan reuse password admin.

## Prasyarat di VPS

- UDP **500**, **4500**, dan ESP sudah dibuka (`iptables` sudah diatur).
- **Firewall provider** juga harus mengizinkan UDP 500/4500 — ini tidak bisa
  diatur dari dalam VPS. Jika belum, minta provider membukanya.

## Konfigurasi MikroTik

### 1. Cek versi dan interface

```routeros
/system resource print
/interface print
```

Catat nama interface WAN yang mengarah ke ONT (biasanya `ether1` atau `wan1`).
Ganti `<WAN-KE-ONT>` di bawah dengan nama tersebut.

### 2. Buat L2TP/IPsec client

Untuk **RouterOS v7**:

```routeros
/interface l2tp-client
add name="l2tp-vps" \
    connect-to=191.222.39.246 \
    user="<VPN_USER>" \
    password="<VPN_PASS>" \
    ipsec-secret="<PSK>" \
    use-ipsec=yes \
    profile=default-encryption \
    allow-fast-path=no
```

Untuk **RouterOS v6**, perintah sama; jika `use-ipsec` tidak diterima, hapus
baris itu dan cukup isi `ipsec-secret`.

### 3. NAT agar ONT membalas ke MikroTik

Karena IP tunnel (`192.168.77.x`) tidak dikenal ONT, lalu lintas harus di-NAT
memakai IP WAN MikroTik:

```routeros
/ip firewall nat
add chain=srcnat src-address=192.168.77.0/24 \
    out-interface=<WAN-KE-ONT> \
    action=masquerade \
    comment="L2TP VPS ke ONT"
```

### 4. Firewall forward

```routeros
/ip firewall filter
add chain=forward in-interface=l2tp-vps out-interface=<WAN-KE-ONT> \
    action=accept place-before=0 comment="VPS ke ONT"
add chain=forward in-interface=<WAN-KE-ONT> out-interface=l2tp-vps \
    action=accept place-before=1 comment="ONT ke VPS"
```

> Jangan menambahkan route `10.75.75.0/24` di MikroTik lewat `l2tp-vps`.
> MikroTik sudah memiliki jalur ke ONT lewat interface WAN/default route.
> Route `10.75.75.0/24 via 192.168.77.2` ada di **VPS**.

## Verifikasi

Di MikroTik:

```routeros
/interface l2tp-client print
/log print follow
/ping 192.168.77.1 count=3
/ping 10.75.75.65 count=3
```

Status harus `connected`/`established`.

Di VPS:

```bash
ping -c 3 192.168.77.2
curl -v --max-time 8 http://10.75.75.65:7547/
ip route | grep 10.75.75
```

Terakhir, di UI GenieACS buka ONT → **Summon**. Banner merah "Device is
offline" harus hilang dan task langsung selesai.

## Troubleshooting

| Gejala | Penyebab / solusi |
| --- | --- |
| L2TP tidak connect | UDP 500/4500 diblokir firewall provider; PSK/user salah |
| Connect tapi ping `192.168.77.1` gagal | NAT/firewall MikroTik memblokir `l2tp-vps` |
| VPS tidak bisa ping `10.75.75.65` | Route di VPS belum ada / ip-up script belum jalan saat reconnect |
| Summon tetap gagal | ONT menolak sumber IP; cek masquerade di MikroTik |
| `phase1 negotiation failed` | PSK beda, atau NAT-T tidak sampai (UDP 4500) |

## Catatan keamanan

- Jangan expose WinBox/SSH MikroTik ke publik.
- Whitelist IP VPS `191.222.39.246` pada firewall MikroTik bila memungkinkan.
- Ganti PSK/password VPN bila pernah dibagikan ke pihak lain.
