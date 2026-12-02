// =============================================================================
//  lintasjbACS — Provision: connection_request
//  Menyiapkan kredensial Connection Request agar ACS dapat memicu sesi ke CPE.
// =============================================================================

const daily = Date.now(86400000);
const deviceId = declare("DeviceID.ID", { value: 1 }).value[0];

// Password deterministik dari DeviceID: stabil walau script dijalankan berulang.
let hash = 5381;
for (let i = 0; i < deviceId.length; ++i) {
  hash = ((hash << 5) + hash + deviceId.charCodeAt(i)) >>> 0;
}
const password = "ljb" + hash.toString(36);

function ensure(path, desired) {
  const current = declare(path, { value: daily });
  if (!current.size) return;
  if (String(current.value[0]) !== String(desired))
    declare(path, null, { value: desired });
}

ensure("InternetGatewayDevice.ManagementServer.ConnectionRequestUsername", deviceId);
ensure("Device.ManagementServer.ConnectionRequestUsername", deviceId);
ensure("InternetGatewayDevice.ManagementServer.ConnectionRequestPassword", password);
ensure("Device.ManagementServer.ConnectionRequestPassword", password);
