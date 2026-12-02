// =============================================================================
//  lintasjbACS — Provision: inform
//  Dijalankan pada setiap sesi untuk memastikan Periodic Inform tetap aktif.
//  Args: [0] inform interval
// =============================================================================

const informInterval = parseInt(args[0], 10) || 300;
const daily = Date.now(86400000);

function ensure(path, desired) {
  const current = declare(path, { value: daily });
  if (!current.size) return;
  if (String(current.value[0]) !== String(desired))
    declare(path, null, { value: desired });
}

ensure("InternetGatewayDevice.ManagementServer.PeriodicInformEnable", true);
ensure("Device.ManagementServer.PeriodicInformEnable", true);
ensure(
  "InternetGatewayDevice.ManagementServer.PeriodicInformInterval",
  informInterval,
);
ensure("Device.ManagementServer.PeriodicInformInterval", informInterval);
