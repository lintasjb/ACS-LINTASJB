/* =============================================================================
   lintasjbACS — penyesuaian UI saat runtime
   - Mengganti seluruh teks "GenieACS" pada document.title menjadi brand.
   - Memastikan logo header memakai logo lintasjbACS.
   - Menambahkan panel ONT (monitoring, WiFi, PPPoE, reboot/refresh) pada
     halaman detail perangkat. Panel memakai API UI GenieACS yang sama
     (cookie sesi), jadi tidak perlu membuka NBI ke publik.
   ============================================================================= */
(function () {
  "use strict";

  var brand =
    (window.LINTASJB_BRAND && window.LINTASJB_BRAND.name) || "lintasjbACS";

  function brandTitle(value) {
    return String(value == null ? "" : value).replace(/GenieACS/g, brand);
  }

  // Patch document.title agar perubahan judul oleh SPA ikut di-brand.
  try {
    var desc = Object.getOwnPropertyDescriptor(Document.prototype, "title");
    if (desc && desc.set && desc.get) {
      Object.defineProperty(document, "title", {
        configurable: true,
        enumerable: desc.enumerable,
        get: function () {
          return desc.get.call(document);
        },
        set: function (value) {
          desc.set.call(document, brandTitle(value));
        },
      });
    }
  } catch (err) {
    /* tidak fatal */
  }

  document.title = brandTitle(document.title);

  var LOGO_SRC = "/branding/logo.png";

  function enhanceLogo() {
    var logo = document.querySelector("#header > .logo > img");
    if (!logo) return;
    logo.setAttribute("alt", brand);
    var src = logo.getAttribute("src") || "";
    // Logo bawaan GenieACS (logo-<hash>.svg/png, logo.svg) diganti dengan
    // logo perusahaan Lintas Jaringan Bersama.
    if (src !== LOGO_SRC && /logo/i.test(src)) {
      logo.setAttribute("src", LOGO_SRC);
    }
  }

  // ---------------------------------------------------------------------------
  //  Panel ONT
  // ---------------------------------------------------------------------------

  var FAB_ID = "ljb-ont-fab";
  var DRAWER_ID = "ljb-ont-drawer";
  var ONLINE_WINDOW = 5 * 60 * 1000;

  var state = {
    deviceId: null,
    device: null,
    loading: false,
    error: null,
    tab: "monitor",
    open: false,
    requestSeq: 0,
  };

  var REFRESH_PATHS = [
    "InternetGatewayDevice.DeviceInfo.UpTime",
    "InternetGatewayDevice.WANDevice.*.X_GponInterafceConfig.RXPower",
    "InternetGatewayDevice.WANDevice.*.X_GponInterafceConfig.TXPower",
    "InternetGatewayDevice.WANDevice.*.X_GponInterafceConfig.TransceiverTemperature",
    // ONT CIOT/ZTE (ekstensi CT-COM) menyimpan optik/suhu di sini.
    "InternetGatewayDevice.WANDevice.*.X_CT-COM_EponInterfaceConfig.RXPower",
    "InternetGatewayDevice.WANDevice.*.X_CT-COM_EponInterfaceConfig.TXPower",
    "InternetGatewayDevice.WANDevice.*.X_CT-COM_EponInterfaceConfig.TransceiverTemperature",
    "InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.SSID",
    "InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.Channel",
    "InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.BeaconType",
    "InternetGatewayDevice.LANDevice.*.Hosts.Host.*",
    "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.Username",
    "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.ConnectionStatus",
    "InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.ExternalIPAddress",
    "Device.DeviceInfo.UpTime",
    "Device.WiFi.SSID.*.SSID",
    "Device.Hosts.Host.*",
    "Device.PPP.Interface.*.Username",
  ];

  var DRAWER_HTML =
    '<div class="ljb-drawer-head">' +
    '<div class="ljb-drawer-heading">' +
    '<div class="ljb-drawer-title">Panel ONT</div>' +
    '<div class="ljb-drawer-sub" id="ljb-ont-device">-</div>' +
    "</div>" +
    '<button type="button" class="ljb-icon-btn" data-ljb-action="close" title="Tutup" aria-label="Tutup">×</button>' +
    "</div>" +
    '<div class="ljb-tabs">' +
    '<button type="button" data-ljb-tab="monitor">Monitoring</button>' +
    '<button type="button" data-ljb-tab="wifi">WiFi</button>' +
    '<button type="button" data-ljb-tab="pppoe">PPPoE</button>' +
    '<button type="button" data-ljb-tab="actions">Aksi</button>' +
    "</div>" +
    '<div class="ljb-body" id="ljb-ont-body"></div>' +
    '<div class="ljb-foot" id="ljb-ont-status"></div>';

  function $(id) {
    return document.getElementById(id);
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      }[c];
    });
  }

  function closest(el, selector) {
    while (el && el !== document) {
      if (el.matches && el.matches(selector)) return el;
      el = el.parentNode;
    }
    return null;
  }

  function parseDeviceId() {
    var hash = String(window.location.hash || "");
    var match = hash.match(/^#!\/devices\/([^?]+)/);
    if (!match) return null;
    try {
      return decodeURIComponent(match[1]);
    } catch (err) {
      return match[1];
    }
  }

  function canWrite() {
    try {
      return !!(
        window.authorizer &&
        window.authorizer.hasAccess &&
        window.authorizer.hasAccess("devices", 3)
      );
    } catch (err) {
      return false;
    }
  }

  function valueOf(device, key) {
    var parameter = device && device[key];
    return parameter && parameter.value ? parameter.value[0] : undefined;
  }

  function firstValue(device, regex) {
    var keys = Object.keys(device);
    for (var i = 0; i < keys.length; i++) {
      if (!regex.test(keys[i])) continue;
      var value = valueOf(device, keys[i]);
      if (value !== undefined && value !== null && value !== "") {
        return { key: keys[i], value: value };
      }
    }
    return null;
  }

  function vparam(device, name) {
    return valueOf(device, "VirtualParameters." + name);
  }

  function vendorInfo(device) {
    var vendor =
      valueOf(device, "DeviceID.Manufacturer") ||
      valueOf(device, "InternetGatewayDevice.DeviceInfo.Manufacturer") ||
      valueOf(device, "Device.DeviceInfo.Manufacturer") ||
      vparam(device, "Manufacturer") ||
      "";
    var model =
      valueOf(device, "DeviceID.ProductClass") ||
      valueOf(device, "InternetGatewayDevice.DeviceInfo.ModelName") ||
      valueOf(device, "Device.DeviceInfo.ModelName") ||
      vparam(device, "ModelName") ||
      "";
    if (
      model &&
      vendor &&
      model.toLowerCase() !== String(vendor).toLowerCase()
    ) {
      return vendor + " · " + model;
    }
    return vendor || model || "-";
  }

  function isOnline(device) {
    var lastInform = Number(valueOf(device, "Events.Inform"));
    return (
      isFinite(lastInform) &&
      lastInform > 0 &&
      Date.now() - lastInform < ONLINE_WINDOW
    );
  }

  function fmtDate(timestamp) {
    if (timestamp == null || timestamp === "") return "N/A";
    var date = new Date(Number(timestamp));
    return isNaN(date.getTime()) ? "N/A" : date.toLocaleString();
  }

  function humanUptime(raw) {
    var total = Number(raw);
    if (!isFinite(total) || total <= 0) return "N/A";
    var days = Math.floor(total / 86400);
    var hours = Math.floor((total % 86400) / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var parts = [];
    if (days) parts.push(days + " hari");
    if (hours) parts.push(hours + " jam");
    parts.push(minutes + " menit");
    return parts.join(" ");
  }

  function rxQuality(raw) {
    var n = raw == null || raw === "" ? NaN : Number(raw);
    if (!isFinite(n)) return { label: "N/A", cls: "muted" };
    if (n >= -25) return { label: "Baik", cls: "good" };
    if (n >= -27) return { label: "Waspada", cls: "warn" };
    return { label: "Buruk", cls: "bad" };
  }

  function tempQuality(raw) {
    var n = raw == null || raw === "" ? NaN : Number(raw);
    if (!isFinite(n)) return { label: "N/A", cls: "muted" };
    if (n < 50) return { label: "Normal", cls: "good" };
    if (n <= 60) return { label: "Waspada", cls: "warn" };
    return { label: "Panas", cls: "bad" };
  }

  function collectHosts(device) {
    var map = {};
    var order = [];
    var regex =
      /^(InternetGatewayDevice\.LANDevice\.\d+\.Hosts\.Host\.\d+|Device\.Hosts\.Host\.\d+)\.(HostName|IPAddress|MACAddress|Active)$/;

    Object.keys(device).forEach(function (key) {
      var match = key.match(regex);
      if (!match) return;
      var root = match[1];
      if (!map[root]) {
        map[root] = {};
        order.push(root);
      }
      map[root][match[2]] = valueOf(device, key);
    });

    return order
      .map(function (root) {
        return map[root];
      })
      .filter(function (host) {
        return host.HostName || host.IPAddress || host.MACAddress;
      });
  }

  function collectWifi(device) {
    var networks = [];
    var seen = {};

    Object.keys(device).forEach(function (key) {
      var match = key.match(
        /^(InternetGatewayDevice\.LANDevice\.\d+\.WLANConfiguration\.(\d+))\.SSID$/,
      );
      if (!match) return;
      var root = match[1];
      if (seen[root]) return;
      seen[root] = true;
      networks.push({
        root: root,
        index: match[2],
        ssid: valueOf(device, key),
        channel: valueOf(device, root + ".Channel"),
        password:
          valueOf(device, root + ".KeyPassphrase") ||
          valueOf(device, root + ".PreSharedKey.1.KeyPassphrase") ||
          valueOf(device, root + ".PreSharedKey.1.PreSharedKey") ||
          valueOf(
            device,
            "InternetGatewayDevice.DeviceInfo.X_LJB_WifiPassword_" + match[2],
          ),
      });
    });

    if (!networks.length) {
      Object.keys(device).forEach(function (key) {
        var match = key.match(/^(Device\.WiFi\.SSID\.(\d+))\.SSID$/);
        if (!match) return;
        var root = match[1];
        if (seen[root]) return;
        seen[root] = true;
        networks.push({
          root: root,
          index: match[2],
          ssid: valueOf(device, key),
          channel: null,
          password:
            valueOf(
              device,
              "Device.WiFi.AccessPoint." +
                match[2] +
                ".Security.KeyPassphrase",
            ) ||
            valueOf(
              device,
              "InternetGatewayDevice.DeviceInfo.X_LJB_WifiPassword_" +
                match[2],
            ),
        });
      });
    }

    networks.sort(function (a, b) {
      return Number(a.index) - Number(b.index);
    });
    return networks;
  }

  function collectPppoe(device) {
    var list = [];
    var seen = {};
    var regex =
      /^(InternetGatewayDevice\.WANDevice\.\d+\.WANConnectionDevice\.\d+\.WANPPPConnection\.\d+|Device\.PPP\.Interface\.\d+)\.Username$/;

    Object.keys(device).forEach(function (key) {
      var match = key.match(regex);
      if (!match) return;
      var root = match[1];
      if (seen[root]) return;
      seen[root] = true;
      list.push({
        root: root,
        username: valueOf(device, key),
        status:
          valueOf(device, root + ".ConnectionStatus") ||
          valueOf(device, root + ".Status"),
        ip:
          valueOf(device, root + ".ExternalIPAddress") ||
          valueOf(device, root + ".IPv4Address.1.IPAddress"),
      });
    });

    list.sort(function (a, b) {
      return a.root.localeCompare(b.root);
    });
    return list;
  }

  function card(label, value, cls) {
    return (
      '<div class="ljb-card">' +
      '<div class="ljb-card-label">' +
      esc(label) +
      "</div>" +
      '<div class="ljb-card-value ' +
      esc(cls || "") +
      '">' +
      esc(value) +
      "</div>" +
      "</div>"
    );
  }

  function renderMonitor(device) {
    var online = isOnline(device);
    var uptime = firstValue(device, /\.DeviceInfo\.UpTime$/);
    var rx = firstValue(
      device,
      /\.X_Gpon(Interafce|Interface)Config\.RXPower$/i,
    );
    var rxValue = rx ? rx.value : vparam(device, "OpticalRxPower");
    var tx = firstValue(
      device,
      /\.X_Gpon(Interafce|Interface)Config\.TXPower$/i,
    );
    var txValue = tx ? tx.value : vparam(device, "OpticalTxPower");
    var temp =
      firstValue(
        device,
        /\.X_Gpon(Interafce|Interface)Config\.TransceiverTemperature$/i,
      ) || firstValue(device, /TemperatureSensor\.\d+\.Value$/i);
    var tempValue = temp ? temp.value : vparam(device, "OntTemperature");
    var hosts = collectHosts(device);
    var rq = rxQuality(rxValue == null || rxValue === "N/A" ? null : rxValue);
    var tq = tempQuality(
      tempValue == null || tempValue === "N/A" ? null : tempValue,
    );

    var html = '<div class="ljb-cards">';
    html += card("Vendor", vendorInfo(device), "");
    html += card("Status", online ? "Online" : "Offline", online ? "good" : "bad");
    html += card("Uptime", uptime ? humanUptime(uptime.value) : "N/A", "");
    html += card(
      "Redaman Rx",
      rxValue != null && rxValue !== "N/A"
        ? rxValue + " dBm · " + rq.label
        : "N/A",
      rq.cls,
    );
    html += card(
      "Daya Tx",
      txValue != null && txValue !== "N/A" ? txValue + " dBm" : "N/A",
      "",
    );
    html += card(
      "Suhu ONT",
      tempValue != null && tempValue !== "N/A"
        ? tempValue + " °C · " + tq.label
        : "N/A",
      tq.cls,
    );
    html += card("Client terhubung", String(hosts.length), "");
    html += "</div>";

    html +=
      '<div class="ljb-section-head"><h4>Perangkat terhubung</h4>' +
      '<button type="button" class="ljb-btn ljb-btn-sm" data-ljb-action="refresh">Refresh</button></div>';

    if (!hosts.length) {
      html +=
        '<div class="ljb-empty">Belum ada data client. Klik Refresh untuk meminta ONT memperbarui daftar host.</div>';
    } else {
      html += '<div class="ljb-table-wrap"><table class="ljb-table">';
      html +=
        "<thead><tr><th>Hostname</th><th>IP</th><th>MAC</th></tr></thead><tbody>";
      hosts.forEach(function (host) {
        html +=
          "<tr><td>" +
          esc(host.HostName || "-") +
          "</td><td>" +
          esc(host.IPAddress || "-") +
          "</td><td>" +
          esc(host.MACAddress || "-") +
          "</td></tr>";
      });
      html += "</tbody></table></div>";
    }

    html +=
      '<div class="ljb-meta">Inform terakhir: ' +
      esc(fmtDate(valueOf(device, "Events.Inform"))) +
      "</div>";
    html +=
      '<div class="ljb-hint">Kualitas redaman: Baik ≥ -25 dBm, Waspada -25 s/d -27 dBm, Buruk &lt; -27 dBm.</div>';
    return html;
  }

  function renderWifi(device) {
    var networks = collectWifi(device);
    var html =
      '<div class="ljb-hint">Password WiFi saat ini ditampilkan jika CPE mengirimkannya. Pada Huawei/CIOT, TR-069 mengembalikan nilai kosong; password yang diubah lewat panel ini disimpan ACS dan ditampilkan di sini.</div>';

    if (!networks.length) {
      return (
        html +
        '<div class="ljb-empty">Tidak ada instance WiFi yang terdeteksi pada perangkat ini.</div>'
      );
    }

    networks.forEach(function (network) {
      var band = "";
      if (network.channel != null) {
        band = Number(network.channel) >= 36 ? "5G" : "2.4G";
      }
      var title =
        "SSID " +
        esc(network.index) +
        (band ? " · " + band : "") +
        (network.channel != null ? " (ch " + esc(network.channel) + ")" : "");

      html += '<div class="ljb-form-card" data-root="' + esc(network.root) + '">';
      html += '<div class="ljb-form-title">' + title + "</div>";

      var current = network.password;
      html +=
        '<div class="ljb-field"><span>Password WiFi saat ini</span>';
      if (current) {
        html +=
          '<div class="ljb-current-pass"><input class="ljb-cur-pass" type="text" readonly value="' +
          esc(current) +
          '"><button type="button" class="ljb-btn ljb-btn-sm" data-ljb-action="copy-pass" title="Salin password">Salin</button></div>';
      } else {
        html +=
          '<div class="ljb-pass-na">Tidak tersedia — ONT tidak mengirimkan password via TR-069. Isi kolom password baru lalu Simpan agar password tersimpan di ACS.</div>';
      }
      html += "</div>";

      html +=
        '<label class="ljb-field"><span>SSID</span><input class="ljb-ssid" type="text" maxlength="32" value="' +
        esc(network.ssid || "") +
        '"></label>';
      html +=
        '<label class="ljb-field"><span>Password WiFi baru</span><input class="ljb-pass" type="password" maxlength="63" placeholder="Kosongkan jika tidak diubah" autocomplete="new-password"></label>';
      html +=
        '<div class="ljb-form-actions"><button type="button" class="ljb-btn ljb-primary" data-ljb-action="save-wifi">Simpan WiFi</button></div>';
      html += "</div>";
    });

    return html;
  }

  function renderPppoe(device) {
    var list = collectPppoe(device);
    var html =
      '<div class="ljb-hint">Ubah kredensial PPPoE. Koneksi internet akan reconnect setelah disimpan.</div>';

    if (!list.length) {
      return (
        html +
        '<div class="ljb-empty">Tidak ada instance PPPoE yang terdeteksi pada perangkat ini.</div>'
      );
    }

    list.forEach(function (ppp) {
      var title = "PPPoE " + esc(ppp.root.split(".").slice(-1)[0]);
      var statusClass =
        String(ppp.status || "").toLowerCase() === "connected" ? "good" : "warn";

      html += '<div class="ljb-form-card" data-root="' + esc(ppp.root) + '">';
      html += '<div class="ljb-form-title">' + title;
      if (ppp.status) {
        html +=
          ' <span class="ljb-badge ' +
          statusClass +
          '">' +
          esc(ppp.status) +
          "</span>";
      }
      html += "</div>";
      if (ppp.ip) {
        html += '<div class="ljb-meta">IP WAN: ' + esc(ppp.ip) + "</div>";
      }
      html +=
        '<label class="ljb-field"><span>Username</span><input class="ljb-ppp-user" type="text" value="' +
        esc(ppp.username || "") +
        '"></label>';
      html +=
        '<label class="ljb-field"><span>Password baru</span><input class="ljb-ppp-pass" type="password" placeholder="Kosongkan jika tidak diubah" autocomplete="new-password"></label>';
      html +=
        '<div class="ljb-form-actions"><button type="button" class="ljb-btn ljb-primary" data-ljb-action="save-pppoe">Simpan PPPoE</button></div>';
      html += "</div>";
    });

    return html;
  }

  function renderActions(device) {
    var online = isOnline(device);
    var html = '<div class="ljb-action-grid">';
    html +=
      '<button type="button" class="ljb-btn ljb-primary" data-ljb-action="refresh">Summon / Refresh data</button>';
    html +=
      '<button type="button" class="ljb-btn ljb-danger" data-ljb-action="reboot">Reboot ONT</button>';
    html += "</div>";
    html +=
      '<div class="ljb-warn"><strong>Perhatian:</strong> Reboot memutus internet selama ±2-5 menit. Perubahan WiFi memutus client WiFi. Perubahan PPPoE akan reconnect koneksi WAN.</div>';
    html +=
      '<div class="ljb-meta">Status: ' +
      (online ? "Online" : "Offline") +
      " · Inform terakhir: " +
      esc(fmtDate(valueOf(device, "Events.Inform"))) +
      "</div>";
    return html;
  }

  function setStatus(message, type) {
    var el = $("ljb-ont-status");
    if (!el) return;
    el.textContent = message || "";
    el.className = "ljb-foot" + (type ? " ljb-" + type : "");
  }

  function render() {
    if (!state.open) return;
    var drawer = $(DRAWER_ID);
    if (!drawer) return;

    var deviceEl = $("ljb-ont-device");
    if (deviceEl) deviceEl.textContent = state.deviceId || "-";

    var tabs = drawer.querySelectorAll("[data-ljb-tab]");
    for (var i = 0; i < tabs.length; i++) {
      var tab = tabs[i];
      if (tab.getAttribute("data-ljb-tab") === state.tab) {
        tab.classList.add("ljb-active");
      } else {
        tab.classList.remove("ljb-active");
      }
    }

    var body = $("ljb-ont-body");
    if (!body) return;

    if (state.loading) {
      body.innerHTML = '<div class="ljb-empty">Memuat data perangkat...</div>';
      return;
    }
    if (state.error) {
      body.innerHTML =
        '<div class="ljb-error">' +
        esc(state.error) +
        '</div><button type="button" class="ljb-btn" data-ljb-action="retry">Coba lagi</button>';
      return;
    }
    if (!state.device) {
      body.innerHTML = '<div class="ljb-empty">Data belum dimuat.</div>';
      return;
    }

    if (state.tab === "wifi") body.innerHTML = renderWifi(state.device);
    else if (state.tab === "pppoe") body.innerHTML = renderPppoe(state.device);
    else if (state.tab === "actions") body.innerHTML = renderActions(state.device);
    else body.innerHTML = renderMonitor(state.device);
  }

  function loadDevice() {
    if (!state.deviceId) return;
    var seq = ++state.requestSeq;
    state.loading = true;
    state.error = null;
    render();

    // UI GenieACS memakai bahasa ekspresi (bukan JSON) pada query `filter`.
    // Contoh: DeviceID.ID = "00259E-HG8145V5-..."
    var filter =
      'DeviceID.ID = "' +
      String(state.deviceId).replace(/\\/g, "\\\\").replace(/"/g, '\\"') +
      '"';
    var url = "api/devices/?filter=" + encodeURIComponent(filter);

    fetch(url, {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(function (list) {
        if (seq !== state.requestSeq) return;
        if (!Array.isArray(list) || !list.length) {
          throw new Error("Perangkat tidak ditemukan");
        }
        state.device = list[0];
        state.loading = false;
        render();
      })
      .catch(function (err) {
        if (seq !== state.requestSeq) return;
        state.loading = false;
        state.error = err && err.message ? err.message : String(err);
        render();
      });
  }

  function postTasks(tasks) {
    var id = state.deviceId;
    return fetch("api/devices/" + encodeURIComponent(id) + "/tasks", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(tasks),
    }).then(function (response) {
      return response.text().then(function (text) {
        if (!response.ok) {
          throw new Error(text || "HTTP " + response.status);
        }
        var data = null;
        if (text) {
          try {
            data = JSON.parse(text);
          } catch (err) {
            data = null;
          }
        }
        var connectionRequest = response.headers.get("Connection-Request");
        if (connectionRequest && connectionRequest !== "OK") {
          throw new Error(connectionRequest);
        }
        if (Array.isArray(data)) {
          var faults = data.filter(function (task) {
            return task && task.status === "fault";
          });
          if (faults.length) {
            throw new Error("Task fault (" + faults.length + ")");
          }
        }
        return { connectionRequest: connectionRequest, tasks: data };
      });
    });
  }

  function restoreButton(button) {
    if (!button) return;
    button.disabled = false;
    var label = button.getAttribute("data-ljb-label");
    if (label) button.textContent = label;
    button.removeAttribute("data-ljb-label");
  }

  function runTask(button, tasks, successMessage, reload) {
    if (button) {
      button.disabled = true;
      button.setAttribute("data-ljb-label", button.textContent);
      button.textContent = "Mengirim...";
    }
    setStatus("Menghubungi ONT...", "busy");

    return postTasks(tasks)
      .then(function (result) {
        setStatus(successMessage || "Perintah terkirim.", "success");
        if (reload) window.setTimeout(loadDevice, 3000);
        return result;
      })
      .catch(function (err) {
        setStatus(
          "Gagal: " + (err && err.message ? err.message : String(err)),
          "error",
        );
        throw err;
      })
      .then(
        function (result) {
          restoreButton(button);
          return result;
        },
        function (err) {
          restoreButton(button);
          throw err;
        },
      );
  }

  function doRefresh(button) {
    runTask(
      button,
      [{ name: "getParameterValues", parameterNames: REFRESH_PATHS.slice() }],
      "Permintaan refresh terkirim. Data akan diperbarui.",
      true,
    ).catch(function () {});
  }

  function doReboot(button) {
    if (
      !window.confirm(
        "Reboot ONT " +
          state.deviceId +
          "?\n\nKoneksi internet akan terputus sementara (biasanya 2-5 menit).",
      )
    ) {
      return;
    }
    runTask(
      button,
      [{ name: "reboot" }],
      "Perintah reboot terkirim. ONT akan restart.",
      false,
    ).catch(function () {});
  }

  function doSaveWifi(button) {
    var form = closest(button, ".ljb-form-card");
    if (!form) return;
    var root = form.getAttribute("data-root");
    var ssidInput = form.querySelector(".ljb-ssid");
    var passInput = form.querySelector(".ljb-pass");
    var ssid = ssidInput ? ssidInput.value.trim() : "";
    var pass = passInput ? passInput.value : "";

    if (!ssid) {
      setStatus("SSID tidak boleh kosong.", "error");
      return;
    }
    if (ssid.length > 32) {
      setStatus("SSID maksimal 32 karakter.", "error");
      return;
    }
    if (pass && (pass.length < 8 || pass.length > 63)) {
      setStatus("Password WiFi harus 8-63 karakter.", "error");
      return;
    }
    if (
      !window.confirm(
        "Simpan SSID/password untuk " +
          root +
          "?\n\nClient WiFi akan terputus dan harus terhubung ulang.",
      )
    ) {
      return;
    }

    runTask(
      button,
      [
        {
          name: "provisions",
          provisions: [["wifi_set", root, ssid, pass]],
        },
      ],
      "Perubahan WiFi dikirim. Menunggu ONT menerapkan...",
      true,
    ).catch(function () {});
  }

  function doSavePppoe(button) {
    var form = closest(button, ".ljb-form-card");
    if (!form) return;
    var root = form.getAttribute("data-root");
    var userInput = form.querySelector(".ljb-ppp-user");
    var passInput = form.querySelector(".ljb-ppp-pass");
    var user = userInput ? userInput.value.trim() : "";
    var pass = passInput ? passInput.value : "";

    if (!user) {
      setStatus("Username PPPoE tidak boleh kosong.", "error");
      return;
    }
    if (
      !window.confirm(
        "Simpan konfigurasi PPPoE untuk " +
          root +
          "?\n\nKoneksi internet akan terputus sebentar.",
      )
    ) {
      return;
    }

    runTask(
      button,
      [
        {
          name: "provisions",
          provisions: [["pppoe_set", root, user, pass]],
        },
      ],
      "Konfigurasi PPPoE dikirim. Koneksi akan reconnect.",
      true,
    ).catch(function () {});
  }

  function onDrawerClick(event) {
    var tabButton = closest(event.target, "[data-ljb-tab]");
    if (tabButton) {
      state.tab = tabButton.getAttribute("data-ljb-tab");
      render();
      return;
    }

    var actionButton = closest(event.target, "[data-ljb-action]");
    if (!actionButton) return;
    var action = actionButton.getAttribute("data-ljb-action");

    if (action === "close") closePanel();
    else if (action === "retry") loadDevice();
    else if (action === "refresh") doRefresh(actionButton);
    else if (action === "reboot") doReboot(actionButton);
    else if (action === "save-wifi") doSaveWifi(actionButton);
    else if (action === "save-pppoe") doSavePppoe(actionButton);
    else if (action === "copy-pass") {
      var form = closest(actionButton, ".ljb-form-card");
      var input = form && form.querySelector(".ljb-cur-pass");
      if (!input) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(input.value).then(
          function () {
            setStatus("Password WiFi disalin.", "success");
          },
          function () {
            input.select();
            setStatus("Password dipilih — tekan Ctrl+C.", "success");
          },
        );
      } else {
        input.select();
        setStatus("Password dipilih — tekan Ctrl+C.", "success");
      }
    }
  }

  function ensureUi() {
    if (!document.body) return;

    if (!$(FAB_ID)) {
      var fab = document.createElement("button");
      fab.id = FAB_ID;
      fab.type = "button";
      fab.textContent = "Panel ONT";
      fab.title = "Monitoring, WiFi, PPPoE, dan reboot ONT";
      fab.addEventListener("click", openPanel);
      document.body.appendChild(fab);
    }

    if (!$(DRAWER_ID)) {
      var drawer = document.createElement("div");
      drawer.id = DRAWER_ID;
      drawer.setAttribute("role", "dialog");
      drawer.setAttribute("aria-label", "Panel ONT");
      drawer.innerHTML = DRAWER_HTML;
      drawer.addEventListener("click", onDrawerClick);
      document.body.appendChild(drawer);
    }
  }

  function openPanel() {
    ensureUi();
    state.open = true;
    var drawer = $(DRAWER_ID);
    if (drawer) drawer.classList.add("ljb-open");
    if (!state.device && !state.loading) loadDevice();
    else render();
  }

  function closePanel() {
    state.open = false;
    var drawer = $(DRAWER_ID);
    if (drawer) drawer.classList.remove("ljb-open");
  }

  function checkRoute() {
    ensureUi();
    var deviceId = parseDeviceId();
    var show = !!deviceId && canWrite();
    var fab = $(FAB_ID);
    if (fab) fab.style.display = show ? "block" : "none";

    if (!show) {
      if (state.open) closePanel();
      state.deviceId = null;
      state.device = null;
      return;
    }

    if (state.deviceId !== deviceId) {
      state.deviceId = deviceId;
      state.device = null;
      state.error = null;
      if (state.open) loadDevice();
    }
  }

  function start() {
    enhanceLogo();
    ensureUi();
    checkRoute();
    window.addEventListener("hashchange", checkRoute);
    window.setInterval(checkRoute, 1000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }

  // Pastikan logo tetap benar setelah SPA menggambar ulang header.
  try {
    var observer = new MutationObserver(function () {
      enhanceLogo();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  } catch (err) {
    window.setInterval(enhanceLogo, 1500);
  }
})();
