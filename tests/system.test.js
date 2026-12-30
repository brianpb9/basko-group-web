// Tes ketahanan sistem: pembatas permintaan, simpanan sementara, isian kosong, dan cara server berhenti.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCache } from '../src/server/cache.js';
import { sendError } from '../src/server/errors.js';
import { createAuth, MAX_WRITES_PER_ACCOUNT } from '../src/server/http/auth.js';
import { wholeNumber } from '../src/server/http/helpers.js';
import { stopGracefully } from '../src/server/http/shutdown.js';

const SERVER = fileURLToPath(new URL('../server.js', import.meta.url));
const SHUTDOWN = new URL('../src/server/http/shutdown.js', import.meta.url).href;
const children = [];
after(() => children.forEach((c) => c.kill('SIGKILL')));

function run(args, env = {}) {
  const child = spawn(process.execPath, args, { env: { PATH: process.env.PATH, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  const ready = new Promise((resolve, reject) => {
    let log = '';
    const read = (chunk) => {
      log += chunk;
      const port = /localhost:(\d+)/.exec(log)?.[1];
      if (port) resolve(`http://127.0.0.1:${port}`);
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('exit', (code) => reject(new Error(`berhenti (${code}): ${log}`)));
  });
  return { child, ready };
}
const demo = run([SERVER], { PORT: '0', BASKO_DEMO: '1' });
const call = async (path, { as = 'admin', method = 'GET', body } = {}) => {
  const res = await fetch((await demo.ready) + path, {
    method,
    headers: { Authorization: `Bearer demo:${as}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body)
  });
  return { status: res.status, headers: res.headers, body: await res.json() };
};
const fakeRes = () => ({
  code: 200,
  status(code) {
    this.code = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  }
});

test('batas transaksi dihitung per akun, bukan per alamat internet', async () => {
  const { requireAuth } = createAuth({ adminDb: {}, isDemo: false, adminAuth: { verifyIdToken: async (uid) => ({ uid }) } });
  const post = async (uid, method = 'POST') => {
    const res = fakeRes();
    await requireAuth({ method, ip: '10.0.0.1', headers: { authorization: `Bearer ${uid}` } }, res, () => {});
    return res.code;
  };
  for (let i = 0; i < MAX_WRITES_PER_ACCOUNT; i += 1) assert.equal(await post('ani'), 200);
  assert.equal(await post('ani'), 429);
  assert.equal(await post('budi'), 200, 'orang lain di WiFi yang sama tidak ikut terblokir');
  assert.equal(await post('ani', 'GET'), 200, 'membaca tetap boleh');
});

test('simpanan sementara: dibaca sekali, dihapus saat ada perubahan, kegagalan tidak disimpan', async () => {
  let clock = 0;
  let reads = 0;
  const cache = createCache(1000, () => clock);
  const load = async () => (reads += 1);
  assert.deepEqual(await Promise.all([cache.get('a', load), cache.get('a', load)]), [1, 1]);
  cache.clear('a');
  assert.equal(await cache.get('a', load), 2);
  clock = 1001;
  assert.equal(await cache.get('a', load), 3);
  await assert.rejects(cache.get('b', async () => Promise.reject(new Error('putus'))));
  assert.equal(await cache.get('b', async () => 'pulih'), 'pulih');
});

test('perubahan admin langsung tampil ke tamu', async () => {
  const price = async () => (await call('/api/catalog')).body.rooms.find((r) => r.id === 'gbh-superior').basePrice;
  await price();
  await call('/api/admin/rooms/gbh-superior', { method: 'PATCH', body: { basePrice: 611000 } });
  assert.equal(await price(), 611000);

  const promos = (await call('/api/mall-promos')).body.promos;
  await call(`/api/admin/mall-promos/${promos[0].id}`, { method: 'PATCH', body: { active: false } });
  assert.equal((await call('/api/mall-promos')).body.promos.length, promos.length - 1);

  const seats = async () => (await call('/api/mall-events')).body.events.find((e) => e.id === 'contoh-event-1').registeredSeats || 0;
  const before = await seats();
  await call('/api/events/contoh-event-1/register', { as: 'ani', method: 'POST', body: { seats: 2 } });
  assert.equal(await seats(), before + 2);
  await call('/api/events/contoh-event-1/cancel', { as: 'ani', method: 'POST', body: {} });
  assert.equal(await seats(), before);
});

test('kolom kosong ditolak, tidak diam-diam menjadi 0', async () => {
  for (const kosong of ['', '  ', null, undefined, true, []]) assert.ok(Number.isNaN(wholeNumber(kosong)));
  assert.equal(wholeNumber('12'), 12);
  assert.equal(wholeNumber(0), 0);

  await call('/api/admin/rooms/gbh-deluxe', { method: 'PATCH', body: { availableUnits: 7 } });
  for (const availableUnits of ['', null]) {
    assert.equal((await call('/api/admin/rooms/gbh-deluxe', { method: 'PATCH', body: { availableUnits } })).status, 400);
  }
  const { rooms } = (await call('/api/admin/overview')).body;
  assert.equal(rooms.find((r) => r.id === 'gbh-deluxe').availableUnits, 7);
  assert.equal((await call('/api/admin/rooms/gbh-deluxe', { method: 'PATCH', body: { availableUnits: 0 } })).status, 200, 'angka 0 yang sengaja diisi tetap boleh');

  const { member } = (await call('/api/admin/members', { method: 'POST', body: { name: 'Kartu Uji', points: 900 } })).body;
  assert.equal((await call(`/api/admin/members/${member.uid}`, { method: 'PATCH', body: { points: '' } })).status, 400);
  const saved = (await call('/api/admin/overview')).body.members.find((m) => m.uid === member.uid);
  assert.equal(saved.points, 900);
});

test('gangguan sementara database dijawab 503 dengan arahan, bukan 500', () => {
  const log = console.error;
  console.error = () => {};
  try {
    const busy = fakeRes();
    sendError(busy, Object.assign(new Error('ABORTED'), { code: 10 }), 'Gagal.');
    assert.equal(busy.code, 503);
    assert.equal(busy.body.code, 'busy');
    const broken = fakeRes();
    sendError(broken, new Error('rusak'), 'Gagal.');
    assert.deepEqual([broken.code, broken.body.error], [500, 'Gagal.']);
  } finally {
    console.error = log;
  }
});

test('jawaban besar dikecilkan sebelum dikirim', async () => {
  const { status, headers } = await call('/api/catalog');
  assert.equal(status, 200);
  assert.ok(headers.get('content-encoding'), 'harus memakai br atau gzip');
});

test('kesehatan server memeriksa database sungguhan', async () => {
  assert.equal((await call('/api/health')).body.databaseReady, true);
  const offline = run([SERVER], { PORT: '0' });
  const res = await fetch(`${await offline.ready}/api/health`);
  assert.equal((await res.json()).databaseReady, false);
});

test('saat dihentikan, permintaan yang sedang berjalan diselesaikan dulu', { skip: process.platform === 'win32' }, async () => {
  assert.equal(typeof stopGracefully, 'function');
  const code = `
    import http from 'node:http';
    import { stopGracefully } from '${SHUTDOWN}';
    const s = http.createServer((_q, r) => { console.log('masuk'); setTimeout(() => r.end('selesai'), 400); });
    s.listen(0, '127.0.0.1', () => console.log('localhost:' + s.address().port));
    stopGracefully(s);`;
  const { child, ready } = run(['--input-type=module', '-e', code]);
  const base = await ready;
  const arrived = new Promise((resolve) => child.stdout.on('data', (d) => String(d).includes('masuk') && resolve()));
  const reply = new Promise((resolve, reject) =>
    http.get(base, { agent: false }, (r) => {
      let text = '';
      r.on('data', (d) => (text += d)).on('end', () => resolve(text));
    }).on('error', reject)
  );
  await arrived;
  const exited = once(child, 'exit');
  child.kill('SIGTERM');
  assert.equal(await reply, 'selesai');
  assert.equal((await exited)[0], 0);
});
