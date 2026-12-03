// =============================================================================
//  lintasjbACS — Provision: vendor_tags
//  Menandai perangkat berdasarkan vendor ONT/ONU untuk filter Overview.
//  Tag: vendor_huawei, vendor_fiberhome, vendor_zte, vendor_nokia,
//       vendor_china_mobile, vendor_zimlink, vendor_cdata, vendor_vsol
// =============================================================================

function vpFirst(paths) {
  for (const p of paths) {
    const d = declare(p, { value: Date.now(86400000) });
    if (d && d.size && d.value[0]) return String(d.value[0]);
  }
  return "";
}

const manufacturer = vpFirst([
  "VirtualParameters.Manufacturer",
  "InternetGatewayDevice.DeviceInfo.Manufacturer",
  "Device.DeviceInfo.Manufacturer",
]);
const productClass = vpFirst([
  "VirtualParameters.ProductClass",
  "DeviceID.ProductClass",
]);
const oui = vpFirst([
  "VirtualParameters.OUI",
  "InternetGatewayDevice.DeviceInfo.ManufacturerOUI",
  "DeviceID.OUI",
]);

const hay = (manufacturer + " " + productClass + " " + oui).toUpperCase();

const vendors = [
  { tag: "huawei", keys: ["HUAWEI", "00259E"] },
  { tag: "fiberhome", keys: ["FIBERHOME", "FIBER HOME", "FHTT"] },
  { tag: "zte", keys: ["ZTE"] },
  { tag: "nokia", keys: ["NOKIA", "ALCATEL", "5078CA"] },
  { tag: "china_mobile", keys: ["CHINA MOBILE", "CMCC", "38595F"] },
  { tag: "zimlink", keys: ["ZIMLINK"] },
  { tag: "cdata", keys: ["CDATA"] },
  { tag: "vsol", keys: ["VSOL"] },
];

const now = Date.now();
for (const v of vendors) {
  const path = "Tags.vendor_" + v.tag;
  if (v.keys.some((k) => hay.includes(k))) {
    declare(path, null, { value: true });
  } else {
    clear(path, now);
  }
}

log("vendor_tags: " + (manufacturer || "unknown") + " / " + (productClass || "-"));
