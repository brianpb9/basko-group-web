// Pagar di depan semua jalur: header keamanan, pembatas permintaan, dan pembersih nama petugas.
import { secretMatches } from './auth.js';
import { createDemoGate } from './demoGate.js';
import { createRateLimiter } from './rateLimit.js';

// Nama petugas hanya untuk admin; jawaban ke tamu dibersihkan di satu tempat.
const STAFF_FIELDS = new Set(['verifiedBy', 'updatedBy', 'reviewedBy', 'refundedBy', 'redeemedBy', 'issuedBy', 'revokedBy', 'createdBy', 'contactedBy']);

function withoutStaff(value) {
  if (Array.isArray(value)) return value.map(withoutStaff);
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k]) => !STAFF_FIELDS.has(k))
      .map(([k, v]) => [k, k === 'cancelledBy' && v !== 'guest' ? 'staff' : withoutStaff(v)])
  );
}

// Nomor dokumen dari alamat harus berbentuk wajar; Firestore menolak '/', '.', '..', dan '__x__'.
const isSafeDocId = (id) => /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}$/.test(id) && !/^__.*__$/.test(id);

export function applyGuards(app, { isDemo }) {
  // Header keamanan
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  if (isDemo && process.env.DEMO_PASSWORD) app.use(createDemoGate(process.env.DEMO_PASSWORD));

  const limiter = (max, label) => createRateLimiter({ max: isDemo ? 5000 : max, label });

  // Satu alamat internet bisa dipakai banyak orang (WiFi mal, jaringan seluler), jadi batas per alamat longgar.
  // Batas ketat untuk pesan dan daftar dihitung per akun di auth.js.
  const writeRateLimit = limiter(300, 'transaksi');
  const quoteRateLimit = limiter(1000, 'pengecekan harga');
  const promoRateLimit = limiter(300, 'pengecekan promo');
  const readRateLimit = limiter(2000, 'pengecekan');
  // Tetap ketat: dua ini bisa dipakai menebak-nebak kode.
  const lookupRateLimit = limiter(20, 'pengecekan kode booking');
  const adminKeyRateLimit = limiter(20, 'percobaan kunci admin');

  app.use('/api', (req, res, next) => {
    if (req.path.startsWith('/admin/')) {
      const key = req.headers['x-admin-api-key'];
      if (key && !secretMatches(key, process.env.ADMIN_API_KEY)) return adminKeyRateLimit(req, res, next);
      return next();
    }
    const json = res.json.bind(res);
    res.json = (body) => json(withoutStaff(body));
    return next();
  });

  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/admin/') && req.path !== '/health') return readRateLimit(req, res, next);
    if (req.method !== 'POST' || req.path.startsWith('/webhooks/') || req.path.startsWith('/admin/')) return next();
    if (req.path === '/bookings/quote') return quoteRateLimit(req, res, next);
    if (req.path === '/bookings/lookup') return lookupRateLimit(req, res, next);
    if (req.path === '/promo/validate') return promoRateLimit(req, res, next);
    return writeRateLimit(req, res, next);
  });

  for (const name of ['id', 'bookingId', 'roomId', 'uid']) {
    app.param(name, (_req, res, next, value) =>
      isSafeDocId(value) ? next() : res.status(404).json({ error: 'Data tidak ditemukan.' })
    );
  }
}
