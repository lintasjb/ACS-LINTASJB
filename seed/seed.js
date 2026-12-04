"use strict";

// =============================================================================
//  lintasjbACS — seed database GenieACS
//  Idempoten: secara default hanya menambah dokumen yang belum ada sehingga
//  perubahan dari UI tidak tertimpa. Set SEED_OVERWRITE=true untuk menimpa
//  preset/provision/virtual parameter/konfigurasi UI.
// =============================================================================

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { MongoClient } = require("mongodb");

const buildPresets = require("./data/presets");
const virtualParameters = require("./data/virtual-parameters");
const uiConfig = require("./data/ui-config");

const MONGODB_URL =
  process.env.MONGODB_CONNECTION_URL || "mongodb://mongo:27017/genieacs";
const OVERWRITE = String(process.env.SEED_OVERWRITE || "false") === "true";
const FORCE_USERS = String(process.env.SEED_FORCE_USERS || "false") === "true";

const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const OPERATOR_USER = process.env.OPERATOR_USER || "operator";
const OPERATOR_PASSWORD = process.env.OPERATOR_PASSWORD || "";
const VIEWER_USER = process.env.VIEWER_USER || "viewer";
const VIEWER_PASSWORD = process.env.VIEWER_PASSWORD || "";

const PROVISION_DIR = path.join(__dirname, "data", "provisions");
const PROVISION_NAMES = [
  "bootstrap",
  "default",
  "inform",
  "connection_request",
  "virtual_params",
  "vendor_tags",
  "wifi_config",
  "pppoe_config",
  "wifi_set",
  "pppoe_set",
  "firmware_upgrade",
  "set_parameter",
  "reboot",
  "factory_reset",
  "refresh_all",
];

function log(message) {
  console.log(`[lintasjbACS seed] ${message}`);
}

function hashPassword(password, salt) {
  return crypto
    .pbkdf2Sync(password, salt, 10000, 128, "sha512")
    .toString("hex");
}

function randomPassword() {
  return crypto.randomBytes(12).toString("base64url");
}

async function upsertDoc(collection, id, doc) {
  if (OVERWRITE) {
    await collection.replaceOne({ _id: id }, Object.assign({ _id: id }, doc), {
      upsert: true,
    });
    return "overwritten";
  }

  const res = await collection.updateOne(
    { _id: id },
    { $setOnInsert: Object.assign({ _id: id }, doc) },
    { upsert: true },
  );
  return res.upsertedCount ? "created" : "kept";
}

async function ensureUser(collection, username, password, roles) {
  if (!username) return null;
  if (!password) {
    password = randomPassword();
    log(
      `PERINGATAN: password untuk user '${username}' tidak di-set. ` +
        `Password acak dibuat: ${password} (ubah setelah login!)`,
    );
  }

  const existing = await collection.findOne({ _id: username });
  if (existing && !FORCE_USERS) {
    log(`User '${username}' sudah ada, dibiarkan.`);
    return "kept";
  }

  const salt = crypto.randomBytes(64).toString("hex");
  const hash = hashPassword(password, salt);

  await collection.updateOne(
    { _id: username },
    { $set: { password: hash, salt: salt, roles: roles.join(",") } },
    { upsert: true },
  );

  log(
    existing
      ? `User '${username}' diperbarui (password di-reset).`
      : `User '${username}' dibuat (role: ${roles.join(",")}).`,
  );
  return existing ? "updated" : "created";
}

function getPermissions() {
  const resources = {
    admin: [
      "devices",
      "faults",
      "files",
      "presets",
      "provisions",
      "config",
      "permissions",
      "users",
      "virtualParameters",
    ],
    operator: [
      "devices",
      "faults",
      "files",
      "presets",
      "provisions",
      "config",
      "virtualParameters",
    ],
    viewer: [
      "devices",
      "faults",
      "files",
      "presets",
      "provisions",
      "config",
      "virtualParameters",
    ],
  };

  const access = {
    admin: 3,
    operator: 2,
    viewer: 1,
  };

  const list = [];
  for (const role of Object.keys(resources)) {
    for (const resource of resources[role]) {
      let level = access[role];
      // Operator hanya boleh membaca konfigurasi/preset/provision/vparam.
      if (
        role === "operator" &&
        ["presets", "provisions", "config", "virtualParameters"].includes(
          resource,
        )
      ) {
        level = 1;
      }
      const doc = {
        _id: `${role}:${resource}:${level}`,
        role: role,
        resource: resource,
        access: level,
        filter: "true",
      };
      // Hanya admin yang perlu validasi penuh saat menulis.
      if (level === 3) doc.validate = "true";
      list.push(doc);
    }
  }
  return list;
}

