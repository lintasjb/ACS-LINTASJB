"use strict";
// =============================================================================
//  lintasjbACS — Portal Monitoring & Operasional
//  Ringan, tanpa dependency: Node 22 built-in http + fetch.
//  Berbicara ke GenieACS NBI lewat jaringan internal Docker.
// =============================================================================

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const PORT = parseInt(process.env.PORTAL_PORT || "3001", 10);
const NBI = process.env.NBI_URL || "http://genieacs-nbi:7557";
const USER = process.env.ADMIN_USER || "admin";
const PASSWORD = process.env.ADMIN_PASSWORD || "";
const PUBLIC_DIR = path.join(__dirname, "public");

const sessions = new Map();
const SESSION_TTL = 8 * 60 * 60 * 1000;

function json(res, status, body, extraHeaders = {}) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(data),
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  res.end(data);
}

function cookie(req, name) {
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

function authorized(req) {
  const sid = cookie(req, "ljb_sid");
  if (!sid) return false;
  const s = sessions.get(sid);
  if (!s) return false;
  if (Date.now() - s.at > SESSION_TTL) {
    sessions.delete(sid);
    return false;
  }
  return true;
}

function eq(a, b) {
  a = String(a == null ? "" : a);
  b = String(b == null ? "" : b);
  return (
    a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))
  );
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1e6) req.destroy();
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

async function nbi(pathname, options = {}) {
  const url = NBI + pathname;
  const res = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch (_) {
    body = text;
  }
  if (!res.ok) {
    const err = new Error(
      typeof body === "string" ? body : JSON.stringify(body || res.status),
    );
    err.status = res.status;
    throw err;
  }
  return body;
}

// -----------------------------------------------------------------------------
// Ekstraksi parameter dari dokumen perangkat GenieACS
// -----------------------------------------------------------------------------
function flatten(obj, prefix = "", out = {}) {
  for (const [key, value] of Object.entries(obj || {})) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      if (Object.prototype.hasOwnProperty.call(value, "_value")) {
        out[prefix + key] = value._value;
      } else {
        flatten(value, prefix + key + ".", out);
      }
    }
  }
  return out;
}

function findValue(flat, regexes) {
  for (const re of regexes) {
    const hit = Object.keys(flat).find((k) => re.test(k));
    if (hit && flat[hit] !== "" && flat[hit] != null) return String(flat[hit]);
  }
  return "N/A";
}

const VENDORS = [
  { name: "Huawei", oui: ["00259E"], alias: ["huawei"] },
  { name: "FiberHome", oui: ["484754", "FHTT"], alias: ["fiberhome", "fiber home"] },
  { name: "ZTE", oui: ["489D56", "ZTE"], alias: ["zte"] },
  { name: "Nokia", oui: ["5078CA"], alias: ["nokia", "alcatel"] },
  { name: "China Mobile", oui: ["38595F"], alias: ["china mobile", "cmcc"] },
  { name: "Zimlink", oui: [], alias: ["zimlink"] },
  { name: "CData", oui: [], alias: ["cdata"] },
  { name: "Vsol", oui: [], alias: ["vsol"] },
];

function detectVendor(manufacturer, productClass, oui) {
  const hay = `${manufacturer || ""} ${productClass || ""} ${oui || ""}`.toUpperCase();
  for (const v of VENDORS) {
    if (v.oui.some((o) => hay.includes(o.toUpperCase()))) return v.name;
    if ((v.alias || []).some((a) => hay.includes(a.toUpperCase()))) return v.name;
  }
  return "Lainnya";
}

function summarize(device) {
  const flat = flatten(device);
  const lastInform = device._lastInform || "";
  const ageMs = lastInform ? Date.now() - new Date(lastInform).getTime() : Infinity;
  const online = ageMs <= 5 * 60 * 1000;

  const vpClients = flat["VirtualParameters.WifiClients"];
  const clients =
    vpClients != null && vpClients !== ""
      ? Number(vpClients)
      : Object.keys(flat).filter(
          (k) =>
            /(Hosts\.Host\.\d+\.(IPAddress|MACAddress)|AssociatedDevice\.\d+\.MACAddress)/i.test(k),
        ).length;

  const manufacturer = findValue(flat, [
    /VirtualParameters\.Manufacturer$/i,
    /DeviceInfo\.Manufacturer$/i,
  ]);
  const productClass = findValue(flat, [
    /VirtualParameters\.ProductClass$/i,
    /DeviceID\.ProductClass$/i,
  ]);
  const oui = findValue(flat, [
    /VirtualParameters\.OUI$/i,
    /ManufacturerOUI$/i,
    /DeviceID\.OUI$/i,
  ]);
  const serial = findValue(flat, [
    /VirtualParameters\.SerialNumber$/i,
    /DeviceInfo\.SerialNumber$/i,
    /DeviceID\.SerialNumber$/i,
  ]);

  return {
    id: device._id,
    serial: serial !== "N/A" ? serial : device._id,
    productClass,
    manufacturer,
    oui,
    vendor: detectVendor(manufacturer, productClass, oui),
    wanIp: findValue(flat, [
      /WANIPConnection\.\d+\.ExternalIPAddress$/i,
      /WANPPPConnection\.\d+\.ExternalIPAddress$/i,
      /IP\.Interface\.\d+\.IPv4Address\.\d+\.IPAddress$/i,
    ]),
    ssid: findValue(flat, [/VirtualParameters\.WifiSSID$/i, /(^|\.)SSID$/i]),
    uptime: findValue(flat, [
      /VirtualParameters\.Uptime$/i,
      /DeviceInfo\.UpTime$/i,
      /UpTime$/i,
    ]),
    opticalRx: findValue(flat, [
      /RxPower$/i,
      /Optical.*Power$/i,
      /RxPower/i,
    ]),
    opticalTx: findValue(flat, [/TxPower$/i, /TxPower/i]),
    temperature: findValue(flat, [
      /TemperatureSensor\.\d+\.Value$/i,
      /Temperature$/i,
      /Temperature/i,
    ]),
    clients,
    online,
    lastInform,
  };
}

