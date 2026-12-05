"use strict";

// =============================================================================
//  lintasjbACS — kumpulan Virtual Parameter
//  Setiap script dijalankan di sandbox GenieACS. Helper di bawah ini disalin
//  ke setiap script agar mandiri (tidak ada modul bersama di sandbox).
// =============================================================================

const PRELUDE = `
function vpVal(path, age) {
  const d = declare(path, { value: Date.now(age || 3600000) });
  if (d && d.size) {
    for (const p of d) {
      if (p.value && p.value[0] !== undefined && p.value[0] !== null && p.value[0] !== "")
        return p.value[0];
    }
  }
  return null;
}
function vpFirst(paths, age) {
  for (const p of paths) {
    const v = vpVal(p, age);
    if (v !== null && v !== "") return v;
  }
  return null;
}
function vpAll(paths, age) {
  const out = [];
  for (const p of paths) {
    const d = declare(p, { value: Date.now(age || 3600000) });
    if (d && d.size) {
      for (const x of d) {
        if (x.value && x.value[0] !== undefined && x.value[0] !== null && x.value[0] !== "")
          out.push(x.value[0]);
      }
    }
  }
  return out;
}
function vpCount(path, age) {
  const d = declare(path, { value: Date.now(age || 3600000) });
  return (d && d.size) || 0;
}
function vpStr(v, fallback) {
  return v == null || v === "" ? (fallback || "N/A") : String(v);
}
function vpNum(v, fallback) {
  const n = Number(v);
  return isFinite(n) ? n : (fallback == null ? 0 : fallback);
}
// --- Optik/suhu lintas vendor -----------------------------------------------
// Huawei melaporkan RXPower/TXPower/suhu langsung dalam dBm/°C. ONT CIOT/ZTE
// (China Telecom) memakai ekstensi X_CT-COM_EponInterfaceConfig dengan daya
// optik dalam 0,1 uW (=1e-4 mW), sehingga dBm = 10*log10(raw) - 40.
// Suhu = (°C + 100) * 100. Converter di bawah menyatukan keduanya ke dBm/°C.
function vpCtDbm(raw) {
  const n = Number(raw);
  if (!isFinite(n) || n <= 0) return null;
  return 10 * Math.log10(n) - 40;
}
function vpOpticalRx(age) {
  const h = vpFirst([
    "InternetGatewayDevice.WANDevice.*.X_GponInterafceConfig.RXPower",
    "InternetGatewayDevice.WANDevice.*.X_GponInterfaceConfig.RXPower",
    "InternetGatewayDevice.WANDevice.*.X_GponInterfaceConfig.RxPower",
    "InternetGatewayDevice.Optical.X_HW_Interface.RXPower",
    "Device.Optical.Interface.*.RxPower",
    "VirtualParameters.RxPower"
  ], age);
  if (h !== null) return Number(h);
  const ct = vpFirst([
    "InternetGatewayDevice.WANDevice.1.X_CT-COM_EponInterfaceConfig.RXPower",
    "InternetGatewayDevice.WANDevice.*.X_CT-COM_EponInterfaceConfig.RXPower"
  ], age);
  if (ct !== null) return vpCtDbm(ct);
  return null;
}
function vpOpticalTx(age) {
  const h = vpFirst([
    "InternetGatewayDevice.WANDevice.*.X_GponInterafceConfig.TXPower",
    "InternetGatewayDevice.WANDevice.*.X_GponInterfaceConfig.TXPower",
    "InternetGatewayDevice.WANDevice.*.X_GponInterfaceConfig.TxPower",
    "Device.Optical.Interface.*.TxPower"
  ], age);
  if (h !== null) return Number(h);
  const ct = vpFirst([
    "InternetGatewayDevice.WANDevice.1.X_CT-COM_EponInterfaceConfig.TXPower",
    "InternetGatewayDevice.WANDevice.*.X_CT-COM_EponInterfaceConfig.TXPower"
  ], age);
  if (ct !== null) return vpCtDbm(ct);
  return null;
}
function vpOntTemp(age) {
  const h = vpFirst([
    "InternetGatewayDevice.WANDevice.*.X_GponInterafceConfig.TransceiverTemperature",
    "InternetGatewayDevice.WANDevice.*.X_GponInterfaceConfig.TransceiverTemperature",
    "InternetGatewayDevice.DeviceInfo.TemperatureStatus.TemperatureSensor.*.Value",
    "Device.DeviceInfo.TemperatureStatus.TemperatureSensor.*.Value",
    "Device.Optical.Interface.*.Temperature"
  ], age);
  if (h !== null) return Number(h);
  const ct = vpFirst([
    "InternetGatewayDevice.WANDevice.1.X_CT-COM_EponInterfaceConfig.TransceiverTemperature",
    "InternetGatewayDevice.WANDevice.*.X_CT-COM_EponInterfaceConfig.TransceiverTemperature"
  ], age);
  if (ct !== null) return Number(ct) / 100 - 100;
  return null;
}
function vpRows(paths, age) {
  const out = [];
  const ts = Date.now(age || 3600000);
  for (const p of paths) {
    const d = declare(p, { value: ts });
    if (!d || !d.size) continue;
    for (const x of d) {
      const parts = [];
      for (const child of ["MACAddress", "IPAddress", "HostName"]) {
        const c = declare(x.path + "." + child, { value: ts });
        if (c.size && c.value[0] !== "" && c.value[0] != null)
          parts.push(String(c.value[0]));
      }
      if (parts.length) out.push(parts.join(" | "));
    }
  }
  return out;
}
`.trim();

