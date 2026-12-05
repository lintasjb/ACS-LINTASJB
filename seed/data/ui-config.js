"use strict";

// =============================================================================
//  lintasjbACS — konfigurasi UI GenieACS (koleksi `config`, prefix `ui.`)
//  Nilai adalah ekspresi GenieACS (string). Contoh: "'Serial number'".
//  Diambil dari default GenieACS 1.2.16 lalu ditambah virtual parameter.
// =============================================================================

const entries = [
  // --- Filter daftar perangkat ---------------------------------------------
  { _id: "ui.filters.0.label", value: "'Serial number'" },
  { _id: "ui.filters.0.parameter", value: "DeviceID.SerialNumber" },
  { _id: "ui.filters.0.type", value: "'string'" },
  { _id: "ui.filters.1.label", value: "'Product class'" },
  { _id: "ui.filters.1.parameter", value: "DeviceID.ProductClass" },
  { _id: "ui.filters.1.type", value: "'string'" },
  { _id: "ui.filters.2.label", value: "'Tag'" },
  { _id: "ui.filters.2.type", value: "'tag'" },

  // --- Halaman daftar perangkat (index) ------------------------------------
  { _id: "ui.index.0.type", value: "'device-link'" },
  { _id: "ui.index.0.label", value: "'Serial number'" },
  { _id: "ui.index.0.parameter", value: "DeviceID.SerialNumber" },
  { _id: "ui.index.0.components.0.type", value: "'parameter'" },
  { _id: "ui.index.1.label", value: "'Product class'" },
  { _id: "ui.index.1.parameter", value: "DeviceID.ProductClass" },
  { _id: "ui.index.2.label", value: "'Software version'" },
  { _id: "ui.index.2.parameter", value: "VirtualParameters.SoftwareVersion" },
  { _id: "ui.index.3.label", value: "'WAN IP'" },
  { _id: "ui.index.3.parameter", value: "VirtualParameters.WANIP" },
  { _id: "ui.index.4.label", value: "'SSID'" },
  { _id: "ui.index.4.parameter", value: "VirtualParameters.WifiSSID" },
  { _id: "ui.index.5.type", value: "'container'" },
  { _id: "ui.index.5.label", value: "'Last inform'" },
  { _id: "ui.index.5.element", value: "'span.inform'" },
  { _id: "ui.index.5.parameter", value: "DATE_STRING(Events.Inform)" },
  { _id: "ui.index.5.components.0.type", value: "'parameter'" },
  { _id: "ui.index.5.components.1.chart", value: "'online'" },
  { _id: "ui.index.5.components.1.type", value: "'overview-dot'" },
  { _id: "ui.index.6.type", value: "'tags'" },
  { _id: "ui.index.6.label", value: "'Tags'" },
  { _id: "ui.index.6.parameter", value: "Tags" },
  { _id: "ui.index.6.unsortable", value: "true" },
  { _id: "ui.index.6.writable", value: "false" },
  { _id: "ui.index.7.label", value: "'Redaman Rx'" },
  {
    _id: "ui.index.7.parameter",
    value: "VirtualParameters.OpticalRxPower",
  },
  { _id: "ui.index.8.label", value: "'Suhu ONT'" },
  {
    _id: "ui.index.8.parameter",
    value: "VirtualParameters.OntTemperature",
  },
  { _id: "ui.index.9.label", value: "'Client'" },
  {
    _id: "ui.index.9.parameter",
    value: "VirtualParameters.ConnectedClients",
  },
  { _id: "ui.index.10.label", value: "'Vendor'" },
  {
    _id: "ui.index.10.parameter",
    value: "VirtualParameters.Manufacturer",
  },

  // --- Halaman detail perangkat --------------------------------------------
  { _id: "ui.device.0.type", value: "'tags'" },
  // Widget ping dihapus: banyak CPE berada di belakang CGNAT sehingga IP-nya
  // (mis. 10.x.x.x) tidak bisa di-ping dari VPS dan selalu menampilkan error.
  { _id: "ui.device.1.type", value: "'parameter'" },
  { _id: "ui.device.1.parameter", value: "DeviceID.ID" },
  { _id: "ui.device.1.label", value: "'Device ID'" },

  // Ringkasan parameter
  { _id: "ui.device.2.type", value: "'parameter-list'" },

  { _id: "ui.device.2.parameters.0.type", value: "'container'" },
  { _id: "ui.device.2.parameters.0.element", value: "'span.inform'" },
  { _id: "ui.device.2.parameters.0.label", value: "'Last inform'" },
  {
    _id: "ui.device.2.parameters.0.components.0.type",
    value: "'parameter'",
  },
  {
    _id: "ui.device.2.parameters.0.components.1.chart",
    value: "'online'",
  },
  {
    _id: "ui.device.2.parameters.0.components.1.type",
    value: "'overview-dot'",
  },
  {
    _id: "ui.device.2.parameters.0.components.2.type",
    value: "'summon-button'",
  },
  {
    _id: "ui.device.2.parameters.0.components.2.parameters.0",
    value: "InternetGatewayDevice.DeviceInfo.HardwareVersion",
  },
  {
    _id: "ui.device.2.parameters.0.components.2.parameters.1",
    value: "InternetGatewayDevice.DeviceInfo.SoftwareVersion",
  },
  {
    _id: "ui.device.2.parameters.0.components.2.parameters.2",
    value:
      "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.MACAddress",
  },
  {
    _id: "ui.device.2.parameters.0.components.2.parameters.3",
    value:
      "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.ExternalIPAddress",
  },
  {
    _id: "ui.device.2.parameters.0.components.2.parameters.4",
    value: "InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.SSID",
  },
  {
    _id: "ui.device.2.parameters.0.components.2.parameters.5",
    value: "InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.KeyPassphrase",
  },
  {
    _id: "ui.device.2.parameters.0.components.2.parameters.6",
    value: "InternetGatewayDevice.LANDevice.*.Hosts.Host.*.HostName",
  },
  {
    _id: "ui.device.2.parameters.0.components.2.parameters.7",
    value: "InternetGatewayDevice.LANDevice.*.Hosts.Host.*.IPAddress",
  },
  {
    _id: "ui.device.2.parameters.0.components.2.parameters.8",
    value: "InternetGatewayDevice.LANDevice.*.Hosts.Host.*.MACAddress",
  },
  {
    _id: "ui.device.2.parameters.0.components.2.parameters.9",
    value: "InternetGatewayDevice.DeviceInfo.UpTime",
  },
  {
    _id: "ui.device.2.parameters.0.components.2.parameters.10",
    value:
      "InternetGatewayDevice.WANDevice.*.X_GponInterafceConfig.RXPower",
  },
  {
    _id: "ui.device.2.parameters.0.components.2.parameters.11",
    value:
      "InternetGatewayDevice.WANDevice.*.X_GponInterafceConfig.TransceiverTemperature",
  },
  {
    _id: "ui.device.2.parameters.0.components.2.parameters.12",
    value:
      "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.Username",
  },
  {
    _id: "ui.device.2.parameters.0.parameter",
    value: "DATE_STRING(Events.Inform)",
  },

  { _id: "ui.device.2.parameters.1.label", value: "'Serial number'" },
  { _id: "ui.device.2.parameters.1.parameter", value: "DeviceID.SerialNumber" },
  { _id: "ui.device.2.parameters.2.label", value: "'Product class'" },
  { _id: "ui.device.2.parameters.2.parameter", value: "DeviceID.ProductClass" },
  { _id: "ui.device.2.parameters.3.label", value: "'OUI'" },
  { _id: "ui.device.2.parameters.3.parameter", value: "DeviceID.OUI" },
  { _id: "ui.device.2.parameters.4.label", value: "'Manufacturer'" },
  {
    _id: "ui.device.2.parameters.4.parameter",
    value: "VirtualParameters.Manufacturer",
  },
  { _id: "ui.device.2.parameters.5.label", value: "'Hardware version'" },
  {
    _id: "ui.device.2.parameters.5.parameter",
    value: "VirtualParameters.HardwareVersion",
  },
  { _id: "ui.device.2.parameters.6.label", value: "'Software version'" },
  {
    _id: "ui.device.2.parameters.6.parameter",
    value: "VirtualParameters.SoftwareVersion",
  },
  { _id: "ui.device.2.parameters.7.label", value: "'WAN MAC'" },
  { _id: "ui.device.2.parameters.7.parameter", value: "VirtualParameters.WANMAC" },
  { _id: "ui.device.2.parameters.8.label", value: "'WAN IP'" },
  { _id: "ui.device.2.parameters.8.parameter", value: "VirtualParameters.WANIP" },
  { _id: "ui.device.2.parameters.9.label", value: "'WAN status'" },
  {
    _id: "ui.device.2.parameters.9.parameter",
    value: "VirtualParameters.WANStatus",
  },
  { _id: "ui.device.2.parameters.10.label", value: "'WAN mode'" },
  {
    _id: "ui.device.2.parameters.10.parameter",
    value: "VirtualParameters.WANMode",
  },
  { _id: "ui.device.2.parameters.11.label", value: "'WiFi SSID'" },
  {
    _id: "ui.device.2.parameters.11.parameter",
    value: "VirtualParameters.WifiSSID",
  },
  { _id: "ui.device.2.parameters.12.label", value: "'WiFi 5G SSID'" },
  {
    _id: "ui.device.2.parameters.12.parameter",
    value: "VirtualParameters.WifiSSID5G",
  },
  { _id: "ui.device.2.parameters.13.label", value: "'WiFi channel'" },
  {
    _id: "ui.device.2.parameters.13.parameter",
    value: "VirtualParameters.WifiChannel",
  },
  { _id: "ui.device.2.parameters.14.label", value: "'WiFi security'" },
  {
    _id: "ui.device.2.parameters.14.parameter",
    value: "VirtualParameters.WifiSecurity",
  },
  { _id: "ui.device.2.parameters.15.label", value: "'WiFi clients'" },
  {
    _id: "ui.device.2.parameters.15.parameter",
    value: "VirtualParameters.WifiClients",
  },
  { _id: "ui.device.2.parameters.16.label", value: "'Uptime (s)'" },
  { _id: "ui.device.2.parameters.16.parameter", value: "VirtualParameters.Uptime" },
  { _id: "ui.device.2.parameters.17.label", value: "'Status'" },
  {
    _id: "ui.device.2.parameters.17.parameter",
    value: "VirtualParameters.DeviceStatus",
  },
  { _id: "ui.device.2.parameters.18.label", value: "'Active WAN'" },
  {
    _id: "ui.device.2.parameters.18.parameter",
    value: "VirtualParameters.ActiveWANConnections",
  },
  { _id: "ui.device.2.parameters.19.label", value: "'CPU usage (%)'" },
  {
    _id: "ui.device.2.parameters.19.parameter",
    value: "VirtualParameters.CPUUsage",
  },
  { _id: "ui.device.2.parameters.20.label", value: "'Free memory'" },
  {
    _id: "ui.device.2.parameters.20.parameter",
    value: "VirtualParameters.FreeMemory",
  },
  { _id: "ui.device.2.parameters.21.label", value: "'Inform interval'" },
  {
    _id: "ui.device.2.parameters.21.parameter",
    value: "VirtualParameters.InformInterval",
  },
  { _id: "ui.device.2.parameters.22.label", value: "'Redaman Rx'" },
  {
    _id: "ui.device.2.parameters.22.parameter",
    value: "VirtualParameters.OpticalRxPower",
  },
  { _id: "ui.device.2.parameters.23.label", value: "'Daya Tx'" },
  {
    _id: "ui.device.2.parameters.23.parameter",
    value: "VirtualParameters.OpticalTxPower",
  },
  { _id: "ui.device.2.parameters.24.label", value: "'Suhu ONT'" },
  {
    _id: "ui.device.2.parameters.24.parameter",
    value: "VirtualParameters.OntTemperature",
  },
  { _id: "ui.device.2.parameters.25.label", value: "'Client terhubung'" },
  {
    _id: "ui.device.2.parameters.25.parameter",
    value: "VirtualParameters.ConnectedClients",
  },
  { _id: "ui.device.2.parameters.26.label", value: "'Daftar client'" },
  {
    _id: "ui.device.2.parameters.26.parameter",
    value: "VirtualParameters.ConnectedDevices",
  },
  { _id: "ui.device.2.parameters.27.label", value: "'PPPoE user'" },
  {
    _id: "ui.device.2.parameters.27.parameter",
    value: "VirtualParameters.PPPoEUsername",
  },
  { _id: "ui.device.2.parameters.28.label", value: "'Uptime (teks)'" },
  {
    _id: "ui.device.2.parameters.28.parameter",
    value: "VirtualParameters.UptimeText",
  },
  { _id: "ui.device.2.parameters.29.label", value: "'Kualitas redaman'" },
  {
    _id: "ui.device.2.parameters.29.parameter",
    value: "VirtualParameters.OpticalQuality",
  },
  { _id: "ui.device.2.parameters.30.label", value: "'Status suhu'" },
  {
    _id: "ui.device.2.parameters.30.parameter",
    value: "VirtualParameters.TemperatureStatus",
  },
  { _id: "ui.device.2.parameters.31.label", value: "'Daftar SSID'" },
  {
    _id: "ui.device.2.parameters.31.parameter",
    value: "VirtualParameters.WifiNetworkList",
  },

  // Tabel host LAN
  { _id: "ui.device.3.type", value: "'parameter-table'" },
  { _id: "ui.device.3.label", value: "'Client terhubung (LAN hosts)'" },
  {
    _id: "ui.device.3.parameter",
    value: "InternetGatewayDevice.LANDevice.1.Hosts.Host",
  },
  { _id: "ui.device.3.childParameters.0.label", value: "'Host name'" },
  { _id: "ui.device.3.childParameters.0.parameter", value: "HostName" },
  { _id: "ui.device.3.childParameters.1.label", value: "'IP address'" },
  { _id: "ui.device.3.childParameters.1.parameter", value: "IPAddress" },
  { _id: "ui.device.3.childParameters.2.label", value: "'MAC address'" },
  { _id: "ui.device.3.childParameters.2.parameter", value: "MACAddress" },

  // Faults
  { _id: "ui.device.4.type", value: "'container'" },
  { _id: "ui.device.4.element", value: "'div'" },
  { _id: "ui.device.4.components.0.components.0", value: "'Faults'" },
  { _id: "ui.device.4.components.0.element", value: "'h3'" },
  { _id: "ui.device.4.components.0.type", value: "'container'" },
  { _id: "ui.device.4.components.1.type", value: "'device-faults'" },

  // Semua parameter
  { _id: "ui.device.5.type", value: "'container'" },
  { _id: "ui.device.5.element", value: "'div.container-full-width'" },
  {
    _id: "ui.device.5.components.0.components.0",
    value: "'All parameters'",
  },
  { _id: "ui.device.5.components.0.element", value: "'h3'" },
  { _id: "ui.device.5.components.0.type", value: "'container'" },
  { _id: "ui.device.5.components.1.type", value: "'all-parameters'" },

  // Aksi perangkat (reboot, refresh, dst.)
  { _id: "ui.device.6.type", value: "'device-actions'" },

  // --- Overview -------------------------------------------------------------
  { _id: "ui.overview.charts.online.label", value: "'Online status'" },
  {
    _id: "ui.overview.charts.online.slices.1_onlineNow.color",
    value: "'#16a34a'",
  },
  {
    _id: "ui.overview.charts.online.slices.1_onlineNow.filter",
    value: "Events.Inform > NOW() - 5 * 60 * 1000",
  },
  {
    _id: "ui.overview.charts.online.slices.1_onlineNow.label",
    value: "'Online now'",
  },
  {
    _id: "ui.overview.charts.online.slices.2_past24.color",
    value: "'#dc2626'",
  },
  {
    _id: "ui.overview.charts.online.slices.2_past24.filter",
    value:
      "Events.Inform > (NOW() - 5 * 60 * 1000) - (24 * 60 * 60 * 1000) AND Events.Inform < (NOW() - 5 * 60 * 1000)",
  },
  {
    _id: "ui.overview.charts.online.slices.2_past24.label",
    value: "'Past 24 hours'",
  },
  {
    _id: "ui.overview.charts.online.slices.3_others.color",
    value: "'#991b1b'",
  },
  {
    _id: "ui.overview.charts.online.slices.3_others.filter",
    value:
      "Events.Inform < (NOW() - 5 * 60 * 1000) - (24 * 60 * 60 * 1000)",
  },
  {
    _id: "ui.overview.charts.online.slices.3_others.label",
    value: "'Others'",
  },
  { _id: "ui.overview.groups.online.label", value: "''" },
  { _id: "ui.overview.groups.online.charts.0", value: "'online'" },

  // --- Overview vendor ONT/ONU ----------------------------------------------
  { _id: "ui.overview.groups.vendor.label", value: "'Vendor ONT/ONU'" },
  { _id: "ui.overview.groups.vendor.charts.0", value: "'vendor'" },
  { _id: "ui.overview.charts.vendor.label", value: "'Distribusi vendor'" },
  ...[
    ["huawei", "Huawei", "#0b63ce"],
    ["fiberhome", "FiberHome", "#7c3aed"],
    ["zte", "ZTE", "#dc2626"],
    ["nokia", "Nokia", "#0891b2"],
    ["china_mobile", "China Mobile", "#f59e0b"],
    ["zimlink", "Zimlink", "#10b981"],
    ["cdata", "CData", "#ec4899"],
    ["vsol", "Vsol", "#64748b"],
  ].flatMap(([tagName, label, color]) => [
    {
      _id: `ui.overview.charts.vendor.slices.${tagName}.filter`,
      // Tag adalah parameter boolean; ekspresi harus berupa predikat, bukan
      // nama parameter saja (kalau tidak, endpoint count mengembalikan 500).
      value: `Tags.vendor_${tagName} IS NOT NULL`,
    },
    {
      _id: `ui.overview.charts.vendor.slices.${tagName}.label`,
      value: `'${label}'`,
    },
    {
      _id: `ui.overview.charts.vendor.slices.${tagName}.color`,
      value: `'${color}'`,
    },
  ]),
];

module.exports = entries;
