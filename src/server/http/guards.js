// Pagar di depan semua jalur: header keamanan, pembatas permintaan, dan pembersih nama petugas.
import { secretMatches } from './auth.js';

// Lightweight in-memory sliding-window rate limiter for write endpoints
function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 30, label = 'permintaan' } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    const now = Date.now();
    const bucket = (hits.get(ip) || []).filter((ts) => now - ts < windowMs);
    if (bucket.length >= max) {
      return res.status(429).json({
        error: `Terlalu banyak ${label} dalam waktu singkat. Mohon tunggu beberapa menit lalu coba lagi.`
      });
    }
    bucket.push(now);
    hits.set(ip, bucket);
    if (hits.size > 2000) {
      for (const [k, arr] of hits.entries()) {
        if (!arr.length || now - arr[arr.length - 1] >= windowMs) hits.delete(k);
      }
    }
    return next();
  };
}

// Nama petugas hanya untuk admin; jawaban ke tamu dibersihkan di satu tempat.
const STAFF_FIELDS = new Set(['verifiedBy', 'updatedBy', 'reviewedBy', 'refundedBy', 'redeemedBy', 'issuedBy', 'revokedBy', 'createdBy']);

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
  // Enterprise HTTP security headers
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

  const limiter = (max, label) => createRateLimiter({ max: isDemo ? 5000 : max, label });

  const writeRateLimit = limiter(30, 'transaksi');

  const quoteRateLimit = limiter(200, 'pengecekan harga');

  const lookupRateLimit = limiter(20, 'pengecekan kode booking');

  const promoRateLimit = limiter(60, 'pengecekan promo');

  const readRateLimit = limiter(400, 'pengecekan');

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
