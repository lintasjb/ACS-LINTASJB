// =============================================================================
//  lintasjbACS — Provision: bootstrap
//  Dijalankan pada event 0 BOOTSTRAP / 1 BOOT.
//  Args (dari preset):
//    [0] PeriodicInformInterval (detik)
//    [1] LocalTimeZone (opsional, mis. "Asia/Jakarta" atau "WIB-7")
//    [2] Daftar NTP server dipisah koma (opsional)
//    [3] ACS URL (opsional, mis. http://acs.example.com:7547/)
// =============================================================================

const informInterval = parseInt(args[0], 10) || 300;
const timezone = String(args[1] || "").trim();
const ntpServers = String(args[2] || "")
  .split(",")
  .map((s) => s.trim())
  .filter((s) => s.length > 0);
const acsUrl = String(args[3] || "").trim();

// Deteksi data model yang didukung perangkat (TR-098 vs TR-181).
const has98 = declare("InternetGatewayDevice.DeviceInfo.Manufacturer", {
  value: 1,
}).size > 0;
const has181 = declare("Device.DeviceInfo.Manufacturer", { value: 1 }).size > 0;

// Paksa refresh data model setelah boot / factory reset.
const now = Date.now();
clear("Device", now);
clear("InternetGatewayDevice", now);

function setBoth(path98, path181, value) {
  if (path98 && has98) declare(path98, null, { value: value });
  if (path181 && has181) declare(path181, null, { value: value });
}

// --- Management server -------------------------------------------------------
setBoth(
  "InternetGatewayDevice.ManagementServer.PeriodicInformEnable",
  "Device.ManagementServer.PeriodicInformEnable",
  true,
);
setBoth(
  "InternetGatewayDevice.ManagementServer.PeriodicInformInterval",
  "Device.ManagementServer.PeriodicInformInterval",
  informInterval,
);

if (acsUrl) {
  setBoth(
    "InternetGatewayDevice.ManagementServer.URL",
    "Device.ManagementServer.URL",
    acsUrl,
  );
}

// Kredensial connection request yang stabil per perangkat.
const deviceId = declare("DeviceID.ID", { value: 1 }).value[0];
let crHash = 5381;
for (let i = 0; i < deviceId.length; ++i) {
  crHash = ((crHash << 5) + crHash + deviceId.charCodeAt(i)) >>> 0;
}
const crPassword = "ljb" + crHash.toString(36);

setBoth(
  "InternetGatewayDevice.ManagementServer.ConnectionRequestUsername",
  "Device.ManagementServer.ConnectionRequestUsername",
  deviceId,
);
setBoth(
  "InternetGatewayDevice.ManagementServer.ConnectionRequestPassword",
  "Device.ManagementServer.ConnectionRequestPassword",
  crPassword,
);

// --- NTP & timezone (opsional) ----------------------------------------------
if (ntpServers.length) {
  setBoth(
    "InternetGatewayDevice.Time.Enable",
    "Device.Time.Enable",
    true,
  );
  for (let i = 0; i < 4; ++i) {
    const server = ntpServers[i] || "";
    setBoth(
      "InternetGatewayDevice.Time.NTPServer" + (i + 1),
      "Device.Time.NTPServer" + (i + 1),
      server,
    );
  }
}

if (timezone) {
  setBoth(
    "InternetGatewayDevice.Time.LocalTimeZone",
    "Device.Time.LocalTimeZone",
    timezone,
  );
}

// Tandai perangkat sudah dikelola lintasjbACS.
declare("Tags.lintasjbacs", null, { value: true });

log("lintasjbACS bootstrap selesai untuk " + deviceId);
