// =============================================================================
//  lintasjbACS — Provision: wifi_set
//  Mengubah SSID dan/atau passphrase WiFi untuk satu instance tertentu.
//  Args: [0] root path instance (mis. InternetGatewayDevice.LANDevice.1.
//            WLANConfiguration.1 atau Device.WiFi.SSID.1)
//        [1] SSID baru (wajib, maks. 32 karakter)
//        [2] passphrase baru (opsional, 8-63 karakter; kosong = tidak diubah)
//
//  Provision ini dipanggil dari panel ONT di UI melalui task `provisions`.
//  Hanya parameter yang benar-benar ada pada perangkat yang diubah agar tidak
//  menimbulkan fault pada CPE yang berbeda model.
// =============================================================================

function setIfPresent(path, value) {
  const d = declare(path, { value: 1 });
  if (!d || !d.size) return false;
  declare(path, null, { value: value });
  return true;
}

let root = String(args[0] || "").trim();
const ssid = String(args[1] || "").trim();
const passphrase = String(args[2] || "");
root = root.replace(/\.+$/, "");

if (!root) {
  log("wifi_set: root path kosong, dilewati");
} else if (!ssid) {
  log("wifi_set: SSID kosong, dilewati");
} else if (ssid.length > 32) {
  log("wifi_set: SSID maksimal 32 karakter, dilewati");
} else if (
  passphrase &&
  (passphrase.length < 8 || passphrase.length > 63)
) {
  log("wifi_set: passphrase harus 8-63 karakter, dilewati");
} else {
  let changed = 0;
  let keyUsed = "";

  if (root.indexOf("Device.WiFi.SSID.") === 0) {
    // TR-181
    const idx = root.slice("Device.WiFi.SSID.".length);
    if (setIfPresent(root + ".SSID", ssid)) changed++;
    if (passphrase) {
      const keyPath =
        "Device.WiFi.AccessPoint." + idx + ".Security.KeyPassphrase";
      if (setIfPresent(keyPath, passphrase)) {
        changed++;
        keyUsed = keyPath;
      }
    }
  } else {
    // TR-098: Huawei memakai PreSharedKey.1.KeyPassphrase (menulis
    // WLANConfiguration.*.KeyPassphrase di Huawei menyebabkan fault 9007),
    // sedangkan CIOT/ZTE memakai KeyPassphrase. Jangan tulis keduanya sekaligus.
    if (setIfPresent(root + ".SSID", ssid)) changed++;
    if (passphrase) {
      const candidates = [
        root + ".PreSharedKey.1.KeyPassphrase",
        root + ".KeyPassphrase",
      ];
      for (const path of candidates) {
        if (setIfPresent(path, passphrase)) {
          changed++;
          keyUsed = path;
          break;
        }
      }
    }
  }

  log(
    "wifi_set: " +
      root +
      " -> SSID '" +
      ssid +
      "'" +
      (keyUsed ? " + password (" + keyUsed + ")" : "") +
      " (" +
      changed +
      " parameter diubah)",
  );
}
