// =============================================================================
//  lintasjbACS — Provision: set_parameter
//  Menetapkan satu atau lebih parameter secara generik.
//  Args: pasangan [path, value, path, value, ...]
//  CATATAN: preset ini dinonaktifkan secara default.
// =============================================================================

if (args.length < 2) {
  log("set_parameter: butuh minimal satu pasangan path/value");
} else {
  for (let i = 0; i + 1 < args.length; i += 2) {
    const path = String(args[i] || "").trim();
    const value = args[i + 1];
    if (!path) continue;
    declare(path, null, { value: value });
    log("set_parameter: " + path + " = " + value);
  }
}
