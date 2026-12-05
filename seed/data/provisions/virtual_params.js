// =============================================================================
//  lintasjbACS — Provision: virtual_params
//  Mendeklarasikan virtual parameter agar nilainya dihitung dan disimpan.
//  Dijalankan pada setiap sesi; freshness di-cache per parameter.
// =============================================================================

const hourly = Date.now(3600000);
const daily = Date.now(86400000);
const weekly = Date.now(7 * 86400000);

const hourlyParams = [
  "DeviceStatus",
  "WANIP",
  "WANMAC",
  "WANStatus",
  "WANMode",
  "WifiSSID",
  "WifiSSID5G",
  "WifiChannel",
  "WifiSecurity",
  "WifiClients",
  "Uptime",
  "ActiveWANConnections",
  "CPUUsage",
  "FreeMemory",
  "WANBytesSent",
  "WANBytesReceived",
  "LastInform",
  "OpticalRxPower",
  "OpticalTxPower",
  "OntTemperature",
  "OpticalQuality",
  "TemperatureStatus",
  "WANIPv6",
  "ConnectedClients",
  "ConnectedDevices",
  "WifiNetworkList",
  "UptimeText",
];

const dailyParams = [
  "SoftwareVersion",
  "HardwareVersion",
  "Manufacturer",
  "ModelName",
  "SerialNumber",
  "ProductClass",
  "OUI",
  "InformInterval",
  "ConnectionRequestURL",
  "ACSURL",
  "LanIP",
  "PPPoEUsername",
  "TotalMemory",
  "DeviceModel",
];

for (const name of hourlyParams)
  declare("VirtualParameters." + name, { value: hourly });

for (const name of dailyParams)
  declare("VirtualParameters." + name, { value: daily });

// Virtual parameter yang jarang berubah.
declare("VirtualParameters.FirmwareVersion", { value: weekly });
