'use strict';

// =============================================================================
//  lintasjbACS — Portal Pelanggan
//  Pelanggan hanya bisa: login, melihat status ONT (uptime, redaman, suhu),
//  melihat pemakaian & perangkat terhubung, mengubah nama/kata sandi WiFi,
//  dan reboot ONT. Tidak ada akses ke parameter TR-069 lain.
//
//  Tanpa dependensi eksternal (Node.js >= 20).
//  Parameter ditulis lewat provision `wifi_set` yang sudah teruji di Panel ONT,
//  sehingga hanya path yang benar-benar ada di perangkat yang diubah.
// =============================================================================

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const CFG = {
  port: Number(process.env.PORT || 8090),
  nbi: String(process.env.NBI_URL || 'http://genieacs-nbi:7557').replace(/\/+$/, ''),
  dataDir: process.env.DATA_DIR || '/data',
  brand: process.env.BRAND_NAME || 'LINTAS JARINGAN BERSAMA',
  support: process.env.PORTAL_SUPPORT_TEXT || 'Hubungi admin Lintas Jaringan Bersama bila perlu bantuan.',
  cookieSecure: String(process.env.PORTAL_COOKIE_SECURE || 'true') === 'true',
  sessionTtlMs: Number(process.env.PORTAL_SESSION_MINUTES || 30) * 60 * 1000,
  initialMode: String(process.env.PORTAL_INITIAL_PASSWORD_MODE || 'serial6'),
  initialFixed: String(process.env.PORTAL_INITIAL_PASSWORD || ''),
  maxLoginFails: Number(process.env.PORTAL_MAX_LOGIN_FAILS || 10),
};

const PUBLIC_DIR = path.join(__dirname, 'public');
const USERS_FILE = path.join(CFG.dataDir, 'customers.json');
const AUDIT_FILE = path.join(CFG.dataDir, 'audit.log');
const COOKIE_NAME = 'ljb_portal';
const SESSION_GRACE_MS = CFG.sessionTtlMs;

// ---------------------------------------------------------------------------
//  Utilitas umum
// ---------------------------------------------------------------------------
function log() {
  const args = Array.from(arguments);
  console.log(new Date().toISOString(), ...args);
}

function normalizeUser(value) {
  return String(value || '').trim().toLowerCase();
}

function nowMs() {
  return Date.now();
}

function timingSafeEqualStr(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

// ---------------------------------------------------------------------------
//  Akun pelanggan (file JSON, bukan Mongo, agar portal tetap ringan)
// ---------------------------------------------------------------------------
let users = {};

function loadUsers() {
  try {
    fs.mkdirSync(CFG.dataDir, { recursive: true });
    if (fs.existsSync(USERS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
      users = parsed && typeof parsed.users === 'object' ? parsed.users : {};
    }
  } catch (err) {
    log('[portal] gagal membaca customers.json:', err.message);
    users = {};
  }
}

function saveUsers() {
  const tmp = USERS_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, updatedAt: nowMs(), users }, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  fs.renameSync(tmp, USERS_FILE);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 32);
  return 'scrypt$' + salt.toString('base64') + '$' + hash.toString('base64');
}

function verifyPassword(password, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const salt = Buffer.from(parts[1], 'base64');
    const expected = Buffer.from(parts[2], 'base64');
    const actual = crypto.scryptSync(String(password), salt, expected.length);
    return crypto.timingSafeEqual(actual, expected);
  } catch (err) {
    return false;
  }
}

function deviceSerial(device) {
  const sn = device && device.DeviceID && device.DeviceID.SerialNumber;
  const direct =
    sn && typeof sn === 'object'
      ? String(sn._value === undefined || sn._value === null ? '' : sn._value)
      : String(sn || '');
  if (direct.trim()) return direct.trim();

  const vpSn =
    device && device.VirtualParameters && device.VirtualParameters.SerialNumber;
  if (vpSn && typeof vpSn === 'object' && vpSn._value) return String(vpSn._value);
  if (vpSn && typeof vpSn === 'string') return vpSn;

  // Sebagian ONT (mis. CIOT/ZTE) tidak mengirim DeviceID.SerialNumber.
  // DeviceID.ID berformat "<OUI>-<ProductClass>-<Serial>"; ambil bagian akhir.
  const id = String((device && device._id) || '');
  const parts = id.split('-');
  return parts.length >= 2 ? parts[parts.length - 1] : '';
}

function initialPasswordFor(device) {
  if (CFG.initialMode === 'fixed' && CFG.initialFixed) return CFG.initialFixed;
  const cleaned = deviceSerial(device).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return cleaned.slice(-6) || 'LINTAS';
}

function ensureAccount(userKey, username, device) {
  let account = users[userKey];
  if (!account) {
    account = {
      username: String(username),
      deviceId: device._id,
      serial: deviceSerial(device),
      passwordHash: hashPassword(initialPasswordFor(device)),
      createdAt: nowMs(),
      lastLoginAt: 0,
      lastChangeAt: 0,
    };
    users[userKey] = account;
    saveUsers();
    log('[portal] akun baru:', userKey, '->', device._id);
  } else if (account.deviceId !== device._id) {
    account.deviceId = device._id;
    saveUsers();
  }
  return account;
}

// ---------------------------------------------------------------------------
//  Klien NBI GenieACS
// ---------------------------------------------------------------------------
const LIST_PROJECTION = [
  'DeviceID.ID',
  'DeviceID.SerialNumber',
  'Events.Inform',
  'VirtualParameters.SerialNumber',
  'VirtualParameters.PPPoEUsername',
  'VirtualParameters.DeviceStatus',
  'VirtualParameters.WifiSSID',
  'VirtualParameters.WifiSSID5G',
  'VirtualParameters.OpticalRxPower',
  'VirtualParameters.OpticalTxPower',
  'VirtualParameters.OntTemperature',
  'VirtualParameters.Manufacturer',
  'VirtualParameters.ModelName',
].join(',');

