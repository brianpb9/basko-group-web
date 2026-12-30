// Hanya menyiapkan halaman "tidak ada internet". Harga, stok, dan pesanan selalu diambil langsung dari server.
const CACHE = 'basko-offline-1';
const FILES = ['/offline.html', '/images/app/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('basko-offline-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/offline.html')));
  } else if (new URL(request.url).pathname === FILES[1]) {
    event.respondWith(fetch(request).catch(() => caches.match(FILES[1])));
  }
});
