// =============================================================================
//  lintasjbACS — Provision: pppoe_set
//  Mengubah kredensial PPPoE pada satu instance WANPPPConnection / PPP.Interface.
//  Args: [0] root path instance (mis. InternetGatewayDevice.WANDevice.1.
//            WANConnectionDevice.1.WANPPPConnection.1 atau Device.PPP.Interface.1)
//        [1] username baru (wajib)
//        [2] password baru (opsional; kosong = tidak diubah)
//
//  Provision ini dipanggil dari panel ONT di UI melalui task `provisions`.
// =============================================================================

function setIfPresent(path, value) {
  const d = declare(path, { value: 1 });
  if (!d || !d.size) return false;
  declare(path, null, { value: value });
  return true;
}

let root = String(args[0] || "").trim();
const username = String(args[1] || "").trim();
const password = String(args[2] || "");
root = root.replace(/\.+$/, "");

if (!root) {
  log("pppoe_set: root path kosong, dilewati");
} else if (!username) {
  log("pppoe_set: username kosong, dilewati");
} else {
  let changed = 0;
  const userChanged = setIfPresent(root + ".Username", username);
  if (userChanged) changed++;

  // Password PPPoE umumnya write-only sehingga tidak muncul di data perangkat.
  // Set langsung selama instance Username terdeteksi.
  if (userChanged && password) {
    declare(root + ".Password", null, { value: password });
    changed++;
  }

  // Pastikan koneksi WAN diaktifkan kembali.
  const enable = declare(root + ".Enable", { value: 1 });
  if (
    enable &&
    enable.size &&
    String(enable.value[0]) !== "true" &&
    String(enable.value[0]) !== "1"
  ) {
    declare(root + ".Enable", null, { value: true });
    changed++;
  }

  log(
    "pppoe_set: " +
      root +
      " -> username '" +
      username +
      "' (" +
      changed +
      " parameter diubah)",
  );
}