async function main() {
  log(`Menghubungi MongoDB: ${MONGODB_URL.replace(/\/\/[^@]*@/, "//***@")}`);

  const client = new MongoClient(MONGODB_URL, {
    serverSelectionTimeoutMS: 15000,
  });
  await client.connect();
  const db = client.db();

  const users = db.collection("users");
  const permissions = db.collection("permissions");
  const presets = db.collection("presets");
  const provisions = db.collection("provisions");
  const virtualParams = db.collection("virtualParameters");
  const config = db.collection("config");

  // --- Users ---------------------------------------------------------------
  await ensureUser(users, ADMIN_USER, ADMIN_PASSWORD, ["admin"]);
  if (OPERATOR_PASSWORD)
    await ensureUser(users, OPERATOR_USER, OPERATOR_PASSWORD, ["operator"]);
  if (VIEWER_PASSWORD)
    await ensureUser(users, VIEWER_USER, VIEWER_PASSWORD, ["viewer"]);

  // --- Permissions ---------------------------------------------------------
  const permissionDocs = getPermissions();
  if (OVERWRITE) {
    await permissions.deleteMany({
      role: { $in: ["admin", "operator", "viewer"] },
    });
  }
  for (const doc of permissionDocs) {
    const { _id, ...rest } = doc;
    await upsertDoc(permissions, _id, rest);
  }
  log(`${permissionDocs.length} permission diproses.`);

  // --- Provisions ----------------------------------------------------------
  for (const name of PROVISION_NAMES) {
    const file = path.join(PROVISION_DIR, `${name}.js`);
    if (!fs.existsSync(file)) {
      log(`PERINGATAN: provision '${name}' tidak ditemukan di ${file}`);
      continue;
    }
    const script = fs.readFileSync(file, "utf8");
    const result = await upsertDoc(provisions, name, { script });
    log(`Provision '${name}': ${result}.`);
  }

  // --- Virtual parameters --------------------------------------------------
  for (const name of Object.keys(virtualParameters)) {
    const result = await upsertDoc(virtualParams, name, {
      script: virtualParameters[name],
    });
    log(`Virtual parameter '${name}': ${result}.`);
  }

  // --- Presets -------------------------------------------------------------
  const presetDocs = buildPresets({
    informInterval: process.env.DEFAULT_INFORM_INTERVAL || "300",
    timezone: process.env.DEFAULT_TIMEZONE || "",
    ntp: process.env.DEFAULT_NTP || "",
    acsUrl: process.env.ACS_PUBLIC_URL || "",
  });

  for (const preset of presetDocs) {
    const { _id, ...rest } = preset;
    const result = await upsertDoc(presets, _id, rest);
    log(`Preset '${_id}': ${result}.`);
  }

  // --- UI config -----------------------------------------------------------
  for (const entry of uiConfig) {
    const { _id, ...rest } = entry;
    await upsertDoc(config, _id, rest);
  }
  log(`${uiConfig.length} konfigurasi UI diproses.`);

  // --- Penanda seed --------------------------------------------------------
  // Disimpan di koleksi terpisah: setiap dokumen pada koleksi `config` dibaca
  // GenieACS UI sebagai ekspresi, sehingga penanda non-ekspresi akan membuat
  // worker UI crash.
  const meta = db.collection("lintasjbacsMeta");
  await meta.updateOne(
    { _id: "seed" },
    {
      $set: {
        name: "lintasjbACS",
        seededAt: new Date().toISOString(),
        overwrite: OVERWRITE,
      },
    },
    { upsert: true },
  );

  await client.close();
  log("Selesai.");
}

main().catch((err) => {
  console.error("[lintasjbACS seed] GAGAL:", err);
  process.exit(1);
});