function script(body) {
  return PRELUDE + "\n\n" + body.trim() + "\n";
}

module.exports = {
  DeviceStatus: script(`
const last = vpNum(vpVal("Events.Inform", 86400000), 0);
const online = last > 0 && last > Date.now() - 300000;
return { writable: false, value: [online ? "online" : "offline", "xsd:string"] };
`),

  WANIP: script(`
const v = vpFirst([
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.ExternalIPAddress",
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.ExternalIPAddress",
  "Device.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.ExternalIPAddress",
  "Device.IP.Interface.*.IPv4Address.*.IPAddress"
], 3600000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  WANMAC: script(`
const v = vpFirst([
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.MACAddress",
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.MACAddress",
  "Device.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.MACAddress",
  "Device.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.MACAddress"
], 3600000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  WANStatus: script(`
const v = vpFirst([
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.ConnectionStatus",
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.ConnectionStatus",
  "Device.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.ConnectionStatus",
  "Device.IP.Interface.*.Status"
], 3600000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  WANMode: script(`
const ppp = vpCount("InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*", 86400000);
const ip = vpCount("InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*", 86400000);
let mode = "Unknown";
if (ppp) mode = "PPPoE";
else if (ip) mode = "IPoE";
return { writable: false, value: [mode, "xsd:string"] };
`),

  WifiSSID: script(`
const v = vpFirst([
  "InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.SSID",
  "Device.WiFi.SSID.*.SSID"
], 3600000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  WifiSSID5G: script(`
const arr = vpAll([
  "InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.SSID",
  "Device.WiFi.SSID.*.SSID"
], 3600000);
const v = arr.length > 1 ? arr[arr.length - 1] : (arr.length ? arr[0] : null);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  WifiChannel: script(`
const v = vpFirst([
  "InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.Channel",
  "Device.WiFi.Radio.*.Channel"
], 3600000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  WifiSecurity: script(`
const v = vpFirst([
  "InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.BeaconType",
  "Device.WiFi.AccessPoint.*.Security.ModeEnabled"
], 3600000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  WifiClients: script(`
let n = vpCount("InternetGatewayDevice.LANDevice.*.Hosts.Host.*", 3600000);
if (!n) n = vpCount("Device.Hosts.Host.*", 3600000);
if (!n) n = vpCount("Device.WiFi.AccessPoint.*.AssociatedDevice.*", 3600000);
return { writable: false, value: [n, "xsd:unsignedInt"] };
`),

  Uptime: script(`
const v = vpFirst([
  "InternetGatewayDevice.DeviceInfo.UpTime",
  "Device.DeviceInfo.UpTime"
], 3600000);
return { writable: false, value: [vpNum(v), "xsd:unsignedInt"] };
`),

  ActiveWANConnections: script(`
let n = vpCount("InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*", 86400000);
n += vpCount("InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*", 86400000);
if (!n) n = vpCount("Device.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*", 86400000);
return { writable: false, value: [n, "xsd:unsignedInt"] };
`),

  CPUUsage: script(`
const v = vpFirst(["Device.DeviceInfo.ProcessStatus.CPUUsage"], 3600000);
return { writable: false, value: [vpNum(v), "xsd:unsignedInt"] };
`),

  FreeMemory: script(`
const v = vpFirst(["Device.DeviceInfo.MemoryStatus.Free"], 3600000);
return { writable: false, value: [vpNum(v), "xsd:unsignedInt"] };
`),

  TotalMemory: script(`
const v = vpFirst(["Device.DeviceInfo.MemoryStatus.Total"], 86400000);
return { writable: false, value: [vpNum(v), "xsd:unsignedInt"] };
`),

  WANBytesSent: script(`
const v = vpFirst([
  "Device.IP.Interface.*.Stats.BytesSent",
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.EthernetBytesSent"
], 3600000);
return { writable: false, value: [String(vpNum(v)), "xsd:string"] };
`),

  WANBytesReceived: script(`
const v = vpFirst([
  "Device.IP.Interface.*.Stats.BytesReceived",
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.EthernetBytesReceived"
], 3600000);
return { writable: false, value: [String(vpNum(v)), "xsd:string"] };
`),

  LastInform: script(`
const v = vpVal("Events.Inform", 86400000);
if (v == null) return { writable: false, value: ["N/A", "xsd:string"] };
const d = new Date(Number(v));
return { writable: false, value: [isNaN(d.getTime()) ? "N/A" : d.toISOString(), "xsd:string"] };
`),

  SoftwareVersion: script(`
const v = vpFirst([
  "InternetGatewayDevice.DeviceInfo.SoftwareVersion",
  "Device.DeviceInfo.SoftwareVersion"
], 86400000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  FirmwareVersion: script(`
const v = vpFirst([
  "InternetGatewayDevice.DeviceInfo.SoftwareVersion",
  "Device.DeviceInfo.SoftwareVersion"
], 604800000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  HardwareVersion: script(`
const v = vpFirst([
  "InternetGatewayDevice.DeviceInfo.HardwareVersion",
  "Device.DeviceInfo.HardwareVersion"
], 86400000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  Manufacturer: script(`
const v = vpFirst([
  "InternetGatewayDevice.DeviceInfo.Manufacturer",
  "Device.DeviceInfo.Manufacturer"
], 86400000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  ModelName: script(`
const v = vpFirst([
  "InternetGatewayDevice.DeviceInfo.ModelName",
  "Device.DeviceInfo.ModelName"
], 86400000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  SerialNumber: script(`
const v = vpFirst(["DeviceID.SerialNumber"], 86400000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  ProductClass: script(`
const v = vpFirst(["DeviceID.ProductClass"], 86400000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  OUI: script(`
const v = vpFirst(["DeviceID.OUI"], 86400000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  InformInterval: script(`
const v = vpFirst([
  "InternetGatewayDevice.ManagementServer.PeriodicInformInterval",
  "Device.ManagementServer.PeriodicInformInterval"
], 86400000);
return { writable: false, value: [vpNum(v), "xsd:unsignedInt"] };
`),

  ConnectionRequestURL: script(`
const v = vpFirst([
  "InternetGatewayDevice.ManagementServer.ConnectionRequestURL",
  "Device.ManagementServer.ConnectionRequestURL"
], 86400000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  ACSURL: script(`
const v = vpFirst([
  "InternetGatewayDevice.ManagementServer.URL",
  "Device.ManagementServer.URL"
], 86400000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  LanIP: script(`
const v = vpFirst([
  "InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceIPAddress",
  "Device.LAN.IPAddress",
  "Device.IP.Interface.*.IPv4Address.*.IPAddress"
], 86400000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  PPPoEUsername: script(`
const v = vpFirst([
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.Username",
  "Device.PPP.Interface.*.Username"
], 86400000);
return { writable: false, value: [vpStr(v), "xsd:string"] };
`),

  DeviceModel: script(`
const manufacturer = vpFirst([
  "InternetGatewayDevice.DeviceInfo.Manufacturer",
  "Device.DeviceInfo.Manufacturer"
], 86400000);
const model = vpFirst([
  "InternetGatewayDevice.DeviceInfo.ModelName",
  "Device.DeviceInfo.ModelName"
], 86400000);
const parts = [manufacturer, model].filter((x) => x != null && x !== "");
return { writable: false, value: [parts.length ? parts.join(" ") : "N/A", "xsd:string"] };
`),

  // --- Redaman / suhu / client (monitoring ONT) ------------------------------
  OpticalRxPower: script(`
const v = vpOpticalRx(3600000);
return {
  writable: false,
  value: [v === null ? "N/A" : v.toFixed(1), "xsd:string"]
};
`),

  OpticalTxPower: script(`
const v = vpOpticalTx(3600000);
return {
  writable: false,
  value: [v === null ? "N/A" : v.toFixed(2), "xsd:string"]
};
`),

  OntTemperature: script(`
const v = vpOntTemp(3600000);
return {
  writable: false,
  value: [v === null ? "N/A" : v.toFixed(1), "xsd:string"]
};
`),

  // IPv6 WAN (lintas-vendor); read-only, N/A kalau tidak ada, tidak error.
  WANIPv6: script(`
const v = vpFirst([
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.ExternalIPv6Address",
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.X_HW_ExternalIPv6Address",
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.X_HW_ExternalIPv6Address",
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.IPv6Address.*.IPAddress",
  "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.IPv6Address.*.IPAddress",
  "InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.*.IPv6Address.*.IPAddress",
  "Device.IP.Interface.*.IPv6Address.*.IPAddress",
  "Device.PPP.Interface.*.IPv6Address.*.IPAddress"
], 3600000);
return { writable: false, value: [vpStr(v, "N/A"), "xsd:string"] };
`),

  ConnectedClients: script(`
let n = vpCount("InternetGatewayDevice.LANDevice.*.Hosts.Host.*", 3600000);
if (!n) n = vpCount("Device.Hosts.Host.*", 3600000);
if (!n) n = vpCount("InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.AssociatedDevice.*", 3600000);
if (!n) n = vpCount("Device.WiFi.AccessPoint.*.AssociatedDevice.*", 3600000);
return { writable: false, value: [n, "xsd:unsignedInt"] };
`),

  ConnectedDevices: script(`
const rows = vpRows([
  "InternetGatewayDevice.LANDevice.*.Hosts.Host.*",
  "Device.Hosts.Host.*",
  "InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.AssociatedDevice.*",
  "Device.WiFi.AccessPoint.*.AssociatedDevice.*"
], 3600000);
return { writable: false, value: [rows.length ? rows.join("; ") : "N/A", "xsd:string"] };
`),

  // --- Ringkasan tambahan untuk panel monitoring ------------------------------
  WifiNetworkList: script(`
const out = [];
const ts = Date.now(3600000);
const d = declare("InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.SSID", { value: ts });
if (d && d.size) {
  for (const p of d) {
    const m = p.path.match(/WLANConfiguration\\.(\\d+)\\.SSID$/);
    if (m) out.push(m[1] + ": " + vpStr(p.value[0]));
  }
}
if (!out.length) {
  const d2 = declare("Device.WiFi.SSID.*.SSID", { value: ts });
  if (d2 && d2.size) {
    for (const p of d2) {
      const m = p.path.match(/SSID\\.(\\d+)\\.SSID$/);
      if (m) out.push(m[1] + ": " + vpStr(p.value[0]));
    }
  }
}
return { writable: false, value: [out.length ? out.join("; ") : "N/A", "xsd:string"] };
`),

  UptimeText: script(`
const raw = vpFirst([
  "InternetGatewayDevice.DeviceInfo.UpTime",
  "Device.DeviceInfo.UpTime"
], 3600000);
const total = raw == null || raw === "" ? NaN : Number(raw);
if (!isFinite(total) || total <= 0)
  return { writable: false, value: ["N/A", "xsd:string"] };
const days = Math.floor(total / 86400);
const hours = Math.floor((total % 86400) / 3600);
const minutes = Math.floor((total % 3600) / 60);
const parts = [];
if (days) parts.push(days + " hari");
if (hours) parts.push(hours + " jam");
parts.push(minutes + " menit");
return { writable: false, value: [parts.join(" "), "xsd:string"] };
`),

  OpticalQuality: script(`
const n = vpOpticalRx(3600000);
let label = "N/A";
if (n !== null && isFinite(n)) {
  if (n >= -25) label = "Baik";
  else if (n >= -27) label = "Waspada";
  else label = "Buruk";
}
return { writable: false, value: [label, "xsd:string"] };
`),

  TemperatureStatus: script(`
const n = vpOntTemp(3600000);
let label = "N/A";
if (n !== null && isFinite(n)) {
  if (n < 50) label = "Normal";
  else if (n <= 60) label = "Waspada";
  else label = "Panas";
}
return { writable: false, value: [label, "xsd:string"] };
`),
};