async function nbiFetch(pathname, options) {
  const opts = Object.assign({}, options);
  opts.headers = Object.assign({ Accept: 'application/json' }, opts.headers || {});
  opts.signal = AbortSignal.timeout(20000);
  const res = await fetch(CFG.nbi + pathname, opts);
  const text = await res.text();
  if (!res.ok) {
    const err = new Error('NBI ' + res.status + ': ' + text.slice(0, 200));
    err.status = 502;
    throw err;
  }
  try {
    return text ? JSON.parse(text) : null;
  } catch (err) {
    return null;
  }
}

let deviceListCache = { at: 0, items: [] };

async function getDeviceList(force) {
  const fresh = nowMs() - deviceListCache.at < 30000;
  if (!force && fresh && deviceListCache.items.length) return deviceListCache.items;
  const list = await nbiFetch(
    '/devices/?' +
      new URLSearchParams({ projection: LIST_PROJECTION, limit: '5000' }).toString(),
  );
  deviceListCache = { at: nowMs(), items: Array.isArray(list) ? list : [] };
  return deviceListCache.items;
}

function parseTimestamp(value) {
  if (value === undefined || value === null || value === '') return 0;
  const n = Number(value);
  if (Number.isFinite(n) && n > 0) return n;
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : 0;
}

function deviceInformTime(device) {
  const inform =
    device && device.Events && device.Events.Inform && device.Events.Inform._value;
  return parseTimestamp(inform);
}

async function findDeviceByPppoe(username) {
  const key = normalizeUser(username);
  if (!key) return null;
  const list = await getDeviceList(false);
  const matches = list.filter(function (d) {
    const vp = d.VirtualParameters || {};
    const pppoe = vp.PPPoEUsername && vp.PPPoEUsername._value;
    return normalizeUser(pppoe) === key;
  });
  if (!matches.length) return null;
  matches.sort(function (a, b) {
    return deviceInformTime(b) - deviceInformTime(a);
  });
  return matches[0];
}

const docCache = new Map();

async function getDeviceDoc(deviceId, force) {
  const cached = docCache.get(deviceId);
  if (!force && cached && nowMs() - cached.at < 20000) return cached.doc;
  const arr = await nbiFetch(
    '/devices/?' + new URLSearchParams({ query: JSON.stringify({ _id: deviceId }) }).toString(),
  );
  const doc = Array.isArray(arr) && arr.length ? arr[0] : null;
  if (!doc) {
    const err = new Error('Perangkat tidak ditemukan');
    err.status = 404;
    throw err;
  }
  if (docCache.size > 30) docCache.clear();
  docCache.set(deviceId, { at: nowMs(), doc });
  return doc;
}

// ---------------------------------------------------------------------------
//  Ekstraksi WiFi dari dokumen perangkat
// ---------------------------------------------------------------------------
function flattenLeaves(node, prefix, out) {
  if (!node || typeof node !== 'object') return out;
  if (Object.prototype.hasOwnProperty.call(node, '_value')) {
    out.set(prefix, node._value);
    return out;
  }
  for (const key of Object.keys(node)) {
    if (key.charAt(0) === '_') continue;
    flattenLeaves(node[key], prefix ? prefix + '.' + key : key, out);
  }
  return out;
}

function isTruthy(value) {
  return /^(true|1)$/i.test(String(value === undefined || value === null ? '' : value));
}

function looksLike5g(root) {
  const std = String(root.standard || '').toLowerCase();
  if (/11ac|11ax|ac|ax/.test(std)) return true;
  if (/5g/.test(std)) return true;
  return Number(root.index) >= 5;
}

function firstNonEmpty(values) {
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (v !== undefined && v !== null && String(v).length > 0) return String(v);
  }
  return '';
}

function extractWifi(doc, flat) {
  flat = flat || flattenLeaves(doc, '', new Map());
  const roots = [];
  const seen = new Set();

  for (const entry of flat) {
    const p = entry[0];
    const m = p.match(/^(InternetGatewayDevice\.LANDevice\.\d+\.WLANConfiguration\.(\d+))\.SSID$/);
    if (!m || seen.has(m[1])) continue;
    seen.add(m[1]);
    roots.push({
      root: m[1],
      index: Number(m[2]),
      ssid: String(entry[1] === undefined || entry[1] === null ? '' : entry[1]),
      password: firstNonEmpty([
        flat.get(m[1] + '.KeyPassphrase'),
        flat.get(m[1] + '.PreSharedKey.1.KeyPassphrase'),
        flat.get(m[1] + '.PreSharedKey.1.PreSharedKey'),
        flat.get('InternetGatewayDevice.DeviceInfo.X_LJB_WifiPassword_' + m[2]),
      ]),
      enable: flat.get(m[1] + '.Enable'),
      standard:
        flat.get(m[1] + '.Standard') ||
        flat.get(m[1] + '.OperatingFrequencyMode') ||
        flat.get(m[1] + '.X_CT-COM_OperatingFrequencyMode') ||
        '',
    });
  }

  if (!roots.length) {
    for (const entry of flat) {
      const p = entry[0];
      const m = p.match(/^(Device\.WiFi\.SSID\.(\d+))\.SSID$/);
      if (!m || seen.has(m[1])) continue;
      seen.add(m[1]);
      roots.push({
        root: m[1],
        index: Number(m[2]),
        ssid: String(entry[1] === undefined || entry[1] === null ? '' : entry[1]),
        password: firstNonEmpty([
          flat.get('Device.WiFi.AccessPoint.' + m[2] + '.Security.KeyPassphrase'),
          flat.get('InternetGatewayDevice.DeviceInfo.X_LJB_WifiPassword_' + m[2]),
        ]),
        enable: flat.get(m[1] + '.Enable'),
        standard: '',
      });
    }
  }

  roots.sort(function (a, b) {
    return a.index - b.index;
  });

  const enabled = roots.filter(function (r) {
    return r.enable === undefined || isTruthy(r.enable);
  });
  const pool = enabled.length ? enabled : roots;

  const band24 = pool.filter(function (r) {
    return !looksLike5g(r);
  });
  const band5 = pool.filter(looksLike5g);

  const selected = [];
  if (band24.length) selected.push(band24[0]);
  if (band5.length) selected.push(band5[0]);
  if (!selected.length && roots.length) selected.push(roots[0]);

  return {
    roots: roots,
    selected: selected,
    bands: selected.map(function (r) {
      return {
        band: looksLike5g(r) ? '5G' : '2.4G',
        ssid: r.ssid,
        password: r.password || '',
        root: r.root,
      };
    }),
  };
}

function toNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function sumCounters(flat, regex) {
  let total = null;
  for (const entry of flat) {
    if (!regex.test(entry[0])) continue;
    const n = toNumber(entry[1]);
    if (n === null) continue;
    total = (total === null ? 0 : total) + n;
  }
  return total;
}

// Klien aktif: Hosts (Active=true) diutamakan, lalu AssociatedDevice WiFi.
function extractClients(flat) {
  const out = [];
  const seen = new Set();
  const inactiveMacs = new Set();
  const wifiMacs = new Set();
  const assocList = [];

  for (const entry of flat) {
    const m = entry[0].match(
      /^(InternetGatewayDevice\.LANDevice\.\d+\.WLANConfiguration\.\d+\.AssociatedDevice\.\d+|Device\.WiFi\.AccessPoint\.\d+\.AssociatedDevice\.\d+)\.(?:AssociatedDevice)?MACAddress$/,
    );
    if (!m) continue;
    const root = m[1];
    const mac = String(entry[1] || '').trim();
    if (!mac) continue;
    wifiMacs.add(mac.toLowerCase());
    assocList.push({
      mac: mac,
      ip: String(
        flat.get(root + '.IPAddress') ||
          flat.get(root + '.AssociatedDeviceIPAddress') ||
          '',
      ).trim(),
      name: String(flat.get(root + '.HostName') || '').trim(),
      connection: 'WiFi',
    });
  }

  function push(item) {
    const key = String(item.mac || item.ip || item.name || '').toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(item);
  }

  for (const entry of flat) {
    const m = entry[0].match(
      /^(InternetGatewayDevice\.LANDevice\.\d+\.Hosts\.Host\.\d+|Device\.Hosts\.Host\.\d+)\.MACAddress$/,
    );
    if (!m) continue;
    const root = m[1];
    const mac = String(entry[1] || '').trim();
    const active = flat.get(root + '.Active');
    if (active !== undefined && !isTruthy(active)) {
      if (mac) inactiveMacs.add(mac.toLowerCase());
      continue;
    }
    const iface = String(flat.get(root + '.InterfaceType') || '').trim();
    const layer2 = String(flat.get(root + '.Layer2Interface') || '').trim();
    let connection = '';
    if (
      /802\.11|wifi|wlan|wireless/i.test(iface) ||
      /WLANConfiguration|WiFi/i.test(layer2) ||
      (mac && wifiMacs.has(mac.toLowerCase()))
    ) {
      connection = 'WiFi';
    } else if (/eth|lan|802\.3/i.test(iface) || /LANEthernet/i.test(layer2)) {
      connection = 'LAN';
    } else if (iface) {
      connection = iface;
    }
    const hostName = String(flat.get(root + '.HostName') || '').trim();
    const vendor = String(flat.get(root + '.VendorClassID') || '').trim();
    push({
      mac: mac,
      ip: String(flat.get(root + '.IPAddress') || '').trim(),
      name: hostName || vendor || '',
      connection: connection,
    });
  }

  // Tambahkan device WiFi dari AssociatedDevice jika belum tercantum di Hosts
  // (dan tidak ditandai Active=false di Hosts).
  for (const item of assocList) {
    if (inactiveMacs.has(item.mac.toLowerCase())) continue;
    push(item);
  }

  out.sort(function (a, b) {
    return String(a.name || a.ip || a.mac).localeCompare(String(b.name || b.ip || b.mac));
  });
  return out.slice(0, 100);
}

// Pemakaian kumulatif (byte) sejak ONT menyala. Tidak semua ONT melaporkan.
function sumHw64Counters(flat, direction) {
  let total = null;
  const rxOrTx = direction === 'rx' ? 'Received' : 'Sent';
  const lowRegex = new RegExp(
    '^(InternetGatewayDevice\\.WANDevice\\.\\d+\\.WANConnectionDevice\\.\\d+\\.WAN(?:PPP|IP)Connection\\.\\d+\\.Stats)\\.X_HW_EthernetBytes' +
      rxOrTx +
      'Low$',
  );
  for (const entry of flat) {
    const m = entry[0].match(lowRegex);
    if (!m) continue;
    const low = toNumber(entry[1]);
    if (low === null) continue;
    const high = toNumber(flat.get(m[1] + '.X_HW_EthernetBytes' + rxOrTx + 'High')) || 0;
    const combined = high * 4294967296 + low;
    total = (total === null ? 0 : total) + combined;
  }
  return total;
}

