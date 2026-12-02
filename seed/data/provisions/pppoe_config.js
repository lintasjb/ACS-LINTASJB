// =============================================================================
//  lintasjbACS — Provision: pppoe_config
//  Mengatur username/password PPPoE pada semua instance PPP yang ada.
//  Args: [0] username, [1] password
//  CATATAN: preset ini dinonaktifkan secara default.
// =============================================================================

const username = String(args[0] || "").trim();
const password = String(args[1] || "");

if (!username) {
  log("pppoe_config: username kosong, dilewati");
} else {
  // TR-098
  const igdUser = declare(
    "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.Username",
    { value: 1 },
  );
  if (igdUser.size) {
    declare(
      "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.Username",
      null,
      { value: username },
    );
    if (password)
      declare(
        "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.Password",
        null,
        { value: password },
      );
  }

  // TR-181
  const tr181User = declare("Device.PPP.Interface.*.Username", { value: 1 });
  if (tr181User.size) {
    declare("Device.PPP.Interface.*.Username", null, { value: username });
    if (password)
      declare("Device.PPP.Interface.*.Password", null, { value: password });
  }

  log("pppoe_config: kredensial PPPoE diperbarui");
}
