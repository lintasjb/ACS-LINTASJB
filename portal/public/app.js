"use strict";

const BASE = location.pathname.replace(/\/$/, "") + "/api";
let state = { devices: [], vendors: [], vendor: "Semua", search: "", detail: null };
let currentAction = null;

const $ = (id) => document.getElementById(id);

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]),
  );
}

async function api(path, options = {}) {
  const res = await fetch(BASE + path, {
    credentials: "same-origin",
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  if (res.status === 401) {
    showLogin();
    throw new Error("Belum login");
  }
  let body = null;
  try {
    body = await res.json();
  } catch (_) {
    body = {};
  }
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  return body;
}

function showLogin() {
  $("login").classList.remove("hidden");
  $("app").classList.add("hidden");
}

async function load() {
  try {
    const data = await api("/devices");
    state.devices = data.devices || [];
    state.vendors = data.vendors || [];
    $("login").classList.add("hidden");
    $("app").classList.remove("hidden");
    render();
  } catch (err) {
    // sudah ditangani api()
  }
}

function render() {
  $("stat-total").textContent = state.devices.length;
  const online = state.devices.filter((d) => d.online).length;
  $("stat-online").textContent = online;
  $("stat-offline").textContent = state.devices.length - online;
  $("stat-refresh").textContent = "15s";

  renderTabs();

  const term = state.search.toLowerCase();
  const rows = state.devices.filter((d) => {
    const vendorOk = state.vendor === "Semua" || d.vendor === state.vendor;
    const textOk =
      !term ||
      [d.serial, d.productClass, d.wanIp, d.ssid, d.vendor]
        .join(" ")
        .toLowerCase()
        .includes(term);
    return vendorOk && textOk;
  });

  $("empty").classList.toggle("hidden", rows.length > 0);
  $("rows").innerHTML = rows.map(rowHtml).join("");
}

function renderTabs() {
  const names = ["Semua", ...state.vendors];
  $("vendor-tabs").innerHTML = names
    .map(
      (v) =>
        `<button data-vendor="${esc(v)}" class="${v === state.vendor ? "active" : ""}">${esc(v)}</button>`,
    )
    .join("");
  $("vendor-tabs").querySelectorAll("button").forEach((b) => {
    b.onclick = () => {
      state.vendor = b.dataset.vendor;
      render();
    };
  });
}

function fmtUptime(value) {
  const n = Number(value);
  if (!isFinite(n) || n < 0) return "N/A";
  const h = Math.floor(n / 3600);
  const d = Math.floor(h / 24);
  const m = Math.floor((n % 3600) / 60);
  if (d) return `${d}h ${h % 24}j`;
  if (h) return `${h}j ${m}m`;
  return `${m}m`;
}

function rowHtml(d) {
  const status = d.online
    ? '<span class="status online"><span class="dot online"></span>Online</span>'
    : '<span class="status offline"><span class="dot offline"></span>Offline</span>';
  const up = fmtUptime(d.uptime);
  return `<tr>
    <td>${status}</td>
    <td><b>${esc(d.serial)}</b></td>
    <td>${esc(d.vendor)}</td>
    <td>${esc(d.productClass)}</td>
    <td>${esc(d.wanIp)}</td>
    <td>${esc(d.ssid)}</td>
    <td>${esc(d.opticalRx)}</td>
    <td>${esc(d.temperature)}</td>
    <td>${esc(up)}</td>
    <td>${esc(d.clients)}</td>
    <td>${esc(d.lastInform ? d.lastInform.replace("T", " ").slice(0, 19) : "N/A")}</td>
    <td class="actions">
      <button class="reboot" data-act="reboot" data-id="${esc(d.id)}">Reboot</button>
      <button class="wifi" data-act="wifi" data-id="${esc(d.id)}">WiFi</button>
      <button class="pppoe" data-act="pppoe" data-id="${esc(d.id)}">PPPoE</button>
      <button class="detail" data-act="detail" data-id="${esc(d.id)}">Detail</button>
    </td>
  </tr>`;
}

function openModal(kind, id) {
  currentAction = { kind, id };
  const fields = $("modal-fields");
  $("modal-error").textContent = "";
  $("modal").querySelector('button[type="submit"]').classList.remove("hidden");

  if (kind === "wifi") {
    $("modal-title").textContent = "Ubah SSID / Password WiFi";
    fields.innerHTML = `
      <label>SSID baru<input name="ssid" /></label>
      <label>Password WiFi (min. 8 karakter, kosongkan = tidak diubah)<input name="password" type="text" /></label>
      <label>Instance WiFi<input name="index" value="1" type="number" min="1" /></label>
      <p class="error">Task akan dijalankan pada Inform berikutnya (maks. 5 menit).</p>`;
  } else if (kind === "pppoe") {
    $("modal-title").textContent = "Ubah Username / Password PPPoE";
    fields.innerHTML = `
      <label>Username PPPoE<input name="username" /></label>
      <label>Password PPPoE<input name="password" type="text" /></label>
      <p class="error">Task akan dijalankan pada Inform berikutnya (maks. 5 menit).</p>`;
  } else if (kind === "detail") {
    $("modal-title").textContent = "Detail & perangkat terhubung";
    fields.innerHTML = '<div class="detail-box"><pre>Memuat…</pre></div>';
    api("/device/" + encodeURIComponent(id))
      .then((data) => {
        const hosts = data.parameters.filter(([k]) =>
          /Hosts\.Host\.\d+\.(IPAddress|MACAddress|HostName)|AssociatedDevice\.\d+\.(MACAddress|IPAddress)/i.test(k),
        );
        const interesting = data.parameters.filter(([k]) =>
          /Optical|Temperature|UpTime|ExternalIPAddress|SSID|ConnectionRequestURL|SoftwareVersion/i.test(k),
        );
        fields.querySelector("pre").textContent =
          "== PERANGKAT TERHUBUNG ==\n" +
          (hosts.length ? hosts.map(([k, v]) => `${k} = ${v}`).join("\n") : "Tidak ada data host.") +
          "\n\n== PARAMETER PENTING ==\n" +
          interesting.map(([k, v]) => `${k} = ${v}`).join("\n");
      })
      .catch((e) => (fields.querySelector("pre").textContent = e.message));
    $("modal").querySelector('button[type="submit"]').classList.add("hidden");
  }

  $("modal").classList.remove("hidden");
}

async function submitModal(e) {
  e.preventDefault();
  if (!currentAction || currentAction.kind === "detail") return;
  const form = $("modal-form");
  const data = {};
  for (const el of form.querySelectorAll("input[name]")) data[el.name] = el.value;

  try {
    await api(`/device/${encodeURIComponent(currentAction.id)}/${currentAction.kind}`, {
      method: "POST",
      body: JSON.stringify(data),
    });
    $("modal").classList.add("hidden");
    setTimeout(load, 1500);
  } catch (err) {
    $("modal-error").textContent = err.message;
  }
}

// --- Event wiring ------------------------------------------------------------
$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  $("login-error").textContent = "";
  try {
    await api("/login", {
      method: "POST",
      body: JSON.stringify({ username: f.get("username"), password: f.get("password") }),
    });
    load();
  } catch (err) {
    $("login-error").textContent = err.message;
  }
});

$("rows").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  if (b.dataset.act === "reboot") {
    if (!confirm(`Reboot perangkat ${b.dataset.id}?`)) return;
    api(`/device/${encodeURIComponent(b.dataset.id)}/reboot`, {
      method: "POST",
      body: "{}",
    })
      .then(() => setTimeout(load, 1500))
      .catch((err) => alert(err.message));
  } else {
    openModal(b.dataset.act, b.dataset.id);
  }
});

$("search").addEventListener("input", (e) => {
  state.search = e.target.value;
  render();
});

$("modal-cancel").addEventListener("click", () => $("modal").classList.add("hidden"));
$("modal-form").addEventListener("submit", submitModal);

setInterval(() => {
  $("clock").textContent = new Date().toLocaleString("id-ID");
}, 1000);

load();
setInterval(load, 15000);
