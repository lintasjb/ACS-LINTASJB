// =============================================================================
//  lintasjbACS — Provision: default
//  Dijalankan pada setiap sesi CWMP. Hanya melakukan refresh parameter secara
//  berkala (menggunakan cache GenieACS) dan memastikan konfigurasi dasar tetap
//  sesuai kebijakan.
//  Args: [0] inform interval, [1] timezone, [2] NTP server, [3] ACS URL
// =============================================================================

const informInterval = parseInt(args[0], 10) || 60;
const timezone = String(args[1] || "").trim();
const ntpServers = String(args[2] || "")
  .split(",")
  .map((s) => s.trim())
  .filter((s) => s.length > 0);
const acsUrl = String(args[3] || "").trim();

const hourly = Date.now(3600000);
const daily = Date.now(86400000);

// --- Refresh parameter yang sering dipakai (TR-098 + TR-181) ----------------
const hourlyPaths = [
  "InternetGatewayDevice.DeviceInfo.HardwareVersion",
  "InternetGatewayDevice.DeviceInfo.SoftwareVersion",
  "InternetGatewayDevice.DeviceInfo.UpTime",
  "InternetGatewayDevice.DeviceInfo.Manufacturer",
  "InternetGatewayDevice.DeviceInfo.ModelName",
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.MACAddress",
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.ExternalIPAddress",
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.ConnectionStatus",
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.MACAddress",
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.ExternalIPAddress",
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.ConnectionStatus",
  // Optik/suhu ONT CIOT/ZTE (ekstensi China Telecom).
  "InternetGatewayDevice.WANDevice.*.X_CT-COM_EponInterfaceConfig.RXPower",
  "InternetGatewayDevice.WANDevice.*.X_CT-COM_EponInterfaceConfig.TXPower",
  "InternetGatewayDevice.WANDevice.*.X_CT-COM_EponInterfaceConfig.TransceiverTemperature",
  "InternetGatewayDevice.WANDevice.*.X_CT-COM_EponInterfaceConfig.Status",
  "InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.SSID",
  "InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.Channel",
  "InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.BeaconType",
  "InternetGatewayDevice.LANDevice.*.Hosts.Host.*.HostName",
  "InternetGatewayDevice.LANDevice.*.Hosts.Host.*.IPAddress",
  "InternetGatewayDevice.LANDevice.*.Hosts.Host.*.MACAddress",
  "Device.DeviceInfo.HardwareVersion",
  "Device.DeviceInfo.SoftwareVersion",
  "Device.DeviceInfo.UpTime",
  "Device.DeviceInfo.Manufacturer",
  "Device.DeviceInfo.ModelName",
  "Device.IP.Interface.*.IPv4Address.*.IPAddress",
  "Device.IP.Interface.*.Status",
  "Device.WiFi.SSID.*.SSID",
  "Device.WiFi.Radio.*.Channel",
  "Device.WiFi.AccessPoint.*.Security.ModeEnabled",
  "Device.Hosts.Host.*.HostName",
  "Device.Hosts.Host.*.IPAddress",
  "Device.Hosts.Host.*.MACAddress",
];

for (const path of hourlyPaths) declare(path, { value: hourly });

// Jangan refresh passphrase secara periodik: CPE umumnya mengembalikan kosong.
declare("InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.KeyPassphrase", {
  value: 1,
});
declare("Device.WiFi.AccessPoint.*.Security.KeyPassphrase", { value: 1 });

// --- Pastikan konfigurasi manajemen dasar -----------------------------------
function ensure(path, desired) {
  if (!path) return;
  const current = declare(path, { value: daily });
  if (!current.size) return;
  if (String(current.value[0]) !== String(desired))
    declare(path, null, { value: desired });
}

ensure(
  "InternetGatewayDevice.ManagementServer.PeriodicInformEnable",
  true,
);
ensure("Device.ManagementServer.PeriodicInformEnable", true);
ensure(
  "InternetGatewayDevice.ManagementServer.PeriodicInformInterval",
  informInterval,
);
ensure("Device.ManagementServer.PeriodicInformInterval", informInterval);

if (acsUrl) {
  ensure("InternetGatewayDevice.ManagementServer.URL", acsUrl);
  ensure("Device.ManagementServer.URL", acsUrl);
}

// Kredensial connection request (stabil per perangkat, diturunkan dari DeviceID).
const deviceId = declare("DeviceID.ID", { value: 1 }).value[0];
let crHash = 5381;
for (let i = 0; i < deviceId.length; ++i) {
  crHash = ((crHash << 5) + crHash + deviceId.charCodeAt(i)) >>> 0;
}
const crPassword = "ljb" + crHash.toString(36);
ensure(
  "InternetGatewayDevice.ManagementServer.ConnectionRequestUsername",
  deviceId,
);
ensure("Device.ManagementServer.ConnectionRequestUsername", deviceId);
ensure(
  "InternetGatewayDevice.ManagementServer.ConnectionRequestPassword",
  crPassword,
);
ensure("Device.ManagementServer.ConnectionRequestPassword", crPassword);

if (ntpServers.length) {
  for (let i = 0; i < 4; ++i) {
    const server = ntpServers[i] || "";
    ensure("InternetGatewayDevice.Time.NTPServer" + (i + 1), server);
    ensure("Device.Time.NTPServer" + (i + 1), server);
  }
}

if (timezone) {
  ensure(
    "InternetGatewayDevice.Time.LocalTimeZone",
    timezone,
  );
  ensure("Device.Time.LocalTimeZone", timezone);
}

declare("Tags.lintasjbacs", null, { value: true });