function extractUsage(flat) {
  // 1. Huawei 64-bit WAN connection counter (menghindari wrap 4 GB).
  let rx = sumHw64Counters(flat, 'rx');
  let tx = sumHw64Counters(flat, 'tx');
  let source = rx !== null || tx !== null ? 'wan' : null;

  // 2. WANCommonInterfaceConfig (umum Huawei/CIOT/ZTE).
  if (rx === null && tx === null) {
    rx = sumCounters(
      flat,
      /^InternetGatewayDevice\.WANDevice\.\d+\.WANCommonInterfaceConfig\.TotalBytesReceived$/,
    );
    tx = sumCounters(
      flat,
      /^InternetGatewayDevice\.WANDevice\.\d+\.WANCommonInterfaceConfig\.TotalBytesSent$/,
    );
    if (rx !== null || tx !== null) source = 'wan';
  }

  // 3. WANPPPConnection / WANIPConnection Stats.EthernetBytesReceived/Sent.
  if (rx === null && tx === null) {
    rx = sumCounters(
      flat,
      /WANConnectionDevice\.\d+\.WAN(?:PPP|IP)Connection\.\d+\.(?:Stats\.)?EthernetBytesReceived$/,
    );
    tx = sumCounters(
      flat,
      /WANConnectionDevice\.\d+\.WAN(?:PPP|IP)Connection\.\d+\.(?:Stats\.)?EthernetBytesSent$/,
    );
    if (rx !== null || tx !== null) source = 'wan';
  }

  // 4. TR-181 IP.Interface Stats.
  if (rx === null && tx === null) {
    rx = sumCounters(flat, /^Device\.IP\.Interface\.\d+\.Stats\.BytesReceived$/);
    tx = sumCounters(flat, /^Device\.IP\.Interface\.\d+\.Stats\.BytesSent$/);
    if (rx !== null || tx !== null) source = 'wan';
  }

  // 5. Fallback lalu lintas WiFi.
  if (rx === null && tx === null) {
    rx = sumCounters(
      flat,
      /^InternetGatewayDevice\.LANDevice\.\d+\.WLANConfiguration\.\d+\.TotalBytesReceived$/,
    );
    tx = sumCounters(
      flat,
      /^InternetGatewayDevice\.LANDevice\.\d+\.WLANConfiguration\.\d+\.TotalBytesSent$/,
    );
    if (rx !== null || tx !== null) source = 'wifi';
  }

  // 6. Fallback counter PON (abaikan sentinel 4294967295 jika 32-bit saturasi).
  if (rx === null && tx === null) {
    rx = sumCounters(
      flat,
      /^InternetGatewayDevice\.WANDevice\.\d+\.(?:X_HW_PonInterface|X_GponInterafceConfig|X_CT-COM_EponInterfaceConfig)\.Stats\.BytesReceived$/,
    );
    tx = sumCounters(
      flat,
      /^InternetGatewayDevice\.WANDevice\.\d+\.(?:X_HW_PonInterface|X_GponInterafceConfig|X_CT-COM_EponInterfaceConfig)\.Stats\.BytesSent$/,
    );
    if (tx === 4294967295) tx = null;
    if (rx === 4294967295) rx = null;
    if (rx !== null || tx !== null) source = 'wan';
  }

  return {
    download: rx,
    upload: tx,
    source: source,
  };
}

function getPathNode(doc, pathStr) {
  let cur = doc;
  const parts = pathStr.split('.');
  for (let i = 0; i < parts.length; i += 1) {
    if (!cur || typeof cur !== 'object') return null;
    cur = cur[parts[i]];
  }
  return cur && typeof cur === 'object' && Object.prototype.hasOwnProperty.call(cur, '_value')
    ? cur
    : null;
}

function extractUptime(doc, online) {
  const node =
    getPathNode(doc, 'InternetGatewayDevice.DeviceInfo.UpTime') ||
    getPathNode(doc, 'Device.DeviceInfo.UpTime');
  if (!node) return null;
  const base = toNumber(node._value);
  if (base === null) return null;
  let seconds = Math.floor(base);
  if (online && node._timestamp) {
    const ts = parseTimestamp(node._timestamp);
    if (ts > 0) {
      const bootEvents = doc && doc.Events ? doc.Events['1_BOOT'] || doc.Events['0_BOOTSTRAP'] : null;
      const bootTs = bootEvents ? parseTimestamp(bootEvents._value || bootEvents) : 0;
      if (!bootTs || ts >= bootTs) {
        seconds += Math.max(0, Math.floor((nowMs() - ts) / 1000));
      }
    }
  }
  return seconds;
}

// ---------------------------------------------------------------------------
//  Sesi & keamanan
// ---------------------------------------------------------------------------
const sessions = new Map();
const loginFails = new Map();

function newSession(username, key) {
  const sid = crypto.randomBytes(32).toString('base64url');
  const session = {
    sid,
    key,
    username,
    csrf: crypto.randomBytes(24).toString('base64url'),
    createdAt: nowMs(),
    lastSeen: nowMs(),
  };
  sessions.set(sid, session);
  return session;
}

function parseCookies(header) {
  const out = {};
  String(header || '')
    .split(';')
    .forEach(function (part) {
      const idx = part.indexOf('=');
      if (idx < 0) return;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k) {
        try {
          out[k] = decodeURIComponent(v);
        } catch (err) {
          out[k] = v;
        }
      }
    });
  return out;
}

function getSession(req) {
  const sid = parseCookies(req.headers.cookie)[COOKIE_NAME];
  if (!sid) return null;
  const session = sessions.get(sid);
  if (!session) return null;
  if (nowMs() - session.lastSeen > SESSION_GRACE_MS) {
    sessions.delete(sid);
    return null;
  }
  session.lastSeen = nowMs();
  return session;
}

function cookieHeader(sid, maxAgeSeconds) {
  const parts = [
    COOKIE_NAME + '=' + encodeURIComponent(sid),
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=' + maxAgeSeconds,
  ];
  if (CFG.cookieSecure) parts.push('Secure');
  return parts.join('; ');
}

