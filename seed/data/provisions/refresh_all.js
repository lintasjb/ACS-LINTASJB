// =============================================================================
//  lintasjbACS — Provision: refresh_all
//  Menghapus cache data model agar seluruh parameter diambil ulang pada sesi
//  berikutnya. Berat untuk perangkat dengan data model besar.
//  CATATAN: preset ini dinonaktifkan secara default.
// =============================================================================

const now = Date.now();
clear("Device", now);
clear("InternetGatewayDevice", now);
log("refresh_all: cache data model dibersihkan");
