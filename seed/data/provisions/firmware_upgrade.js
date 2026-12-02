// =============================================================================
//  lintasjbACS — Provision: firmware_upgrade
//  Memicu download firmware dari file server GenieACS.
//  Args: [0] fileType (default "1 Firmware Upgrade Image"),
//        [1] fileName (nama file di menu Files),
//        [2] targetFileName (opsional)
//  CATATAN: preset ini dinonaktifkan secara default. Aktifkan pada jendela
//  maintenance dan pastikan FS_URL_PREFIX benar.
// =============================================================================

const fileType = String(args[0] || "1 Firmware Upgrade Image");
const fileName = String(args[1] || "").trim();
const targetFileName = String(args[2] || "").trim() || fileName;

if (!fileName) {
  log("firmware_upgrade: fileName kosong, dilewati");
} else {
  const alias = "Downloads.[FileType:" + fileType + "]";

  declare(alias, { path: 1 }, { path: 1 });
  declare(alias + ".FileName", { value: 1 }, { value: fileName });
  if (targetFileName)
    declare(alias + ".TargetFileName", { value: 1 }, { value: targetFileName });
  declare(alias + ".Download", { value: 1 }, { value: Date.now() });

  log("firmware_upgrade: download dimulai untuk " + fileName);
}