function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket.remoteAddress || 'unknown';
}

function failKey(ip, userKey) {
  return ip + '|' + userKey;
}

function isLocked(ip, userKey) {
  const rec = loginFails.get(failKey(ip, userKey));
  return Boolean(rec && rec.lockedUntil && rec.lockedUntil > nowMs());
}

function registerFail(ip, userKey) {
  const key = failKey(ip, userKey);
  const rec = loginFails.get(key) || { count: 0, firstAt: nowMs(), lockedUntil: 0 };
  if (nowMs() - rec.firstAt > 15 * 60 * 1000) {
    rec.count = 0;
    rec.firstAt = nowMs();
  }
  rec.count += 1;
  if (rec.count >= CFG.maxLoginFails) rec.lockedUntil = nowMs() + 15 * 60 * 1000;
  loginFails.set(key, rec);
}

function clearFails(ip, userKey) {
  loginFails.delete(failKey(ip, userKey));
}

setInterval(function () {
  const t = nowMs();
  for (const entry of sessions) {
    if (t - entry[1].lastSeen > SESSION_GRACE_MS) sessions.delete(entry[0]);
  }
  for (const entry of loginFails) {
    const rec = entry[1];
    if (t - rec.firstAt > 60 * 60 * 1000) loginFails.delete(entry[0]);
  }
  for (const entry of rebootCooldown) {
    if (t - entry[1] >= REBOOT_COOLDOWN_MS) rebootCooldown.delete(entry[0]);
  }
}, 60 * 1000).unref();

// ---------------------------------------------------------------------------
//  Audit log (tanpa kata sandi)
// ---------------------------------------------------------------------------
function audit(entry) {
  try {
    fs.appendFileSync(AUDIT_FILE, JSON.stringify(entry) + '\n', 'utf8');
  } catch (err) {
    log('[portal] gagal menulis audit:', err.message);
  }
}

// ---------------------------------------------------------------------------
//  Validasi
// ---------------------------------------------------------------------------
function validateSsid(value) {
  const ssid = String(value === undefined || value === null ? '' : value);
  if (!ssid) return { ok: false, error: 'Nama WiFi tidak boleh kosong.' };
  if (ssid.length > 32) return { ok: false, error: 'Nama WiFi maksimal 32 karakter.' };
  if (ssid !== ssid.trim()) {
    return { ok: false, error: 'Nama WiFi tidak boleh diawali/diakhiri spasi.' };
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f<>"]/.test(ssid)) {
    return { ok: false, error: 'Nama WiFi mengandung karakter yang tidak diperbolehkan.' };
  }
  return { ok: true, value: ssid };
}

function validatePassword(value) {
  const pass = String(value === undefined || value === null ? '' : value);
  if (pass.length < 8 || pass.length > 63) {
    return { ok: false, error: 'Kata sandi WiFi harus 8-63 karakter.' };
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(pass)) {
    return { ok: false, error: 'Kata sandi WiFi mengandung karakter yang tidak diperbolehkan.' };
  }
  if (pass !== pass.trim() && (pass.startsWith(' ') || pass.endsWith(' '))) {
    return { ok: false, error: 'Kata sandi WiFi tidak boleh diawali/diakhiri spasi.' };
  }
  return { ok: true, value: pass };
}

