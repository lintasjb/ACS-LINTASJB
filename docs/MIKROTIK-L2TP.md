# Hubungkan MikroTik ke VPS via L2TP/IPsec

Tujuan: VPS dapat menjangkau ONT `10.75.75.65:7547` sehingga **Summon**,
reboot, dan task TR-069 berjalan langsung tanpa menunggu Inform.

> Kredensial VPN diberikan terpisah, **jangan** ditaruh di repository ini.

## Topologi

```
Internet ── ONT (WAN 10.75.75.65, LAN 192.168.100.1) ── MikroTik ── LAN
                ▲                                        │
                │ TCP 7547                               │ L2TP/IPsec client
                └────────── VPS 191.222.34.204 ◄──────────┘
                             (server L2TP, 192.168.77.1)
```

## Prasyarat

- **Firewall provider VPS** mengizinkan **UDP 500**, **UDP 4500**, dan **ESP**.
  (Di dalam VPS aturan sudah ditambahkan, tetapi provider tetap harus membuka.)
- RouterOS v6 atau v7 dengan dukungan `ipsec-secret` pada L2TP client.

## Konfigurasi MikroTik

Ganti `<WAN-KE-ONT>` dengan nama interface WAN MikroTik (`/interface print`).

```routeros
/interface l2tp-client
add name="l2tp-vps" \
    connect-to=191.222.34.204 \
    user="<VPN_USER>" \
    password="<VPN_PASS>" \
    ipsec-secret="<PSK>" \
    use-ipsec=yes \
    profile=default-encryption \
    allow-fast-path=no

/ip firewall nat
add chain=srcnat src-address=192.168.77.0/24 \
    out-interface=<WAN-KE-ONT> \
    action=masquerade \
    comment="L2TP VPS ke ONT"

/ip firewall filter
add chain=forward in-interface=l2tp-vps out-interface=<WAN-KE-ONT> \
    action=accept place-before=0
add chain=forward in-interface=<WAN-KE-ONT> out-interface=l2tp-vps \
    action=accept place-before=1
```

Jangan menambahkan route `10.75.75.0/24 via l2tp-vps` di MikroTik — MikroTik
sudah memiliki jalur ke ONT lewat WAN. Route itu ada di VPS.

## Verifikasi

MikroTik:

```routeros
/interface l2tp-client print
/ping 192.168.77.1 count=3
/ping 10.75.75.65 count=3
```

VPS:

```bash
ping -c 3 192.168.77.2
curl -v --max-time 8 http://10.75.75.65:7547/
ip route | grep 10.75.75
```

Lalu di UI GenieACS, buka ONT → **Summon**. Banner merah harus hilang.

## Troubleshooting

| Gejala | Solusi |
| --- | --- |
| Tidak connect | UDP 500/4500 diblokir provider, atau PSK/user salah |
| Connect tapi ping `192.168.77.1` gagal | Firewall MikroTik memblokir interface `l2tp-vps` |
| VPS tidak bisa ping `10.75.75.65` | Route VPS belum ada / ip-up script belum jalan |
| `phase1 negotiation failed` | PSK beda atau UDP 4500 tidak sampai |
| Summon tetap gagal | NAT masquerade di MikroTik belum benar |

## Keamanan

- Jangan expose WinBox/SSH MikroTik ke publik.
- Whitelist IP VPS `191.222.34.204` di firewall MikroTik.
- Ganti PSK/password bila pernah dibagikan.
