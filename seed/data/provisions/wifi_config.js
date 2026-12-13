// =============================================================================
//  lintasjbACS — Provision: wifi_config
//  Mengatur SSID dan passphrase WiFi untuk instance tertentu.
//  Args: [0] SSID, [1] passphrase (opsional, min. 8 karakter),
//        [2] index instance (default 1)
//  CATATAN: preset ini dinonaktifkan (precondition "false"). Aktifkan hanya
//  saat ingin menerapkan konfigurasi WiFi secara massal.
// =============================================================================

const ssid = String(args[0] || "").trim();
const passphrase = String(args[1] || "");
const index = parseInt(args[2], 10) || 1;

if (!ssid) {
  log("wifi_config: SSID kosong, dilewati");
} else if (passphrase && passphrase.length < 8) {
  log("wifi_config: passphrase minimal 8 karakter, dilewati");
} else {
  const igdSsid =
    "InternetGatewayDevice.LANDevice.1.WLANConfiguration." + index + ".SSID";
  const igdPskKey =
    "InternetGatewayDevice.LANDevice.1.WLANConfiguration." +
    index +
    ".PreSharedKey.1.KeyPassphrase";
  const igdKey =
    "InternetGatewayDevice.LANDevice.1.WLANConfiguration." +
    index +
    ".KeyPassphrase";
  const tr181Ssid = "Device.WiFi.SSID." + index + ".SSID";
  const tr181Key =
    "Device.WiFi.AccessPoint." + index + ".Security.KeyPassphrase";

  const igd = declare(igdSsid, { value: 1 });
  if (igd.size) declare(igdSsid, null, { value: ssid });

  const tr181 = declare(tr181Ssid, { value: 1 });
  if (tr181.size) declare(tr181Ssid, null, { value: ssid });

  if (passphrase) {
    const igdPskParam = declare(igdPskKey, { value: 1 });
    if (igdPskParam.size) {
      declare(igdPskKey, null, { value: passphrase });
    } else {
      const igdKeyParam = declare(igdKey, { value: 1 });
      if (igdKeyParam.size) declare(igdKey, null, { value: passphrase });
    }

    const tr181KeyParam = declare(tr181Key, { value: 1 });
    if (tr181KeyParam.size) declare(tr181Key, null, { value: passphrase });
  }

  log("wifi_config: SSID diperbarui untuk instance " + index);
}