// ---------------------------------------------------------------------------
//  HTTP helpers
// ---------------------------------------------------------------------------
function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function readJson(req, limit) {
  return new Promise(function (resolve, reject) {
    let size = 0;
    const chunks = [];
    req.on('data', function (chunk) {
      size += chunk.length;
      if (size > (limit || 16384)) {
        const err = new Error('Body terlalu besar');
        err.status = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', function () {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (err) {
        const e = new Error('JSON tidak valid');
        e.status = 400;
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

const staticFiles = new Map();

function loadStatic(name, contentType) {
  let file = path.join(PUBLIC_DIR, name);
  if (!fs.existsSync(file)) {
    const brandFile = path.join(__dirname, '..', 'branding', name);
    if (fs.existsSync(brandFile)) file = brandFile;
  }
  staticFiles.set('/' + name, {
    body: fs.readFileSync(file),
    type: contentType,
  });
}

function serveStatic(res, pathname) {
  const entry = staticFiles.get(pathname);
  if (!entry) return false;
  res.writeHead(200, {
    'Content-Type': entry.type,
    'Content-Length': entry.body.length,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
  });
  res.end(entry.body);
  return true;
}

// ---------------------------------------------------------------------------
//  State perangkat untuk pelanggan
// ---------------------------------------------------------------------------
function vpValue(doc, name) {
  const vp = doc && doc.VirtualParameters && doc.VirtualParameters[name];
  if (!vp) return null;
  return vp._value === undefined ? null : vp._value;
}

function latestInform(doc) {
  return Math.max(
    parseTimestamp(doc && doc._lastInform),
    deviceInformTime(doc),
    parseTimestamp(vpValue(doc, 'LastInform')),
  );
}

function isDeviceOnline(doc) {
  const status = String(vpValue(doc, 'DeviceStatus') || '').toLowerCase();
  const inform = latestInform(doc);
  return status === 'online' || (inform > 0 && nowMs() - inform < 5 * 60 * 1000);
}

function bandOf(root) {
  return looksLike5g(root) ? '5G' : '2.4G';
}

function normalizeBand(value) {
  const v = String(value || '').trim().toUpperCase().replace(/\s+/g, '');
  if (v === '2.4G' || v === '2.4' || v === '2.4GHZ' || v === '24G') return '2.4G';
  if (v === '5G' || v === '5' || v === '5GHZ') return '5G';
  return '';
}

function savedWifiPassword(account, band) {
  const map = account && account.wifiPasswords;
  if (!map || typeof map !== 'object') return { value: '', updatedAt: 0 };
  const entry = map[band];
  if (typeof entry === 'string') return { value: entry, updatedAt: 0 };
  if (entry && typeof entry === 'object' && typeof entry.value === 'string') {
    return { value: entry.value, updatedAt: Number(entry.updatedAt) || 0 };
  }
  return { value: '', updatedAt: 0 };
}

async function buildState(session) {
  const account = users[session.key];
  if (!account) return { error: 'Akun tidak ditemukan. Silakan login ulang.' };

  const doc = await getDeviceDoc(account.deviceId, false);
  const flat = flattenLeaves(doc, '', new Map());
  const status = String(vpValue(doc, 'DeviceStatus') || '').toLowerCase();
  const inform = latestInform(doc);
  const online = isDeviceOnline(doc);
  const wifi = extractWifi(doc, flat);
  const clients = extractClients(flat);
  const usage = extractUsage(flat);
  const uptimeSeconds = extractUptime(doc, online);

  return {
    user: { username: account.username },
    device: {
      online: online,
      status: online ? 'online' : status || 'unknown',
      manufacturer: vpValue(doc, 'Manufacturer') || '',
      model: vpValue(doc, 'ModelName') || '',
      rx: vpValue(doc, 'OpticalRxPower'),
      tx: vpValue(doc, 'OpticalTxPower'),
      temperature: vpValue(doc, 'OntTemperature'),
      lastInform: inform || null,
      uptimeSeconds: uptimeSeconds,
      clientCount: clients.length,
    },
    usage: usage,
    clients: clients,
    wifi: {
      editable: wifi.selected.length > 0,
      // Path TR-069 tidak dikirim ke browser; server memilih path dari band.
      bands: wifi.bands.map(function (b) {
        const saved = savedWifiPassword(account, b.band);
        return {
          band: b.band,
          ssid: b.ssid,
          password: saved.value || b.password || '',
        };
      }),
    },
    csrf: session.csrf,
    brand: CFG.brand,
    support: CFG.support,
  };
}

// ---------------------------------------------------------------------------
//  Handler
// ---------------------------------------------------------------------------
async function handleLogin(req, res) {
  const body = await readJson(req);
  const username = String(body.username || '').trim();
  const password = String(body.password || '');
  const key = normalizeUser(username);
  const ip = clientIp(req);

  if (!username || !password) {
    return sendJson(res, 400, { error: 'Username dan kata sandi wajib diisi.' });
  }
  if (isLocked(ip, key)) {
    return sendJson(res, 429, {
      error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.',
    });
  }

  let device = null;
  try {
    device = await findDeviceByPppoe(username);
  } catch (err) {
    log('[portal] NBI error saat login:', err.message);
    return sendJson(res, 503, { error: 'Layanan sedang sibuk. Coba beberapa saat lagi.' });
  }

  if (!device) {
    registerFail(ip, key);
    await new Promise(function (r) {
      setTimeout(r, 250);
    });
    return sendJson(res, 401, {
      error: 'Akun tidak ditemukan. Periksa kembali username PPPoE Anda.',
    });
  }

  const account = ensureAccount(key, username, device);
  if (!verifyPassword(password, account.passwordHash)) {
    registerFail(ip, key);
    await new Promise(function (r) {
      setTimeout(r, 250);
    });
    return sendJson(res, 401, { error: 'Kata sandi salah.' });
  }

  clearFails(ip, key);
  account.lastLoginAt = nowMs();
  saveUsers();

  const session = newSession(account.username, key);
  res.setHeader('Set-Cookie', cookieHeader(session.sid, Math.floor(CFG.sessionTtlMs / 1000)));
  audit({ t: nowMs(), action: 'login', user: key, ip: ip });
  return sendJson(res, 200, { ok: true });
}

async function handleLogout(req, res) {
  const session = getSession(req);
  if (session) {
    sessions.delete(session.sid);
    audit({ t: nowMs(), action: 'logout', user: session.key, ip: clientIp(req) });
  }
  res.setHeader('Set-Cookie', cookieHeader('', 0));
  return sendJson(res, 200, { ok: true });
}

async function handleState(req, res) {
  const session = getSession(req);
  if (!session) return sendJson(res, 401, { error: 'Silakan login.' });
  try {
    const state = await buildState(session);
    if (state.error) return sendJson(res, 401, { error: state.error });
    return sendJson(res, 200, state);
  } catch (err) {
    log('[portal] gagal memuat state:', err.message);
    if (err.status === 404) {
      return sendJson(res, 404, { error: 'Perangkat Anda belum terhubung ke jaringan.' });
    }
    return sendJson(res, 503, { error: 'Gagal membaca data perangkat. Coba lagi.' });
  }
}

async function handleWifi(req, res) {
  const session = getSession(req);
  if (!session) return sendJson(res, 401, { error: 'Silakan login.' });

  const body = await readJson(req);
  if (!body.csrf || !timingSafeEqualStr(body.csrf, session.csrf)) {
    return sendJson(res, 403, { error: 'Sesi tidak valid. Muat ulang halaman.' });
  }

  // Setiap frekuensi diubah terpisah; klien hanya mengirim label band,
  // path TR-069 tetap ditentukan server dari dokumen perangkat.
  const band = normalizeBand(body.band);
  if (!band) {
    return sendJson(res, 400, { error: 'Pilih frekuensi WiFi (2.4G atau 5G).' });
  }

  const rawSsid = String(body.ssid === undefined || body.ssid === null ? '' : body.ssid);
  const rawPassword = String(body.password === undefined || body.password === null ? '' : body.password);
  const wantSsid = rawSsid.length > 0;
  const wantPassword = rawPassword.length > 0;

  if (!wantSsid && !wantPassword) {
    return sendJson(res, 400, { error: 'Tidak ada perubahan untuk disimpan.' });
  }

  let ssid = '';
  if (wantSsid) {
    const check = validateSsid(rawSsid);
    if (!check.ok) return sendJson(res, 400, { error: check.error });
    ssid = check.value;
  }

  let password = '';
  if (wantPassword) {
    const check = validatePassword(rawPassword);
    if (!check.ok) return sendJson(res, 400, { error: check.error });
    password = check.value;
  }

  const account = users[session.key];
  if (!account) return sendJson(res, 401, { error: 'Akun tidak ditemukan.' });

  let doc;
  try {
    doc = await getDeviceDoc(account.deviceId, true);
  } catch (err) {
    log('[portal] gagal membaca perangkat:', err.message);
    return sendJson(res, 404, { error: 'Perangkat Anda belum terhubung ke jaringan.' });
  }

  const wifi = extractWifi(doc);
  if (!wifi.selected.length) {
    return sendJson(res, 409, {
      error: 'Perangkat Anda belum mendukung pengaturan WiFi melalui portal.',
    });
  }

  const target = wifi.selected.find(function (r) {
    return bandOf(r) === band;
  });
  if (!target) {
    return sendJson(res, 404, {
      error: 'WiFi ' + band + ' tidak tersedia pada perangkat Anda.',
    });
  }

  const finalSsid = wantSsid ? ssid : target.ssid;
  if (!finalSsid) {
    return sendJson(res, 400, { error: 'Nama WiFi ' + band + ' wajib diisi.' });
  }
  if (!wantPassword && finalSsid === target.ssid) {
    return sendJson(res, 400, {
      error: 'Nama WiFi ' + band + ' tidak berubah. Tidak ada yang perlu disimpan.',
    });
  }

  // Hanya path WiFi band yang dipilih; band lain tidak disentuh.
  // Catatan: NBI GenieACS 1.2 mengharapkan satu objek task (bukan array),
  // karena NBI mengeset `task.device = deviceId` langsung pada objek root.
  const task = {
    name: 'provisions',
    provisions: [['wifi_set', target.root, finalSsid, wantPassword ? password : '']],
  };

  // Connection request mempercepat penerapan, tetapi bisa menggantung bila ONT
  // tidak terjangkau (CGNAT). Default: cukup tunggu Inform berikutnya (<=60 dtk).
  const wantConnectionRequest =
    String(process.env.PORTAL_CONNECTION_REQUEST || 'false') === 'true';
  const url =
    '/devices/' +
    encodeURIComponent(account.deviceId) +
    '/tasks' +
    (wantConnectionRequest ? '?connection_request' : '');

  let created = null;
  let connectionRequestTimedOut = false;
  try {
    created = await nbiFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(task),
    });
  } catch (err) {
    const aborted = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    if (wantConnectionRequest && aborted) {
      // Task biasanya sudah dibuat sebelum ACS mencoba menghubungi ONT.
      connectionRequestTimedOut = true;
      log('[portal] connection request timeout; task dianggap terkirim:', account.deviceId);
    } else {
      log('[portal] gagal membuat task:', err.message);
      return sendJson(res, 503, {
        error: 'Perubahan belum bisa dikirim ke perangkat. Coba lagi sebentar lagi.',
      });
    }
  }

  const createdList = Array.isArray(created) ? created : created ? [created] : [];
  if (createdList.length) {
    const failed = createdList.filter(function (item) {
      return item && item.status === 'fault';
    });
    if (failed.length) {
      log('[portal] task fault:', JSON.stringify(failed).slice(0, 400));
      return sendJson(res, 502, {
        error: 'Perangkat menolak perubahan. Coba lagi atau hubungi admin.',
      });
    }
  }

  docCache.delete(account.deviceId);
  deviceListCache.at = 0;
  account.lastChangeAt = nowMs();
  if (wantPassword) {
    account.wifiPasswords = account.wifiPasswords || {};
    account.wifiPasswords[band] = { value: password, updatedAt: nowMs() };
  }
  saveUsers();

  audit({
    t: nowMs(),
    action: 'wifi',
    user: session.key,
    ip: clientIp(req),
    band: band,
    ssidChanged: finalSsid !== target.ssid,
    passwordChanged: wantPassword,
  });

  const online = isDeviceOnline(doc);
  const lastPassword = wantPassword
    ? password
    : savedWifiPassword(account, band).value || target.password || '';
  return sendJson(res, 200, {
    ok: true,
    band: band,
    ssid: finalSsid,
    ssidChanged: finalSsid !== target.ssid,
    passwordChanged: wantPassword,
    lastPassword: lastPassword,
    online: online,
    message: connectionRequestTimedOut
      ? 'Perubahan WiFi ' + band + ' disimpan. Akan diterapkan otomatis saat perangkat melapor (maks. 1 menit).'
      : online
        ? 'Perubahan WiFi ' + band + ' dikirim. Akan diterapkan saat perangkat melapor (maks. 1 menit).'
        : 'Perubahan WiFi ' + band + ' disimpan. Akan diterapkan saat perangkat online.',
  });
}

// Reboot ONT: satu-satunya aksi perangkat selain WiFi. Dibatasi agar tidak
// dipakai berulang-ulang (mis. klik ganda atau skrip).
const rebootCooldown = new Map();
const REBOOT_COOLDOWN_MS = 2 * 60 * 1000;

async function handleReboot(req, res) {
  const session = getSession(req);
  if (!session) return sendJson(res, 401, { error: 'Silakan login.' });

  const body = await readJson(req);
  if (!body.csrf || !timingSafeEqualStr(body.csrf, session.csrf)) {
    return sendJson(res, 403, { error: 'Sesi tidak valid. Muat ulang halaman.' });
  }

  if (String(body.action || '') !== 'reboot') {
    return sendJson(res, 400, { error: 'Aksi tidak dikenal.' });
  }

  const account = users[session.key];
  if (!account) return sendJson(res, 401, { error: 'Akun tidak ditemukan.' });

  const last = rebootCooldown.get(session.key) || 0;
  const waitMs = REBOOT_COOLDOWN_MS - (nowMs() - last);
  if (waitMs > 0) {
    return sendJson(res, 429, {
      error: 'Perintah reboot baru saja dikirim. Tunggu ' + Math.ceil(waitMs / 1000) + ' detik.',
    });
  }

  const wantConnectionRequest =
    String(process.env.PORTAL_CONNECTION_REQUEST || 'false') === 'true';
  const url =
    '/devices/' +
    encodeURIComponent(account.deviceId) +
    '/tasks' +
    (wantConnectionRequest ? '?connection_request' : '');

  let created = null;
  let connectionRequestTimedOut = false;
  try {
    created = await nbiFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'reboot' }),
    });
  } catch (err) {
    const aborted = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    if (wantConnectionRequest && aborted) {
      connectionRequestTimedOut = true;
      log('[portal] connection request reboot timeout; task dianggap terkirim:', account.deviceId);
    } else {
      log('[portal] gagal mengirim reboot:', err.message);
      return sendJson(res, 503, {
        error: 'Perintah reboot belum bisa dikirim ke perangkat. Coba lagi sebentar lagi.',
      });
    }
  }

  const createdList = Array.isArray(created) ? created : created ? [created] : [];
  if (createdList.length) {
    const failed = createdList.filter(function (task) {
      return task && task.status === 'fault';
    });
    if (failed.length) {
      log('[portal] reboot fault:', JSON.stringify(failed).slice(0, 400));
      return sendJson(res, 502, {
        error: 'Perangkat menolak perintah reboot. Coba lagi atau hubungi admin.',
      });
    }
  }

  rebootCooldown.set(session.key, nowMs());
  docCache.delete(account.deviceId);
  deviceListCache.at = 0;

  audit({
    t: nowMs(),
    action: 'reboot',
    user: session.key,
    ip: clientIp(req),
    deviceId: account.deviceId,
  });

  return sendJson(res, 200, {
    ok: true,
    message: connectionRequestTimedOut
      ? 'Perintah reboot disimpan. ONT akan restart otomatis saat melapor (maks. 1 menit).'
      : 'Perintah reboot dikirim. ONT akan restart dan internet terputus sementara (biasanya 2-5 menit).',
  });
}

