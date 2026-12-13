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
  var statusTimer = null;
  var uptimeTimer = null;
  var rebootTimer = null;
  // UI WiFi per band: { [band]: { form, ssid, pass, confirm, current, message,
  //   button, dirty, pending: { ssid, deadline } | null } }
  var wifiUi = {};
  var wifiSignature = '';
  var wifiPollTimer = null;

  function freshState() {
    return {
      csrf: null,
      username: '',
      bands: [],
      editable: false,
      uptimeBase: null,
      uptimeAnchorMs: 0,
      uptimeOnline: false,
    };
  }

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
  //  WiFi per band (2.4G / 5G diatur terpisah)
  // ---------------------------------------------------------------------
  function bandKey(band) {
    return String(band || 'wifi').replace(/[^A-Za-z0-9]/g, '').toLowerCase();
  }

  function bandLabel(band) {
    if (band === '2.4G') return 'WiFi 2.4 GHz';
    if (band === '5G') return 'WiFi 5 GHz';
    return 'WiFi';
  }

  function el(tag, attrs, textValue) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        node.setAttribute(key, attrs[key]);
      });
    }
    if (textValue !== undefined) node.textContent = textValue;
    return node;
  }

  function buildBandForm(band) {
    var key = bandKey(band);
    var form = el('form', { class: 'wifi-band', 'data-band': band, novalidate: '' });

    var head = el('div', { class: 'wifi-band-head' });
    head.appendChild(el('span', { class: 'band-badge' }, bandLabel(band)));
    var current = el('span', { class: 'band-current' }, 'Nama saat ini');
    var currentName = el('strong', null, '—');
    current.appendChild(currentName);
    head.appendChild(current);
    form.appendChild(head);

    form.appendChild(el('label', { for: 'ssid-' + key }, 'Nama WiFi ' + band));
    var ssid = el('input', {
      id: 'ssid-' + key,
      type: 'text',
      maxlength: '32',
      autocomplete: 'off',
      spellcheck: 'false',
      placeholder: 'Nama WiFi ' + band + ' baru',
    });
    form.appendChild(ssid);

    form.appendChild(el('label', { for: 'last-pass-' + key }, 'Kata sandi WiFi ' + band + ' terakhir'));
    var lastPassGroup = el('div', { class: 'input-group last-pass-group hidden' });
    var lastPassInput = el('input', {
      id: 'last-pass-' + key,
      type: 'password',
      readonly: '',
      class: 'last-pass-input',
      autocomplete: 'off',
    });
    lastPassGroup.appendChild(lastPassInput);
    lastPassGroup.appendChild(
      el(
        'button',
        {
          type: 'button',
          class: 'toggle',
          'data-target': 'last-pass-' + key,
          'aria-label': 'Tampilkan kata sandi',
        },
        'Lihat',
      ),
    );
    lastPassGroup.appendChild(
      el(
        'button',
        {
          type: 'button',
          class: 'toggle copy-pass',
          'data-copy': 'last-pass-' + key,
          'aria-label': 'Salin kata sandi',
        },
        'Salin',
      ),
    );
    form.appendChild(lastPassGroup);

    var lastPassEmpty = el(
      'p',
      { class: 'hint last-pass-empty' },
      'Belum tercatat — ONT tidak menampilkan kata sandi lama. Setelah Anda mengganti kata sandi di sini, kata sandi terakhir akan tampil di kolom ini.',
    );
    form.appendChild(lastPassEmpty);

    form.appendChild(el('label', { for: 'pass-' + key }, 'Kata sandi WiFi ' + band + ' baru'));
    var group = el('div', { class: 'input-group' });
    var pass = el('input', {
      id: 'pass-' + key,
      type: 'password',
      maxlength: '63',
      autocomplete: 'new-password',
      placeholder: 'Kosongkan bila tidak diganti',
    });
    group.appendChild(pass);
    group.appendChild(
      el(
        'button',
        {
          type: 'button',
          class: 'toggle',
          'data-target': 'pass-' + key,
          'aria-label': 'Tampilkan kata sandi',
        },
        'Lihat',
      ),
    );
    form.appendChild(group);

    form.appendChild(el('label', { for: 'confirm-' + key }, 'Ulangi kata sandi WiFi ' + band));
    var confirm = el('input', {
      id: 'confirm-' + key,
      type: 'password',
      maxlength: '63',
      autocomplete: 'new-password',
      placeholder: 'Ulangi kata sandi',
    });
    form.appendChild(confirm);

    form.appendChild(
      el(
        'p',
        { class: 'hint' },
        'Minimal 8 karakter. Hanya perangkat yang tersambung ke WiFi ' +
          band +
          ' yang akan terputus dan perlu tersambung ulang.',
      ),
    );

    var message = el('p', { class: 'alert hidden', role: 'status' });
    form.appendChild(message);

    var button = el('button', { type: 'submit', class: 'primary' }, 'Simpan WiFi ' + band);
    form.appendChild(button);

    var ui = {
      band: band,
      form: form,
      ssid: ssid,
      pass: pass,
      confirm: confirm,
      current: currentName,
      lastPassGroup: lastPassGroup,
      lastPassInput: lastPassInput,
      lastPassEmpty: lastPassEmpty,
      message: message,
      button: button,
      dirty: false,
      pending: null,
    };

    ssid.addEventListener('input', function () {
      ui.dirty = true;
    });
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      onBandSubmit(ui);
    });

    return ui;
  }

  function updateLastPassword(ui, value) {
    var val = String(value || '');
    if (val) {
      ui.lastPassInput.value = val;
      ui.lastPassGroup.classList.remove('hidden');
      ui.lastPassEmpty.classList.add('hidden');
    } else {
      ui.lastPassInput.value = '';
      ui.lastPassGroup.classList.add('hidden');
      ui.lastPassEmpty.classList.remove('hidden');
    }
  }

  function resetWifiUi() {
    stopWifiPolling();
    wifiUi = {};
    wifiSignature = '';
    var box = $('wifi-bands');
    if (box) box.textContent = '';
    clearMessage($('wifi-message'));
  }

  function renderWifi() {
    var box = $('wifi-bands');
    var notice = $('wifi-message');
    if (!box) return;

    if (!state.editable || !state.bands.length) {
      resetWifiUi();
      setMessage(
        notice,
        state.bands.length
          ? 'Perangkat ini belum mendukung pengaturan WiFi melalui portal. Hubungi admin.'
          : 'Data WiFi belum tersedia. Perangkat mungkin sedang offline.',
        'info',
      );
      return;
    }
    clearMessage(notice);

    // Bangun ulang form hanya bila daftar band berubah, agar isian pengguna
    // tidak hilang setiap kali status diperbarui.
    var signature = state.bands
      .map(function (b) {
        return b.band;
      })
      .join('|');
    if (signature !== wifiSignature) {
      stopWifiPolling();
      wifiUi = {};
      box.textContent = '';
      state.bands.forEach(function (b) {
        var ui = buildBandForm(b.band);
        wifiUi[b.band] = ui;
        box.appendChild(ui.form);
      });
      wifiSignature = signature;
    }

    state.bands.forEach(function (b) {
      var ui = wifiUi[b.band];
      if (!ui) return;
      ui.current.textContent = b.ssid || '(tanpa nama)';
      updateLastPassword(ui, b.password || '');
      if (!ui.dirty && !ui.pending && document.activeElement !== ui.ssid) {
        ui.ssid.value = b.ssid || '';
      }
      if (!ui.pending) {
        ui.button.disabled = false;
        ui.button.textContent = 'Simpan WiFi ' + b.band;
      }
    });
  }

  function currentSsidOf(band) {
    for (var i = 0; i < state.bands.length; i += 1) {
      if (state.bands[i].band === band) return String(state.bands[i].ssid || '');
    }
    return '';
  }

  function anyPending() {
    return Object.keys(wifiUi).some(function (band) {
      return Boolean(wifiUi[band].pending);
    });
  }

  function startWifiPolling() {
    if (wifiPollTimer) return;
    wifiPollTimer = setInterval(function () {
      loadState()
        .then(checkPending)
        .catch(function () {});
    }, 8000);
  }

  function stopWifiPolling() {
    if (wifiPollTimer) {
      clearInterval(wifiPollTimer);
      wifiPollTimer = null;
    }
  }

  function checkPending() {
    Object.keys(wifiUi).forEach(function (band) {
      var ui = wifiUi[band];
      if (!ui.pending) return;
      if (currentSsidOf(band) === ui.pending.ssid) {
        finishPending(
          ui,
          'WiFi ' + band + ' berhasil diperbarui. Sambungkan ulang perangkat Anda ke "' +
            ui.pending.ssid +
            '".',
          'success',
        );
      } else if (Date.now() > ui.pending.deadline) {
        finishPending(
          ui,
          'Perubahan WiFi ' +
            band +
            ' sudah dikirim, tetapi perangkat belum melaporkan nama baru. Perubahan akan diterapkan otomatis saat perangkat online.',
          'info',
        );
      }
    });
    if (!anyPending()) stopWifiPolling();
  }

  function finishPending(ui, message, kind) {
    ui.pending = null;
    ui.dirty = false;
    ui.button.disabled = false;
    ui.button.textContent = 'Simpan WiFi ' + ui.band;
    ui.ssid.value = currentSsidOf(ui.band) || ui.ssid.value;
    setMessage(ui.message, message, kind);
  }

  function onBandSubmit(ui) {
    if (ui.pending) return;
    var band = ui.band;
    var ssid = ui.ssid.value.trim();
    var pass = ui.pass.value;
    var confirm = ui.confirm.value;
    var currentSsid = currentSsidOf(band);

    clearMessage(ui.message);

    if (!ssid) {
      setMessage(ui.message, 'Nama WiFi ' + band + ' tidak boleh kosong.', 'error');
      return;
    }
    if (ssid.length > 32) {
      setMessage(ui.message, 'Nama WiFi maksimal 32 karakter.', 'error');
      return;
    }
    if (pass) {
      if (pass.length < 8 || pass.length > 63) {
        setMessage(ui.message, 'Kata sandi WiFi harus 8-63 karakter.', 'error');
        return;
      }
      if (pass !== confirm) {
        setMessage(ui.message, 'Kata sandi dan ulangannya tidak sama.', 'error');
        return;
      }
    } else if (confirm) {
      setMessage(ui.message, 'Isi juga kolom kata sandi baru, atau kosongkan keduanya.', 'error');
      return;
    }

    var ssidChanged = ssid !== currentSsid;
    if (!ssidChanged && !pass) {
      setMessage(ui.message, 'Tidak ada perubahan pada WiFi ' + band + '.', 'info');
      return;
    }

    var changes = [];
    if (ssidChanged) changes.push('nama menjadi "' + ssid + '"');
    if (pass) changes.push('kata sandi');
    var ok = window.confirm(
      'Ubah ' +
        changes.join(' dan ') +
        ' untuk WiFi ' +
        band +
        '?\n\nHanya perangkat yang tersambung ke WiFi ' +
        band +
        ' yang akan terputus. WiFi frekuensi lain tidak berubah.',
    );
    if (!ok) return;

    ui.button.disabled = true;
    ui.button.textContent = 'Menyimpan…';

    api('api/wifi', {
      method: 'POST',
      body: { csrf: state.csrf, band: band, ssid: ssid, password: pass },
    })
      .then(function (result) {
        if (pass || result.lastPassword) {
          updateLastPassword(ui, pass || result.lastPassword);
        }
        ui.pass.value = '';
        ui.confirm.value = '';
        ui.pass.type = 'password';
        var toggle = ui.form.querySelector('.toggle[data-target="pass-' + bandKey(band) + '"]');
        if (toggle) {
          toggle.textContent = 'Lihat';
          toggle.setAttribute('aria-label', 'Tampilkan kata sandi');
        }

        if (!ssidChanged) {
          ui.button.disabled = false;
          ui.button.textContent = 'Simpan WiFi ' + band;
          setMessage(
            ui.message,
            (result.message || 'Kata sandi WiFi ' + band + ' dikirim.') +
              ' Sambungkan ulang perangkat Anda dengan kata sandi baru.',
            'success',
          );
          return;
        }

        ui.pending = { ssid: ssid, deadline: Date.now() + 4 * 60 * 1000 };
        ui.button.textContent = 'Menunggu perangkat…';
        setMessage(
          ui.message,
          result.message || 'Perubahan WiFi ' + band + ' dikirim. Menunggu perangkat menerapkan…',
          'info',
        );
        startWifiPolling();
      })
      .catch(function (err) {
        if (err.status === 401) {
          handleSessionExpired();
          return;
        }
        setMessage(ui.message, err.message, 'error');
        ui.button.disabled = false;
        ui.button.textContent = 'Simpan WiFi ' + band;
      });
  }

  // ---------------------------------------------------------------------
  //  Render
  // ---------------------------------------------------------------------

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

    renderWifi();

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

  function resetToLogin() {
    stopStatusPolling();
    stopUptimeTicker();
    resetWifiUi();
    if (rebootTimer) {
      clearTimeout(rebootTimer);
      rebootTimer = null;
    }
    var rebootBtn = $('reboot-btn');
    if (rebootBtn) {
      rebootBtn.disabled = false;
      rebootBtn.textContent = 'Reboot ONT';
    }
    state = freshState();
    showView('login');
    clearMessage($('reboot-message'));
  }

  function onLogout() {
    api('api/logout', { method: 'POST', body: {} })
      .catch(function () {})
      .finally(function () {
        resetToLogin();
        $('login-form').reset();
        clearMessage($('login-error'));
      });
  }

  function handleSessionExpired() {
    resetToLogin();
    setMessage($('login-error'), 'Sesi Anda berakhir. Silakan login kembali.', 'info');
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
    $('logout-btn').addEventListener('click', onLogout);
    $('reboot-btn').addEventListener('click', onReboot);

    document.addEventListener('click', function (event) {
      var copyBtn = event.target && event.target.closest ? event.target.closest('.copy-pass') : null;
      if (copyBtn) {
        var targetInput = $(copyBtn.getAttribute('data-copy'));
        if (!targetInput || !targetInput.value) return;
        var markCopied = function () {
          copyBtn.textContent = 'Tersalin';
          if (copyBtn._copyTimer) clearTimeout(copyBtn._copyTimer);
          copyBtn._copyTimer = setTimeout(function () {
            copyBtn.textContent = 'Salin';
          }, 1500);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(targetInput.value).then(markCopied).catch(function () {});
        } else {
          var prevType = targetInput.type;
          targetInput.type = 'text';
          targetInput.select();
          try {
            if (document.execCommand('copy')) markCopied();
          } catch (err) {}
          targetInput.type = prevType;
        }
        return;
      }

      var button = event.target && event.target.closest ? event.target.closest('.toggle') : null;
      if (!button) return;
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
