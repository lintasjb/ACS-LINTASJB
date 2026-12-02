// Dijalankan otomatis oleh image mongo saat inisialisasi pertama.
// Membuat user aplikasi GenieACS dengan hak akses terbatas pada database ini.
const dbName = process.env.MONGO_DB || "genieacs";
const appUser = process.env.MONGO_APP_USER || "lintasjbacs";
const appPassword = process.env.MONGO_APP_PASSWORD;

if (!appPassword) {
  print("[lintasjbACS] MONGO_APP_PASSWORD kosong, user aplikasi dilewati.");
} else {
  const target = db.getSiblingDB(dbName);
  try {
    target.createUser({
      user: appUser,
      pwd: appPassword,
      roles: [{ role: "readWrite", db: dbName }],
    });
    print(`[lintasjbACS] User MongoDB '${appUser}' dibuat untuk DB '${dbName}'.`);
  } catch (err) {
    if (String(err).indexOf("already exists") >= 0) {
      print(`[lintasjbACS] User MongoDB '${appUser}' sudah ada.`);
    } else {
      throw err;
    }
  }
}
