'use strict';

(function () {
  var state = {
    csrf: null,
    username: '',
    bands: [],
    editable: false,
    uptimeBase: null,
    uptimeAnchorMs: 0,
    uptimeOnline: false,
  };
  var pending = null; // { ssid, deadline, timer }
  var statusTimer = null;
  var uptimeTimer = null;
  var rebootTimer = null;
  var ssidDirty = false;

  function $(id) {
    return document.getElementById(id);
  }

  function setMessage(el, text, kind) {
    if (!el) return;
    el.textContent = text || '';
    el.classList.remove('error', 'success', 'info', 'hidden');
    if (text) el.classList.add(kind || 'info');
  }

  function clearMessage(el) {
    if (!el) return;
    el.textContent = '';
    el.classList.add('hidden');
  }

  function api(path, options) {
    var opts = Object.assign(
      { credentials: 'same-origin', headers: { Accept: 'application/json' } },
      options || {},
    );
    if (opts.body && typeof opts.body !== 'string') {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }
    return fetch(path, opts).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        if (text) {
          try {
            data = JSON.parse(text);
          } catch (err) {
            data = null;
          }
        }
        if (!res.ok) {
          var err = new Error((data && data.error) || 'Terjadi kesalahan (HTTP ' + res.status + ').');
          err.status = res.status;
          throw err;
        }
        return data || {};
      });
    });
  }

  function showView(name) {
    var login = $('login-view');
    var app = $('app-view');
    var logout = $('logout-btn');
    if (name === 'app') {
      login.classList.add('hidden');
      app.classList.remove('hidden');
      logout.classList.remove('hidden');
    } else {
      login.classList.remove('hidden');
      app.classList.add('hidden');
      logout.classList.add('hidden');
    }
  }

  // ---------------------------------------------------------------------
  //  Format
  // ---------------------------------------------------------------------
  function formatDbm(value) {
    if (value === null || value === undefined || value === '') return '—';
    var n = Number(value);
    if (!Number.isFinite(n)) return String(value);
    return n.toFixed(2) + ' dBm';
  }

  function formatTemp(value) {
    if (value === null || value === undefined || value === '') return '—';
    var n = Number(value);
    if (!Number.isFinite(n)) return String(value);
    return n.toFixed(1) + ' °C';
  }

  function formatRelative(ms) {
    var n = Number(ms);
    if (!Number.isFinite(n) || n <= 0) return '—';
    var diff = Date.now() - n;
    if (diff < 0) diff = 0;
    var min = Math.floor(diff / 60000);
    if (min < 1) return 'baru saja';
    if (min < 60) return min + ' menit lalu';
    var hours = Math.floor(min / 60);
    if (hours < 24) return hours + ' jam lalu';
    var days = Math.floor(hours / 24);
    return days + ' hari lalu';
  }

  function formatUptime(seconds) {
    var n = Number(seconds);
    if (!Number.isFinite(n) || n < 0) return '—';
    n = Math.floor(n);
    var days = Math.floor(n / 86400);
    var hours = Math.floor((n % 86400) / 3600);
    var minutes = Math.floor((n % 3600) / 60);
    var secs = n % 60;
    var parts = [];
    if (days > 0) parts.push(days + ' hari');
    if (days > 0 || hours > 0) parts.push(hours + ' jam');
    parts.push(minutes + ' menit');
    parts.push(secs + ' detik');
    return parts.join(' ');
  }

  function formatBytes(value) {
    if (value === null || value === undefined || value === '') return '—';
    var n = Number(value);
    if (!Number.isFinite(n) || n < 0) return '—';
    var units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    var i = 0;
    while (n >= 1024 && i < units.length - 1) {
      n /= 1024;
      i += 1;
    }
    var digits = i === 0 ? 0 : n >= 100 ? 0 : n >= 10 ? 1 : 2;
    return n.toFixed(digits) + ' ' + units[i];
  }

  function text(id, value) {
    var el = $(id);
    if (el) el.textContent = value === null || value === undefined || value === '' ? '—' : String(value);
  }

  // ---------------------------------------------------------------------
  //  Render
  // ---------------------------------------------------------------------
  function renderBands() {
    var box = $('band-list');
    if (!box) return;
    box.textContent = '';
    if (!state.bands.length) {
      var empty = document.createElement('p');
      empty.className = 'hint';
      empty.textContent = 'Data WiFi belum tersedia. Perangkat mungkin sedang offline.';
      box.appendChild(empty);
      return;
    }
    state.bands.forEach(function (band) {
      var card = document.createElement('div');
      card.className = 'band';
      var label = document.createElement('span');
      label.className = 'band-name';
      label.textContent = band.band || 'WiFi';
      var ssid = document.createElement('span');
      ssid.className = 'band-ssid';
      ssid.textContent = band.ssid || '(tanpa nama)';
      card.appendChild(label);
      card.appendChild(ssid);
      box.appendChild(card);
    });
  }

  function renderState(data) {
    state.csrf = data.csrf;
    state.username = (data.user && data.user.username) || '';
    state.bands = (data.wifi && data.wifi.bands) || [];
    state.editable = Boolean(data.wifi && data.wifi.editable);

    text('greeting', data.user && data.user.username);
    text('st-model', deviceLabel(data.device));
    text('st-inform', formatRelative(data.device && data.device.lastInform));
    text('st-rx', formatDbm(data.device && data.device.rx));
    text('st-temp', formatTemp(data.device && data.device.temperature));
    var online = Boolean(data.device && data.device.online);
    var rawUptime = data.device && data.device.uptimeSeconds;
    state.uptimeOnline = online;
    state.uptimeBase =
      rawUptime === null || rawUptime === undefined ? null : Math.max(0, Math.floor(Number(rawUptime)));
    state.uptimeAnchorMs = Date.now();
    text('st-uptime', formatUptime(currentUptimeSeconds()));
    startUptimeTicker();

    var clients = Array.isArray(data.clients) ? data.clients : [];
    text('st-clients', String(clients.length));
    renderClients(clients);
    renderUsage(data.usage);

    var pill = $('status-pill');
    pill.textContent = online ? 'Online' : 'Offline';
    pill.classList.remove('online', 'offline');
    pill.classList.add(online ? 'online' : 'offline');

    renderBands();

    var ssidInput = $('ssid');
    if (ssidInput && !ssidDirty && state.bands.length) {
      ssidInput.value = state.bands[0].ssid || '';
    }

    var form = $('wifi-form');
    if (form) {
      var submit = $('wifi-submit');
      if (!state.editable) {
        submit.disabled = true;
        setMessage(
          $('wifi-message'),
          'Perangkat ini belum mendukung pengaturan WiFi melalui portal. Hubungi admin.',
          'info',
        );
      } else if (!pending) {
        submit.disabled = false;
      }
    }

    if (data.support) text('support-text', data.support);
    if (data.brand) {
      var brand = $('brand-name');
      if (brand) brand.textContent = data.brand;
      document.title = 'Portal Pelanggan — ' + data.brand;
    }
  }

  function renderUsage(usage) {
    var down = usage ? usage.download : null;
    var up = usage ? usage.upload : null;
    text('usage-down', formatBytes(down));
    text('usage-up', formatBytes(up));

    var note = $('usage-note');
    if (!note) return;
    if (down === null && up === null) {
      note.textContent = 'Perangkat ini belum melaporkan angka pemakaian.';
      return;
    }
    if (usage && usage.source === 'wifi') {
      note.textContent =
        'Angka dari lalu lintas WiFi (perkiraan), dihitung sejak ONT menyala.';
      return;
    }
    note.textContent = 'Total pemakaian sejak ONT menyala (bukan tagihan bulanan).';
  }

  function renderClients(clients) {
    var box = $('client-list');
    if (!box) return;
    box.textContent = '';

    if (!clients.length) {
      var empty = document.createElement('p');
      empty.className = 'hint';
      empty.textContent = 'Belum ada perangkat yang terdeteksi terhubung.';
      box.appendChild(empty);
      return;
    }

    var table = document.createElement('table');
    table.className = 'client-table';

    var head = document.createElement('thead');
    var headRow = document.createElement('tr');
    ['Nama', 'IP', 'MAC', 'Koneksi'].forEach(function (label) {
      var th = document.createElement('th');
      th.textContent = label;
      headRow.appendChild(th);
    });
    head.appendChild(headRow);
    table.appendChild(head);

    var body = document.createElement('tbody');
    clients.forEach(function (client) {
      var row = document.createElement('tr');
      [client.name || '—', client.ip || '—', client.mac || '—', client.connection || '—']
        .forEach(function (value) {
          var td = document.createElement('td');
          td.textContent = String(value);
          row.appendChild(td);
        });
      body.appendChild(row);
    });
    table.appendChild(body);
    box.appendChild(table);
  }

  function deviceLabel(device) {
    if (!device) return '—';
    var parts = [];
    if (device.manufacturer) parts.push(device.manufacturer);
    if (device.model) parts.push(device.model);
    return parts.join(' ') || '—';
  }

  // ---------------------------------------------------------------------
  //  Data
  // ---------------------------------------------------------------------
  function loadState() {
    return api('api/state')
      .then(function (data) {
        showView('app');
        renderState(data);
        return data;
      })
      .catch(function (err) {
        if (err.status === 401) {
          showView('login');
          return null;
        }
        throw err;
      });
  }

  function startStatusPolling() {
    if (statusTimer) return;
    statusTimer = setInterval(function () {
      if (document.hidden) return;
      loadState().catch(function () {});
    }, 25000);
  }

  function stopStatusPolling() {
    if (statusTimer) {
      clearInterval(statusTimer);
      statusTimer = null;
    }
  }

  function currentUptimeSeconds() {
    if (state.uptimeBase === null) return null;
    if (!state.uptimeOnline || !state.uptimeAnchorMs) return state.uptimeBase;
    return state.uptimeBase + Math.max(0, Math.floor((Date.now() - state.uptimeAnchorMs) / 1000));
  }

  function startUptimeTicker() {
    if (uptimeTimer) return;
    uptimeTimer = setInterval(function () {
      if (!state.uptimeOnline || state.uptimeBase === null) return;
      text('st-uptime', formatUptime(currentUptimeSeconds()));
    }, 1000);
  }

  function stopUptimeTicker() {
    if (uptimeTimer) {
      clearInterval(uptimeTimer);
      uptimeTimer = null;
    }
  }

  function checkPending() {
    if (!pending) return;
    var current = state.bands.map(function (b) {
      return String(b.ssid || '');
    });
    var allMatch =
      current.length > 0 &&
      current.every(function (value) {
        return value === pending.ssid;
      });
    if (allMatch) {
      finishPending(
        'WiFi berhasil diperbarui. Sambungkan ulang perangkat Anda dengan nama WiFi baru.',
        'success',
      );
      return;
    }
    if (Date.now() > pending.deadline) {
      finishPending(
        'Perubahan sudah dikirim, tetapi perangkat belum melaporkan nama WiFi baru. Perangkat mungkin sedang offline — perubahan akan diterapkan otomatis saat online.',
        'info',
      );
    }
  }

  function finishPending(message, kind) {
    if (pending && pending.timer) clearInterval(pending.timer);
    pending = null;
    var submit = $('wifi-submit');
    if (submit && state.editable) submit.disabled = false;
    setMessage($('wifi-message'), message, kind);
    $('new-pass').value = '';
    $('confirm-pass').value = '';
  }

  // ---------------------------------------------------------------------
  //  Actions
  // ---------------------------------------------------------------------
  function onLogin(event) {
    event.preventDefault();
    var button = $('login-submit');
    var errorBox = $('login-error');
    var username = $('username').value.trim();
    var password = $('password').value;

    clearMessage(errorBox);
    if (!username || !password) {
      setMessage(errorBox, 'Username dan kata sandi wajib diisi.', 'error');
      return;
    }

    button.disabled = true;
    button.textContent = 'Memproses…';

    api('api/login', { method: 'POST', body: { username: username, password: password } })
      .then(function () {
        $('password').value = '';
        return loadState();
      })
      .then(function () {
        startStatusPolling();
      })
      .catch(function (err) {
        setMessage(errorBox, err.message, 'error');
      })
      .finally(function () {
        button.disabled = false;
        button.textContent = 'Masuk';
      });
  }

  function onLogout() {
    api('api/logout', { method: 'POST', body: {} })
      .catch(function () {})
      .finally(function () {
        stopStatusPolling();
        stopUptimeTicker();
        if (pending && pending.timer) clearInterval(pending.timer);
        pending = null;
        if (rebootTimer) {
          clearTimeout(rebootTimer);
          rebootTimer = null;
        }
        var rebootBtn = $('reboot-btn');
        if (rebootBtn) {
          rebootBtn.disabled = false;
          rebootBtn.textContent = 'Reboot ONT';
        }
        state = {
          csrf: null,
          username: '',
          bands: [],
          editable: false,
          uptimeBase: null,
          uptimeAnchorMs: 0,
          uptimeOnline: false,
        };
        ssidDirty = false;
        showView('login');
        $('login-form').reset();
        clearMessage($('login-error'));
        clearMessage($('wifi-message'));
        clearMessage($('reboot-message'));
      });
  }

  function handleSessionExpired() {
    stopStatusPolling();
    stopUptimeTicker();
    if (pending && pending.timer) clearInterval(pending.timer);
    pending = null;
    if (rebootTimer) {
      clearTimeout(rebootTimer);
      rebootTimer = null;
    }
    var rebootBtn = $('reboot-btn');
    if (rebootBtn) {
      rebootBtn.disabled = false;
      rebootBtn.textContent = 'Reboot ONT';
    }
    var wifiSubmit = $('wifi-submit');
    if (wifiSubmit) {
      wifiSubmit.disabled = false;
      wifiSubmit.textContent = 'Simpan Perubahan';
    }
    state = {
      csrf: null,
      username: '',
      bands: [],
      editable: false,
      uptimeBase: null,
      uptimeAnchorMs: 0,
      uptimeOnline: false,
    };
    ssidDirty = false;
    showView('login');
    clearMessage($('wifi-message'));
    clearMessage($('reboot-message'));
    setMessage($('login-error'), 'Sesi Anda berakhir. Silakan login kembali.', 'info');
  }

  function onWifiSubmit(event) {
    event.preventDefault();
    var button = $('wifi-submit');
    var message = $('wifi-message');
    var ssid = $('ssid').value.trim();
    var pass = $('new-pass').value;
    var confirm = $('confirm-pass').value;

    clearMessage(message);

    if (!ssid) {
      setMessage(message, 'Nama WiFi tidak boleh kosong.', 'error');
      return;
    }
    if (ssid.length > 32) {
      setMessage(message, 'Nama WiFi maksimal 32 karakter.', 'error');
      return;
    }
    if (pass) {
      if (pass.length < 8 || pass.length > 63) {
        setMessage(message, 'Kata sandi WiFi harus 8-63 karakter.', 'error');
        return;
      }
      if (pass !== confirm) {
        setMessage(message, 'Kata sandi dan ulangannya tidak sama.', 'error');
        return;
      }
    }

    var bandText = state.bands
      .map(function (b) {
        return b.band || 'WiFi';
      })
      .join(' & ');

    var ok = window.confirm(
      'Simpan perubahan WiFi untuk ' +
        (bandText || 'semua band') +
        '?\n\nSemua perangkat yang tersambung WiFi akan terputus dan harus tersambung ulang.',
    );
    if (!ok) return;

    button.disabled = true;
    button.textContent = 'Menyimpan…';

    api('api/wifi', {
      method: 'POST',
      body: { csrf: state.csrf, ssid: ssid, password: pass },
    })
      .then(function (result) {
        var targetSsid = ssid;
        var alreadySame = state.bands.every(function (b) {
          return String(b.ssid || '') === targetSsid;
        });
        var passwordChanged = Boolean(pass);

        if (alreadySame && !passwordChanged) {
          setMessage(message, 'Nama WiFi tidak berubah. Tidak ada yang perlu disimpan.', 'info');
          button.disabled = false;
          button.textContent = 'Simpan Perubahan';
          return;
        }

        if (alreadySame && passwordChanged) {
          button.disabled = false;
          button.textContent = 'Simpan Perubahan';
          $('new-pass').value = '';
          $('confirm-pass').value = '';
          setMessage(
            message,
            'Kata sandi WiFi berhasil dikirim. Sambungkan ulang perangkat WiFi Anda dengan kata sandi baru.',
            'success',
          );
          return;
        }

        pending = {
          ssid: targetSsid,
          deadline: Date.now() + 4 * 60 * 1000,
          timer: null,
        };
        button.textContent = 'Menunggu perangkat…';
        setMessage(
          message,
          result.message || 'Perubahan dikirim. Menunggu perangkat menerapkan…',
          'info',
        );

        pending.timer = setInterval(function () {
          loadState()
            .then(checkPending)
            .catch(function () {});
        }, 8000);
      })
      .catch(function (err) {
        if (err.status === 401) {
          handleSessionExpired();
          return;
        }
        setMessage(message, err.message, 'error');
        button.disabled = false;
        button.textContent = 'Simpan Perubahan';
      });
  }

  function onReboot() {
    var button = $('reboot-btn');
    var message = $('reboot-message');

    var ok = window.confirm(
      'Reboot ONT sekarang?\n\nKoneksi internet akan terputus sementara (biasanya 2-5 menit). ' +
        'Jangan matikan perangkat saat proses restart berlangsung.',
    );
    if (!ok) return;

    clearMessage(message);
    button.disabled = true;
    button.textContent = 'Mengirim perintah…';

    api('api/reboot', {
      method: 'POST',
      body: { csrf: state.csrf, action: 'reboot' },
    })
      .then(function (result) {
        setMessage(
          message,
          result.message || 'Perintah reboot dikirim. ONT akan restart.',
          'success',
        );
        button.textContent = 'Menunggu ONT restart…';
        if (rebootTimer) clearTimeout(rebootTimer);
        rebootTimer = setTimeout(function () {
          rebootTimer = null;
          button.disabled = false;
          button.textContent = 'Reboot ONT';
        }, 60000);
      })
      .catch(function (err) {
        if (err.status === 401) {
          handleSessionExpired();
          return;
        }
        setMessage(message, err.message, 'error');
        button.disabled = false;
        button.textContent = 'Reboot ONT';
      });
  }

  // ---------------------------------------------------------------------
  //  Init
  // ---------------------------------------------------------------------
  function init() {
    var year = $('year');
    if (year) year.textContent = String(new Date().getFullYear());

    $('login-form').addEventListener('submit', onLogin);
    $('wifi-form').addEventListener('submit', onWifiSubmit);
    $('logout-btn').addEventListener('click', onLogout);
    $('reboot-btn').addEventListener('click', onReboot);

    var ssidInput = $('ssid');
    if (ssidInput) {
      ssidInput.addEventListener('input', function () {
        ssidDirty = true;
      });
    }

    Array.prototype.forEach.call(document.querySelectorAll('.toggle'), function (button) {
      button.addEventListener('click', function () {
        var input = $(button.getAttribute('data-target'));
        if (!input) return;
        var isPassword = input.type === 'password';
        input.type = isPassword ? 'text' : 'password';
        button.textContent = isPassword ? 'Sembunyikan' : 'Lihat';
        button.setAttribute(
          'aria-label',
          isPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi',
        );
      });
    });

    loadState()
      .then(function (data) {
        if (data) startStatusPolling();
      })
      .catch(function () {
        showView('login');
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
