"use strict";

// =============================================================================
//  lintasjbACS — definisi preset
//  events: objek { "0 BOOTSTRAP": true, ... } (key memakai spasi; GenieACS
//  mengubahnya menjadi underscore saat pencocokan).
//  precondition: ekspresi GenieACS. "false" = preset tampil di UI tetapi tidak
//  dijalankan sampai diaktifkan manual.
// =============================================================================

function preset(id, weight, channel, events, precondition, provision, args) {
  const configuration = { type: "provision", name: provision };
  if (args && args.length) configuration.args = args;
  return {
    _id: id,
    weight: weight,
    channel: channel,
    events: events || {},
    precondition: precondition || "",
    configurations: [configuration],
  };
}

module.exports = function buildPresets(cfg) {
  const informInterval = cfg.informInterval || 300;
  const timezone = cfg.timezone || "";
  const ntp = cfg.ntp || "";
  const acsUrl = cfg.acsUrl || "";

  return [
    // --- Preset otomatis -----------------------------------------------------
    preset(
      "bootstrap",
      0,
      "bootstrap",
      { "0 BOOTSTRAP": true, "1 BOOT": true },
      "",
      "bootstrap",
      [informInterval, timezone, ntp, acsUrl],
    ),
    preset(
      "default",
      10,
      "default",
      {},
      "",
      "default",
      [informInterval, timezone, ntp, acsUrl],
    ),
    preset(
      "inform",
      20,
      "default",
      {},
      "",
      "inform",
      [informInterval],
    ),
    preset(
      "connection-request",
      30,
      "bootstrap",
      { "0 BOOTSTRAP": true, "1 BOOT": true },
      "",
      "connection_request",
      [],
    ),
    preset(
      "virtual-parameters",
      40,
      "default",
      {},
      "",
      "virtual_params",
      [],
    ),
    preset(
      "vendor-tags",
      45,
      "default",
      {},
      "",
      "vendor_tags",
      [],
    ),

    // --- Contoh preset non-aktif (aktifkan dengan mengubah precondition) -----
    preset(
      "example-wifi-config",
      100,
      "wifi_config",
      {},
      "false",
      "wifi_config",
      ["lintasjbACS-WiFi", "GantiPassword123", "1"],
    ),
    preset(
      "example-wifi-config-5g",
      101,
      "wifi_config",
      {},
      "false",
      "wifi_config",
      ["lintasjbACS-WiFi-5G", "GantiPassword123", "2"],
    ),
    preset(
      "example-pppoe-config",
      102,
      "pppoe_config",
      {},
      "false",
      "pppoe_config",
      ["user@isp.example", "GantiPasswordPPP"],
    ),
    preset(
      "example-firmware-upgrade",
      103,
      "firmware_upgrade",
      {},
      "false",
      "firmware_upgrade",
      ["1 Firmware Upgrade Image", "firmware.bin", "firmware.bin"],
    ),
    preset(
      "example-set-parameter",
      104,
      "set_parameter",
      {},
      "false",
      "set_parameter",
      [
        "InternetGatewayDevice.DeviceInfo.Description",
        "Managed by lintasjbACS",
      ],
    ),
    preset(
      "example-reboot",
      105,
      "reboot",
      {},
      "false",
      "reboot",
      [],
    ),
    preset(
      "example-factory-reset",
      106,
      "factory_reset",
      {},
      "false",
      "factory_reset",
      [],
    ),
    preset(
      "example-refresh-all",
      107,
      "refresh_all",
      {},
      "false",
      "refresh_all",
      [],
    ),
  ];
};
