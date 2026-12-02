// =============================================================================
//  lintasjbACS — Provision: factory_reset
//  Memicu factory reset perangkat.
//  CATATAN: preset ini dinonaktifkan secara default dan berisiko tinggi.
// =============================================================================

declare("FactoryReset", null, { value: Date.now() });
log("factory_reset: perintah factory reset dikirim");