const server = http.createServer(function (req, res) {
  const started = nowMs();
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;

  res.on('finish', function () {
    if (pathname !== '/healthz') {
      log(
        '[portal]',
        req.method,
        pathname,
        res.statusCode,
        (nowMs() - started) + 'ms',
        clientIp(req),
      );
    }
  });

  Promise.resolve()
    .then(async function () {
      if (pathname === '/healthz') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        return res.end('ok\n');
      }

      if (req.method === 'GET' && pathname === '/api/state') return handleState(req, res);

      if (req.method === 'GET' || req.method === 'HEAD') {
        if (pathname === '/' || pathname === '/index.html') {
          return serveStatic(res, '/index.html') || sendJson(res, 404, { error: 'Not found' });
        }
        if (serveStatic(res, pathname)) return;
        return sendJson(res, 404, { error: 'Not found' });
      }

      if (req.method === 'POST') {
        if (pathname === '/api/login') return handleLogin(req, res);
        if (pathname === '/api/logout') return handleLogout(req, res);
        if (pathname === '/api/wifi') return handleWifi(req, res);
        if (pathname === '/api/reboot') return handleReboot(req, res);
      }

      return sendJson(res, 404, { error: 'Not found' });
    })
    .catch(function (err) {
      log('[portal] error:', err && err.stack ? err.stack : err);
      if (!res.headersSent) {
        sendJson(res, err && err.status ? err.status : 500, {
          error: err && err.status ? err.message : 'Terjadi kesalahan pada server.',
        });
      } else {
        res.end();
      }
    });
});

