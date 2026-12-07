#!/usr/bin/env node
'use strict';

// =============================================================================
//  lintasjbACS — utilitas akun Portal Pelanggan
//
//  Penggunaan (di dalam container):
//    node /app/reset-password.js --list
//    node /app/reset-password.js <username-pppoe> [kata-sandi-baru]
//
//  Bila kata sandi baru tidak diberikan, dibuat acak 10 karakter.
//  Setelah mengubah, restart container agar server memuat data terbaru:
//    docker compose restart portal
// =============================================================================

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DATA_DIR = process.env.DATA_DIR || '/data';
const USERS_FILE = path.join(DATA_DIR, 'customers.json');

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 32);
  return 'scrypt$' + salt.toString('base64') + '$' + hash.toString('base64');
}

function load() {
  if (!fs.existsSync(USERS_FILE)) return { version: 1, users: {} };
  return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
}

function save(data) {
  const tmp = USERS_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, USERS_FILE);
}

const args = process.argv.slice(2);

if (!args.length || args[0] === '--help' || args[0] === '-h') {
  console.log('Penggunaan:');
  console.log('  node /app/reset-password.js --list');
  console.log('  node /app/reset-password.js <username-pppoe> [kata-sandi-baru]');
  process.exit(0);
}

const data = load();
data.users = data.users || {};

if (args[0] === '--list') {
  const rows = Object.keys(data.users).sort();
  if (!rows.length) {
    console.log('Belum ada akun pelanggan.');
    process.exit(0);
  }
  console.log('username'.padEnd(28), 'perangkat'.padEnd(44), 'login terakhir');
  for (const key of rows) {
    const u = data.users[key];
    const last = u.lastLoginAt ? new Date(u.lastLoginAt).toISOString() : '-';
    console.log(String(u.username || key).padEnd(28), String(u.deviceId || '').padEnd(44), last);
  }
  process.exit(0);
}

const username = String(args[0]).trim();
const key = username.toLowerCase();
if (!data.users[key]) {
  console.error('Akun tidak ditemukan: ' + username);
  console.error('Jalankan --list untuk melihat daftar akun.');
  process.exit(1);
}

const newPassword =
  args[1] || crypto.randomBytes(8).toString('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 10) || 'Lintas2026';

data.users[key].passwordHash = hashPassword(newPassword);
data.users[key].passwordResetAt = Date.now();
save(data);

console.log('Kata sandi baru untuk ' + username + ': ' + newPassword);
console.log('Jalankan: docker compose restart portal');
