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

// CPE (Huawei, CIOT, dll.) umumnya mengembalikan KeyPassphrase kosong via
// TR-069. Simpan password yang baru saja kita set ke parameter lokal
// GenieACS agar Panel ONT bisa menampilkannya kembali.
function rememberPassword(root, passphrase) {
  if (!passphrase) return;
  const parts = String(root).split(".").filter(Boolean);
  const idx = parts[parts.length - 1] || "1";
  const store = "InternetGatewayDevice.DeviceInfo.X_LJB_WifiPassword_" + idx;
  declare(store, { value: Date.now() });
  declare(store, null, { value: passphrase, writable: true });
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

  if (root.indexOf("Device.WiFi.SSID.") === 0) {
    // TR-181
    const idx = root.slice("Device.WiFi.SSID.".length);
    if (setIfPresent(root + ".SSID", ssid)) changed++;
    if (passphrase) {
      const keyPath =
        "Device.WiFi.AccessPoint." + idx + ".Security.KeyPassphrase";
      if (setIfPresent(keyPath, passphrase)) changed++;
      rememberPassword(root, passphrase);
    }
  } else {
    // TR-098
    if (setIfPresent(root + ".SSID", ssid)) changed++;
    if (passphrase) {
      const candidates = [
        root + ".KeyPassphrase",
        root + ".PreSharedKey.1.KeyPassphrase",
        root + ".PreSharedKey.1.PreSharedKey",
      ];
      let keyChanged = false;
      for (const path of candidates) {
        if (setIfPresent(path, passphrase)) keyChanged = true;
      }
      if (keyChanged) changed++;
      rememberPassword(root, passphrase);
    }
  }

  log(
    "wifi_set: " +
      root +
      " -> SSID '" +
      ssid +
      "' (" +
      changed +
      " parameter diubah)",
  );
}