// -----------------------------------------------------------------------------
// HTTP server
// -----------------------------------------------------------------------------
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/svg+xml",
};

function serveStatic(res, pathname) {
  const rel = pathname.replace(/^\/portal\/?/, "") || "index.html";
  const safe = path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, "");
  const file = path.join(PUBLIC_DIR, safe);
  if (!file.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end("Not found");
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file)] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  let pathname = url.pathname;
  if (pathname.startsWith("/portal")) pathname = pathname.slice(7) || "/";
  if (!pathname.startsWith("/")) pathname = "/" + pathname;

  try {
    // --- Login ---------------------------------------------------------------
    if (pathname === "/api/login" && req.method === "POST") {
      const body = await readBody(req);
      if (eq(body.username, USER) && eq(body.password, PASSWORD)) {
        const sid = crypto.randomBytes(24).toString("hex");
        sessions.set(sid, { at: Date.now() });
        return json(res, 200, { ok: true }, {
          "Set-Cookie": `ljb_sid=${sid}; Path=/portal; HttpOnly; SameSite=Lax; Max-Age=28800`,
        });
      }
      return json(res, 401, { error: "Username atau password salah" });
    }

    if (pathname === "/api/logout") {
      const sid = cookie(req, "ljb_sid");
      if (sid) sessions.delete(sid);
      res.writeHead(302, {
        "Set-Cookie": "ljb_sid=; Path=/portal; HttpOnly; Max-Age=0",
        Location: "/portal/",
      });
      return res.end();
    }

    if (pathname.startsWith("/api/")) {
      if (!authorized(req)) return json(res, 401, { error: "Belum login" });
    }

    // --- Devices -------------------------------------------------------------
    if (pathname === "/api/devices" && req.method === "GET") {
      const devices = await nbi("/devices/");
      const list = (devices || []).map(summarize);
      list.sort((a, b) => (a.serial || "").localeCompare(b.serial || ""));
      return json(res, 200, {
        devices: list,
        vendors: VENDORS.map((v) => v.name).concat("Lainnya"),
        total: list.length,
        online: list.filter((d) => d.online).length,
      });
    }

    if (pathname.startsWith("/api/device/") && req.method === "GET") {
      const id = decodeURIComponent(pathname.slice("/api/device/".length));
      const query = { _id: id };
      const devices = await nbi(
        `/devices/?query=${encodeURIComponent(JSON.stringify(query))}`,
      );
      if (!devices || !devices.length) return json(res, 404, { error: "Tidak ada" });
      const flat = flatten(devices[0]);
      return json(res, 200, {
        summary: summarize(devices[0]),
        parameters: Object.entries(flat).map(([k, v]) => [k, String(v)]),
      });
    }

    // --- Tasks / provisioning ------------------------------------------------
    const actionMatch = pathname.match(/^\/api\/device\/([^/]+)\/(reboot|wifi|pppoe)$/);
    if (actionMatch && req.method === "POST") {
      const id = decodeURIComponent(actionMatch[1]);
      const action = actionMatch[2];
      const body = await readBody(req);
      let task;

      if (action === "reboot") {
        task = { name: "reboot" };
      } else if (action === "wifi") {
        const ssid = String(body.ssid || "").trim();
        const pass = String(body.password || "");
        if (!ssid) return json(res, 400, { error: "SSID wajib diisi" });
        if (pass && pass.length < 8)
          return json(res, 400, { error: "Password WiFi minimal 8 karakter" });
        task = {
          name: "provisions",
          provisions: [
            ["wifi_config", [ssid, pass, String(body.index || "1")]],
          ],
        };
      } else if (action === "pppoe") {
        const username = String(body.username || "").trim();
        const pass = String(body.password || "");
        if (!username) return json(res, 400, { error: "Username PPPoE wajib" });
        task = {
          name: "provisions",
          provisions: [["pppoe_config", [username, pass]]],
        };
      }

      const enc = encodeURIComponent(id);
      const result = await nbi(`/devices/${enc}/tasks`, {
        method: "POST",
        body: JSON.stringify(task),
      });
      return json(res, 200, { ok: true, result });
    }

    // --- Static --------------------------------------------------------------
    if (pathname === "/" || pathname === "/index.html") {
      return serveStatic(res, "/index.html");
    }
    return serveStatic(res, pathname);
  } catch (err) {
    return json(res, err.status || 500, { error: err.message || "Internal error" });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[lintasjbACS Portal] listening on :${PORT} (NBI: ${NBI})`);
});
