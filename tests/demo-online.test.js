// Demo online: hanya di layanan khusus, wajib berkata sandi, dan terisi data contoh.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createBackend } from '../src/server/backend.js';
import { isDemoAllowed, ONLINE_DEMO_SERVICE } from '../src/server/demoMode.js';

const SERVER = fileURLToPath(new URL('../server.js', import.meta.url));
const PASSWORD = 'sandi-uji-panjang';
const child = spawn(process.execPath, [SERVER], {
  env: { PATH: process.env.PATH, PORT: '0', BASKO_DEMO: '1', K_SERVICE: ONLINE_DEMO_SERVICE, NODE_ENV: 'production', DEMO_PASSWORD: PASSWORD },
  stdio: ['ignore', 'pipe', 'pipe']
});
after(() => child.kill('SIGKILL'));
let log = '';
const ready = new Promise((resolve, reject) => {
  const read = (chunk) => {
    log += chunk;
    const port = /localhost:(\d+)/.exec(log)?.[1];
    if (port) resolve(`http://127.0.0.1:${port}`);
  };
  child.stdout.on('data', read);
  child.stderr.on('data', read);
  child.on('exit', (code) => reject(new Error(`berhenti (${code}): ${log}`)));
});
const get = async (path, headers = {}) => fetch((await ready) + path, { headers, redirect: 'manual' });
const login = async (sandi, headers = {}) =>
  fetch((await ready) + '/masuk-demo', { method: 'POST', body: new URLSearchParams({ sandi }), headers, redirect: 'manual' });

test('situs asli tidak pernah bisa menjadi demo', () => {
  const env = { BASKO_DEMO: '1', DEMO_PASSWORD: PASSWORD };
  assert.equal(isDemoAllowed({ ...env, K_SERVICE: 'basko-group' }), false);
  assert.equal(isDemoAllowed({ ...env, K_SERVICE: ONLINE_DEMO_SERVICE, DEMO_PASSWORD: '' }), false);
  assert.equal(isDemoAllowed({ ...env, K_SERVICE: ONLINE_DEMO_SERVICE, DEMO_PASSWORD: 'pendek' }), false);
  assert.equal(isDemoAllowed({ ...env, K_SERVICE: ONLINE_DEMO_SERVICE }), true);
  assert.throws(() => createBackend({}, { ...env, K_SERVICE: 'basko-group' }));
});

test('tanpa kata sandi: halaman, berkas, dan API semuanya tertutup', async () => {
  for (const path of ['/', '/admin', '/images/hero-hotel.jpg', '/sitemap.xml', '/robots.txt']) {
    const res = await get(path);
    assert.equal(res.status, 401, path);
    assert.match(res.headers.get('x-robots-tag'), /noindex/);
    assert.doesNotMatch(await res.text(), /__BASKO_DEMO__/);
  }
  for (const path of ['/api/health', '/api/catalog', '/api/admin/overview', '/API/admin/overview']) {
    assert.equal((await get(path, { authorization: 'Bearer demo:admin' })).status, 401, path);
  }
  assert.equal((await get('/', { cookie: 'basko_demo=salah' })).status, 401);
});

test('kata sandi salah ditolak, yang benar membuka demo berisi data contoh', async () => {
  assert.equal((await login('salah')).status, 401);
  const ok = await login(PASSWORD, { 'x-forwarded-proto': 'https' });
  assert.equal(ok.status, 303);
  assert.match(ok.headers.get('set-cookie'), /HttpOnly; SameSite=Lax; Secure/);
  assert.doesNotMatch(ok.headers.get('set-cookie'), new RegExp(PASSWORD));
  const cookie = ok.headers.get('set-cookie').split(';')[0];
  assert.equal((await (await get('/api/health', { cookie })).json()).mode, 'demo');
  const overview = await (await get('/api/admin/overview', { cookie, authorization: 'Bearer demo:admin' })).json();
  assert.equal(overview.bookings.length, 8);
  assert.match(log, /Data contoh siap/);
});

test('menebak kata sandi dibatasi', async () => {
  let status = 0;
  for (let i = 0; i < 25 && status !== 429; i += 1) status = (await login('tebak')).status;
  assert.equal(status, 429);
});
