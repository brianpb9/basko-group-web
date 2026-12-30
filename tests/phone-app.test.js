// Aplikasi di HP dan daftar tersimpan.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { SEO_ROUTES } from '../src/data/seoRoutes.js';
import { installMode } from '../src/lib/install.js';
import { parseSaved, toggleId } from '../src/lib/saved.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url));

test('daftar tersimpan tahan terhadap isi yang rusak', () => {
  assert.deepEqual(parseSaved(null), { rooms: [], events: [] });
  assert.deepEqual(parseSaved('{rusak'), { rooms: [], events: [] });
  assert.deepEqual(parseSaved('{"rooms":["a","a",5,null],"events":"x"}'), { rooms: ['a'], events: [] });
});

test('simpan dan batal simpan, yang terbaru paling atas', () => {
  assert.deepEqual(toggleId(['a'], 'b'), ['b', 'a']);
  assert.deepEqual(toggleId(['b', 'a'], 'b'), ['a']);
  assert.equal(toggleId(Array.from({ length: 50 }, (_, i) => `k${i}`), 'baru').length, 50);
});

test('ajakan pasang hanya muncul bila memang bisa', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
  assert.equal(installMode({ standalone: true, hasPrompt: true, userAgent: iphone }), 'none');
  assert.equal(installMode({ hasPrompt: true }), 'prompt');
  assert.equal(installMode({ userAgent: iphone }), 'ios');
  assert.equal(installMode({ userAgent: mac, touchPoints: 5 }), 'ios');
  assert.equal(installMode({ userAgent: mac, touchPoints: 0 }), 'none');
});

test('ikon di manifest ada dan ukurannya benar, pintasan menuju halaman yang ada', () => {
  const m = JSON.parse(read('public/manifest.webmanifest'));
  for (const icon of m.icons) {
    const png = read(`public${icon.src}`);
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes, icon.src);
  }
  for (const s of m.shortcuts) assert.ok(SEO_ROUTES[s.url], s.url);
});

test('tanpa internet hanya halaman yang diganti; harga dan pesanan tidak pernah dari simpanan', async () => {
  const on = {};
  const offline = { offline: true };
  vm.runInNewContext(read('public/sw.js').toString(), {
    URL,
    Promise,
    fetch: async () => { throw new Error('putus'); },
    caches: { match: async () => offline, open: async () => ({ addAll: async () => {} }), keys: async () => [] },
    self: { addEventListener: (name, fn) => { on[name] = fn; }, skipWaiting() {}, clients: { claim() {} } }
  });
  const ask = (url, mode) => {
    let answer;
    on.fetch({ request: { url, mode }, respondWith: (p) => { answer = p; } });
    return answer;
  };
  assert.equal(await ask('https://contoh.test/event-padang', 'navigate'), offline);
  assert.equal(ask('https://contoh.test/api/catalog', 'cors'), undefined);
  assert.equal(ask('https://contoh.test/api/my-bookings', 'cors'), undefined);
});