// ---------------------------------------------------------------------------
//  Sinkronisasi akun otomatis dari GenieACS
// ---------------------------------------------------------------------------
async function syncAccounts() {
  try {
    const list = await getDeviceList(true);
    let added = 0;
    for (const device of list) {
      const vp = device.VirtualParameters || {};
      const pppoe = vp.PPPoEUsername && vp.PPPoEUsername._value;
      const key = normalizeUser(pppoe);
      if (!key) continue;
      if (users[key]) {
        if (users[key].deviceId !== device._id) {
          users[key].deviceId = device._id;
        }
        continue;
      }
      ensureAccount(key, String(pppoe), device);
      added += 1;
    }
    if (added) {
      saveUsers();
      log('[portal] sinkronisasi: ' + added + ' akun baru dari ' + list.length + ' perangkat');
    }
  } catch (err) {
    log('[portal] sinkronisasi gagal:', err.message);
  }
}

// ---------------------------------------------------------------------------
//  Bootstrap
// ---------------------------------------------------------------------------
loadUsers();
loadStatic('index.html', 'text/html; charset=utf-8');
loadStatic('app.js', 'application/javascript; charset=utf-8');
loadStatic('style.css', 'text/css; charset=utf-8');
loadStatic('logo.png', 'image/png');
loadStatic('favicon.png', 'image/png');

server.listen(CFG.port, '0.0.0.0', function () {
  log('[portal] berjalan di :' + CFG.port + ' (NBI ' + CFG.nbi + ', data ' + CFG.dataDir + ')');
});

setTimeout(syncAccounts, 3000);
setInterval(syncAccounts, 5 * 60 * 1000).unref();
