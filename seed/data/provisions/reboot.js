// =============================================================================
//  lintasjbACS — Provision: reboot
//  Memicu reboot perangkat. Args: [0] delay detik (opsional).
//  CATATAN: preset ini dinonaktifkan secara default.
// =============================================================================

const delay = parseInt(args[0], 10) || 0;
declare("Reboot", null, { value: Date.now() - delay * 1000 });
log("reboot: perintah reboot dikirim");
