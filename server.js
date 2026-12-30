import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SEED_ROOMS,
  SEED_TENANTS,
  SEED_MALL_PROMOS,
  TENANT_LOGO_PRESETS,
  SEED_MALL_EVENTS,
  INACTIVE_TENANT_IDS,
  LEGACY_SAMPLE_PROMO_IDS,
  LEGACY_SAMPLE_EVENT_IDS
} from './src/data/seedData.js';
import { memberNightlyRate, PADEL_MEMBER_DISCOUNT_PCT } from './src/data/membership.js';
import { addDays, wibDate } from './src/lib/wib.js';
import { EVENT_PLACES } from './src/data/eventPlaces.js';
import { cancelEventRegistration, deleteEvent, parseEventTimes, registerForEvent } from './src/server/eventFlow.js';
import { SEO_ROUTES, SITE_ORIGIN, normalizePathname, buildJsonLd } from './src/data/seoRoutes.js';
import {
  parseIsoDateUTC,
  calcExactNights,
  PROMO_CODES,
  evaluatePromoCode,
  validateInquiryPayload,
  PADEL_COURTS,
  PADEL_HOURS,
  PADEL_ADDONS,
  LEGACY_SAMPLE_MATCH_IDS,
  getPadelHourPrice,
  computePadelQuote,
  generateShuttleCode
} from './src/server/bookingService.js';
import { FREE_SHUTTLE_INFO, FREE_SHUTTLE_CAPACITY } from './src/data/shuttleSchedule.js';
import {
  resolvePaymentChannel,
  availableChannels,
  getGatewayConfig,
  createGatewayPayment,
  verifyXenditWebhook,
  verifyDuitkuWebhook,
  buildPmsBookingPayload,
  dispatchPmsWebhook
} from './src/server/paymentGateway.js';
import { createBackend, DEMO_ADMIN_EMAIL } from './src/server/backend.js';
import { HttpError, sendError } from './src/server/errors.js';
import {
  HOLD_MS,
  applyProviderEvent,
  bookedUnitsAtPeak,
  bookingsFrom,
  canGuestCancel,
  cancelBooking,
  createBooking,
  effectiveStatus,
  expireIfDue,
  isBookableProperty,
  loadRoom,
  openPayment,
  quoteStay,
  roomUnits,
  settlePayment
} from './src/server/bookingFlow.js';
import { bookPadel, cancelPadel, isPastSlot, markPadelRefunded, settlePadel } from './src/server/padelFlow.js';
import { submitReceipt, reviewReceipt } from './src/server/receiptFlow.js';
import { applyDelta, readLoyalty, reverseLoyalty } from './src/server/loyalty.js';
import { adjustCard, guestProfile, issueCard, registerMember } from './src/server/memberFlow.js';
import { claimVoucher, redeemVoucher, voucherStatus } from './src/server/voucherFlow.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const configPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));

const backend = createBackend(firebaseConfig);
const adminDb = backend.db;
const adminAuth = backend.auth;
const isDemo = backend.mode === 'demo';
const holdMs = isDemo && Number(process.env.DEMO_HOLD_MS) > 0 ? Number(process.env.DEMO_HOLD_MS) : HOLD_MS;
const publicBaseUrl = String(process.env.PUBLIC_BASE_URL || SITE_ORIGIN).replace(/\/$/, '');

let catalogSynced = false;

// Hanya menambah kamar/tenant yang belum ada. Harga, kuota, dan data yang sudah diubah admin tidak disentuh.
async function syncCatalogToFirestore() {
  if (!adminDb || catalogSynced) return;
  try {
    for (const [name, items] of [['rooms', SEED_ROOMS], ['tenants', SEED_TENANTS]]) {
      const snap = await adminDb.collection(name).get();
      const known = new Set(snap.docs.map((d) => d.id));
      await Promise.all(
        items
          .filter((item) => !known.has(item.id))
          .map((item) =>
            adminDb.collection(name).doc(item.id).create(item).catch((err) => {
              if (err?.code !== 6) throw err; // 6 = sudah dibuat server lain pada saat yang sama
            })
          )
      );
    }
    catalogSynced = true;
  } catch (err) {
    console.warn('Catalog sync skipped (check credentials/network):', err?.message || err);
  }
}

const adminLabelOf = (req) => req.user?.email || 'admin-api';
const docsOf = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const newestFirst = (key = 'createdAt') => (a, b) => String(b[key] || '').localeCompare(String(a[key] || ''));

function publicRooms(rooms) {
  return rooms
    .filter((r) => isBookableProperty(r.propertyId))
    .map((r) => ({ ...r, memberPrice: memberNightlyRate(r.basePrice, 'Classic') }));
}

const publicTenants = (tenants) => tenants.filter((t) => t.active !== false && !INACTIVE_TENANT_IDS.has(t.id));

// Contoh lama yang belum pernah diedit admin disembunyikan dari publik.
const isUntouchedSample = (doc, legacyIds) => legacyIds.has(doc.id) && doc.createdAt === doc.updatedAt;
// Contoh tetap contoh sampai judulnya diganti; sekadar menyalakan/mematikan tidak menjadikannya promo asli.
const keepsSample = (doc, legacyIds, changes) =>
  (Boolean(doc.sample) || isUntouchedSample(doc, legacyIds)) && (changes.title === undefined || changes.title === doc.title);
const isPublicPromo = (p) => p.active !== false && (isDemo || !p.sample) && !isUntouchedSample(p, LEGACY_SAMPLE_PROMO_IDS);
const isPublicEvent = (e) => e.active !== false && (isDemo || !e.sample) && !isUntouchedSample(e, LEGACY_SAMPLE_EVENT_IDS);
const byCmsOrder = (a, b) =>
  Number(a.sortOrder ?? 99) - Number(b.sortOrder ?? 99) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));

function requireDb(_req, res, next) {
  if (!adminDb) return res.status(503).json({ error: 'Layanan sedang tidak tersedia. Coba lagi beberapa saat.' });
  return next();
}

// Dipakai halaman yang boleh dibuka tanpa masuk, tetapi menampilkan harga member bila sudah masuk.
async function optionalAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  if (adminAuth && header.startsWith('Bearer ')) {
    req.user = await adminAuth.verifyIdToken(header.slice(7).trim()).catch(() => null);
  }
  next();
}

function secretMatches(given, expected) {
  const digest = (v) => crypto.createHash('sha256').update(String(v)).digest();
  return Boolean(given && expected) && crypto.timingSafeEqual(digest(given), digest(expected));
}

async function requireAuth(req, res, next) {
  if (!adminAuth) {
    return res.status(503).json({ error: 'Authentication service unavailable' });
  }
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing bearer token' });
  }
  try {
    const idToken = authHeader.slice(7).trim();
    const decoded = await adminAuth.verifyIdToken(idToken);
    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// Daftar admin hanya dari pengaturan server ADMIN_EMAILS (pisahkan dengan koma). Kosong = tidak ada admin.
function getAllowedAdminEmails() {
  const raw = isDemo ? DEMO_ADMIN_EMAIL : process.env.ADMIN_EMAILS || '';
  return new Set(raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
}

async function requireAdmin(req, res, next) {
  // Support automated PMS/ERP API Key if configured
  if (secretMatches(req.headers['x-admin-api-key'], process.env.ADMIN_API_KEY)) {
    req.isAdminApiKey = true;
    return next();
  }

  // Otherwise verify Firebase Google Sign-In ID Token against Admin Email Allowlist
  if (!adminAuth) {
    return res.status(503).json({ error: 'Authentication service unavailable' });
  }
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Login akun Admin Basko diperlukan.' });
  }
  try {
    const idToken = authHeader.slice(7).trim();
    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = String(decoded.email || '').trim().toLowerCase();
    if (!email || decoded.email_verified !== true || !getAllowedAdminEmails().has(email)) {
      return res.status(403).json({ error: 'Akses khusus staf & manajemen Basko Padang.' });
    }
    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({ error: 'Sesi admin tidak valid atau kedaluwarsa.' });
  }
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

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

const limiter = (max, label) => createRateLimiter({ max: isDemo ? 5000 : max, label });
const writeRateLimit = limiter(30, 'transaksi');
const quoteRateLimit = limiter(200, 'pengecekan harga');
const lookupRateLimit = limiter(20, 'pengecekan kode booking');
const promoRateLimit = limiter(60, 'pengecekan promo');

const readRateLimit = limiter(400, 'pengecekan');
const adminKeyRateLimit = limiter(20, 'percobaan kunci admin');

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

// Nomor dokumen dari alamat harus berbentuk wajar; Firestore menolak '/', '.', '..', dan '__x__'.
const isSafeDocId = (id) => /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}$/.test(id) && !/^__.*__$/.test(id);
for (const name of ['id', 'bookingId', 'roomId', 'uid']) {
  app.param(name, (_req, res, next, value) =>
    isSafeDocId(value) ? next() : res.status(404).json({ error: 'Data tidak ditemukan.' })
  );
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'basko-padang-web', mode: backend.mode, databaseReady: Boolean(adminDb) });
});

app.get('/api/payment-methods', (_req, res) => {
  const cfg = getGatewayConfig();
  res.json({
    onlinePaymentEnabled: cfg.onlinePaymentEnabled,
    demo: isDemo,
    channels: availableChannels(cfg).map(({ id, group, label, sub, badge, bookingMethod }) => ({ id, group, label, sub, badge, bookingMethod }))
  });
});

app.get('/api/catalog', async (_req, res) => {
  const fallback = () => res.json({ rooms: publicRooms(SEED_ROOMS), tenants: publicTenants(SEED_TENANTS), source: 'fallback' });
  if (!adminDb) return fallback();
  try {
    await syncCatalogToFirestore();
    const [roomsSnap, tenantsSnap] = await Promise.all([
      adminDb.collection('rooms').orderBy('sortOrder', 'asc').get(),
      adminDb.collection('tenants').get()
    ]);
    if (roomsSnap.empty || tenantsSnap.empty) return fallback();
    return res.json({ rooms: publicRooms(docsOf(roomsSnap)), tenants: publicTenants(docsOf(tenantsSnap)), source: 'firestore' });
  } catch (err) {
    console.warn('Catalog read fallback:', err?.message || err);
    return fallback();
  }
});

// Sisa kamar per tanggal. Bila data tidak terbaca, jawabannya "tidak tahu" (503), bukan "tersedia".
app.get('/api/availability', requireDb, async (req, res) => {
  const checkIn = String(req.query.checkIn || '');
  const checkOut = String(req.query.checkOut || '');
  const propertyId = String(req.query.propertyId || 'all');
  const nights = calcExactNights(checkIn, checkOut);
  if (!nights) {
    return res.status(400).json({ error: 'Parameter checkIn & checkOut wajib format YYYY-MM-DD dan checkOut > checkIn.' });
  }
  try {
    await syncCatalogToFirestore();
    const [roomsSnap, bookingsSnap] = await Promise.all([
      adminDb.collection('rooms').orderBy('sortOrder', 'asc').get(),
      bookingsFrom(adminDb, checkIn).get()
    ]);
    const bookings = bookingsSnap.docs.map((d) => d.data());
    const availability = publicRooms(docsOf(roomsSnap))
      .filter((r) => propertyId === 'all' || r.propertyId === propertyId)
      .map((r) => {
        const used = bookedUnitsAtPeak(bookings.filter((b) => b.roomId === r.id), checkIn, checkOut);
        const remainingUnits = Math.max(0, roomUnits(r) - used);
        return { roomId: r.id, propertyId: r.propertyId, name: r.name, remainingUnits, available: remainingUnits > 0 };
      });
    return res.json({ checkIn, checkOut, nights, propertyId, availability });
  } catch (err) {
    console.error('Availability failed:', err);
    return res.status(503).json({ error: 'Ketersediaan kamar belum bisa dicek. Coba lagi beberapa saat.' });
  }
});

// Public Promo & Corporate Rate catalog
app.get('/api/promos', (_req, res) => {
  res.json({ promos: PROMO_CODES });
});

app.post('/api/promo/validate', (req, res) => {
  const { code = '', roomSubtotal = 0, nights = 1 } = req.body || {};
  const result = evaluatePromoCode(code, {
    roomSubtotal: Math.max(0, Math.trunc(Number(roomSubtotal) || 0)),
    nights: Math.max(1, Math.trunc(Number(nights) || 1))
  });
  if (result.error) {
    return res.status(400).json({ error: result.error });
  }
  return res.json(result);
});

// Harga resmi dihitung server
app.post('/api/bookings/quote', requireDb, optionalAuth, async (req, res) => {
  try {
    const input = req.body || {};
    const [room, memberSnap] = await Promise.all([
      loadRoom((ref) => ref.get(), adminDb, input.roomId),
      req.user ? adminDb.collection('members').doc(req.user.uid).get() : null
    ]);
    const { room: r, plan, ...prices } = quoteStay(room, { ratePlan: 'breakfast', roomsCount: 1, addons: [], ...input }, memberSnap?.exists ? memberSnap.data() : null);
    return res.json({ roomId: r.id, propertyId: r.propertyId, propertyName: r.propertyName, roomName: r.name, ratePlan: plan.id, ratePlanLabel: plan.label, ...prices });
  } catch (err) {
    return sendError(res, err, 'Harga belum bisa dihitung.');
  }
});

// Cek e-voucher tanpa masuk: kode booking DAN email harus cocok. Memakai POST supaya email tidak tercatat di alamat web.
app.post('/api/bookings/lookup', requireDb, async (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!code || !email) return res.status(400).json({ error: 'Masukkan kode booking (BSK-...) dan email tamu.' });
  try {
    const snap = await adminDb.collection('bookings').where('bookingCode', '==', code).get();
    const doc = snap.docs.find((d) => String(d.data().guestEmail || '').trim().toLowerCase() === email);
    if (!doc) throw new HttpError(404, 'Reservasi tidak ditemukan. Periksa kembali kode booking dan email Anda.');
    const b = doc.data();
    const paySnap = await adminDb.collection('payments').doc(doc.id).get();
    const pay = paySnap.exists ? paySnap.data() : null;
    const status = effectiveStatus(b);
    return res.json({
      booking: {
        bookingCode: b.bookingCode,
        status,
        propertyName: b.propertyName,
        roomName: b.roomName,
        ratePlanLabel: b.ratePlanLabel,
        checkIn: b.checkIn,
        checkOut: b.checkOut,
        nights: b.nights,
        roomsCount: b.roomsCount,
        guestName: b.guestName,
        paymentMethod: b.paymentMethod,
        paymentStatus: status === 'expired' ? 'expired' : pay?.status || (b.paymentMethod === 'pay_at_hotel' ? 'pay_at_hotel' : 'pending'),
        paymentChannelLabel: pay?.channelLabel || null,
        totalPrice: b.totalPrice
      }
    });
  } catch (err) {
    return sendError(res, err, 'Kode booking belum bisa diperiksa.');
  }
});

// Helper: persist normalized PMS outbox event & optionally push webhook
async function syncBookingToPms(booking, payment, eventType) {
  const payload = buildPmsBookingPayload(booking, payment, eventType);
  const delivery = isDemo ? { delivered: false, status: 'demo' } : await dispatchPmsWebhook(payload);
  if (adminDb && booking?.id) {
    try {
      await adminDb.collection('pms_outbox').doc(booking.id).set(
        {
          bookingId: booking.id,
          bookingCode: booking.bookingCode,
          propertyCode: payload.property.code,
          lastEvent: eventType,
          payload,
          delivery,
          updatedAt: new Date().toISOString()
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('PMS outbox write warning:', err?.message || err);
    }
  }
  return delivery;
}

app.post('/api/bookings', requireDb, requireAuth, async (req, res) => {
  try {
    const input = { ratePlan: 'breakfast', roomsCount: 1, addons: [], ...req.body };
    const channel = resolvePaymentChannel(input.paymentChannel, input.paymentMethod);
    if (!channel || !availableChannels().some((c) => c.id === channel.id)) {
      throw new HttpError(400, 'Cara bayar ini belum tersedia. Pilih cara bayar lain.', 'channel_unavailable');
    }
    await syncCatalogToFirestore();
    const result = await createBooking(adminDb, {
      user: req.user,
      input,
      channel,
      idempotencyKey: req.headers['idempotency-key'],
      holdMs
    });
    if (result.replayed && !['confirmed', 'pending_payment'].includes(effectiveStatus(result.booking))) {
      throw new HttpError(409, 'Pesanan sebelumnya sudah ditutup. Silakan pesan ulang.', 'booking_closed');
    }

    const createInvoice = () => createGatewayPayment({ booking: result.booking, channel, baseUrl: publicBaseUrl });
    const payment = await openPayment(adminDb, result.booking, createInvoice);
    if (!result.replayed) await syncBookingToPms(result.booking, payment, 'reservation.created');
    return res.status(result.replayed ? 200 : 201).json({ ...result, payment });
  } catch (err) {
    return sendError(res, err, 'Reservasi belum berhasil diproses. Kamar Anda belum dipesan.');
  }
});

app.post('/api/bookings/:id/cancel', requireDb, requireAuth, async (req, res) => {
  try {
    const result = await cancelBooking(adminDb, { bookingId: req.params.id, uid: req.user.uid });
    await syncBookingToPms(result.booking, result.payment, 'reservation.cancelled');
    return res.json(result);
  } catch (err) {
    return sendError(res, err, 'Gagal membatalkan reservasi.');
  }
});

app.get('/api/payments/:bookingId', requireDb, requireAuth, async (req, res) => {
  try {
    const bookingId = req.params.bookingId;
    const found = await adminDb.collection('bookings').doc(bookingId).get();
    if (!found.exists || found.data().ownerId !== req.user.uid) throw new HttpError(404, 'Data pembayaran tidak ditemukan.');
    const booking = await expireIfDue(adminDb, bookingId);
    const paySnap = await adminDb.collection('payments').doc(bookingId).get();
    return res.json({ booking, payment: paySnap.exists ? paySnap.data() : null });
  } catch (err) {
    return sendError(res, err, 'Gagal memuat status pembayaran.');
  }
});

// Hanya ada di mode demo. Di situs asli alamat ini tidak terdaftar sama sekali.
if (isDemo) {
  app.post('/api/payments/:bookingId/simulate-paid', requireAuth, async (req, res) => {
    try {
      const found = await adminDb.collection('bookings').doc(req.params.bookingId).get();
      if (!found.exists || found.data().ownerId !== req.user.uid) throw new HttpError(404, 'Tagihan tidak ditemukan.');
      if (effectiveStatus(found.data()) !== 'pending_payment') throw new HttpError(409, 'Reservasi ini tidak sedang menunggu pembayaran.');
      return res.json(await settlePayment(adminDb, { bookingId: req.params.bookingId }));
    } catch (err) {
      return sendError(res, err, 'Simulasi gagal.');
    }
  });
}

async function handleProviderEvent(res, event) {
  try {
    if (!event.bookingCode) throw new HttpError(400, 'Kode pesanan kosong.');
    const result = await applyProviderEvent(adminDb, event);
    if (result.changed && result.booking) {
      const name = result.payment.status === 'paid' ? 'payment.settled' : `payment.${result.payment.status}`;
      await syncBookingToPms(result.booking, result.payment, name);
    }
    return res.json({ received: true });
  } catch (err) {
    return sendError(res, err, 'Webhook belum bisa diproses.');
  }
}

app.post('/api/webhooks/xendit', requireDb, async (req, res) => {
  if (!verifyXenditWebhook(req.headers['x-callback-token']).ok) return res.status(401).json({ error: 'Token webhook tidak valid' });
  const body = req.body || {};
  const outcome = { PAID: 'paid', SETTLED: 'paid', EXPIRED: 'expired' }[String(body.status || '').toUpperCase()] || 'other';
  return handleProviderEvent(res, {
    provider: 'xendit',
    bookingCode: String(body.external_id || '').trim().toUpperCase(),
    amount: outcome === 'paid' ? body.paid_amount ?? body.amount : body.amount,
    currency: body.currency || 'IDR',
    outcome,
    reference: String(body.id || ''),
    eventId: String(body.id || ''),
    paidAt: body.paid_at || null
  });
});

app.post('/api/webhooks/duitku', requireDb, async (req, res) => {
  const { merchantCode, amount, merchantOrderId, signature, resultCode, reference } = req.body || {};
  if (!verifyDuitkuWebhook({ merchantCode, amount, merchantOrderId, signature }).ok) {
    return res.status(401).json({ error: 'Tanda tangan webhook tidak valid' });
  }
  return handleProviderEvent(res, {
    provider: 'duitku',
    bookingCode: String(merchantOrderId || '').trim().toUpperCase(),
    amount,
    outcome: String(resultCode) === '00' ? 'paid' : 'failed',
    reference: String(reference || ''),
    eventId: String(reference || '')
  });
});

// =========================================================================
// BPC PADEL PADANG (LT. 4 INDOOR FULL AC) REAL-TIME COURT SLOT BOOKING
// =========================================================================
app.get('/api/padel/slots', requireDb, async (req, res) => {
  const date = String(req.query.date || wibDate()).trim();
  if (!parseIsoDateUTC(date)) return res.status(400).json({ error: 'Format tanggal wajib YYYY-MM-DD.' });
  try {
    const snap = await adminDb.collection('padel_bookings').where('date', '==', date).where('status', '==', 'confirmed').get();
    const taken = new Set(snap.docs.map((d) => `${d.data().courtId}:${d.data().hour}`));
    const courts = PADEL_COURTS.map((court) => ({
      ...court,
      slots: PADEL_HOURS.map((hour) => {
        const { tier, price } = getPadelHourPrice(hour);
        const past = isPastSlot(date, hour);
        return {
          hour,
          timeLabel: `${String(hour).padStart(2, '0')}:00–${String(hour + 1).padStart(2, '0')}:00`,
          tier,
          price,
          memberPrice: Math.round((price * (100 - PADEL_MEMBER_DISCOUNT_PCT)) / 100),
          past,
          available: !past && !taken.has(`${court.id}:${hour}`)
        };
      })
    }));
    return res.json({ date, courts, addons: PADEL_ADDONS });
  } catch (err) {
    console.error('Padel slots failed:', err);
    return res.status(503).json({ error: 'Jadwal lapangan belum bisa dicek. Coba lagi beberapa saat.' });
  }
});

app.post('/api/padel/bookings', requireDb, requireAuth, async (req, res) => {
  try {
    return res.status(201).json(await bookPadel(adminDb, { user: req.user, input: req.body || {} }));
  } catch (err) {
    return sendError(res, err, 'Gagal memesan slot BPC Padel.');
  }
});

app.post('/api/padel/bookings/:id/cancel', requireDb, requireAuth, async (req, res) => {
  try {
    return res.json(await cancelPadel(adminDb, { id: req.params.id, uid: req.user.uid }));
  } catch (err) {
    return sendError(res, err, 'Gagal membatalkan booking BPC Padel.');
  }
});

// =========================================================================
// COURTSIDE-STYLE OPEN PLAY / CARI TEMAN MAIN PADEL (FIRESTORE)
// =========================================================================
const shortName = (name) => {
  const parts = String(name || 'Pemain').trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
};

// Yang tampil ke umum: nama pendek saja. ID akun, nama lengkap, dan catatan waktu tidak pernah dikirim.
function publicMatch(match, uid) {
  const players = Array.isArray(match.players) ? match.players : [];
  return {
    id: match.id,
    title: match.title,
    level: match.level,
    courtId: match.courtId,
    courtName: match.courtName,
    date: match.date,
    timeLabel: match.timeLabel,
    durationHours: match.durationHours,
    pricePerPlayer: match.pricePerPlayer,
    maxPlayers: match.maxPlayers || 4,
    hostName: shortName(match.hostName),
    players: players.map((p) => ({ name: shortName(p.name), role: p.role })),
    notes: match.notes || '',
    status: match.status,
    joined: Boolean(uid) && players.some((p) => p.uid === uid),
    isHost: Boolean(uid) && match.ownerId === uid
  };
}

app.get('/api/padel/open-matches', requireDb, optionalAuth, async (req, res) => {
  try {
    const snap = await adminDb.collection('padel_open_matches').where('date', '>=', wibDate()).orderBy('date', 'asc').limit(200).get();
    const matches = docsOf(snap)
      .filter((m) => !LEGACY_SAMPLE_MATCH_IDS.has(m.id))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.timeLabel).localeCompare(String(b.timeLabel)))
      .map((m) => publicMatch(m, req.user?.uid));
    return res.json({ matches });
  } catch (err) {
    return sendError(res, err, 'Gagal memuat ajakan main.');
  }
});

app.post('/api/padel/open-matches', requireAuth, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const {
    title = '',
    level = 'Pemula / All Level',
    courtId = 'court-1',
    date = '',
    startHour = 19,
    durationHours = 2,
    hostName = '',
    notes = ''
  } = req.body || {};
  const cleanTitle = String(title || '').trim().slice(0, 100);
  const cleanHost = String(hostName || req.user.name || 'Host Basko').trim().slice(0, 80);
  const court = PADEL_COURTS.find((c) => c.id === courtId) || PADEL_COURTS[0];
  const h = Math.trunc(Number(startHour));
  const dur = Math.max(1, Math.min(2, Math.trunc(Number(durationHours) || 2)));
  if (cleanTitle.length < 3) return res.status(400).json({ error: 'Judul sesi Open Play minimal 3 karakter.' });
  if (!parseIsoDateUTC(date)) return res.status(400).json({ error: 'Tanggal main tidak valid (YYYY-MM-DD).' });
  if (!PADEL_HOURS.includes(h)) return res.status(400).json({ error: 'Jam mulai harus 06:00–22:00 WIB.' });
  if (isPastSlot(date, h)) return res.status(400).json({ error: 'Jam main sudah lewat. Pilih jadwal lain.' });

  if (date > addDays(wibDate(), 60)) return res.status(400).json({ error: 'Ajakan main dibuka paling jauh 60 hari ke depan.' });

  const hoursArr = dur === 2 && PADEL_HOURS.includes(h + 1) ? [h, h + 1] : [h];
  const quote = computePadelQuote({ hours: hoursArr, isMember: false });

  try {
    const nowIso = new Date().toISOString();
    const docRef = adminDb.collection('padel_open_matches').doc();
    const matchDoc = {
      title: cleanTitle,
      level: String(level || 'Pemula / All Level').trim().slice(0, 40),
      courtId: court.id,
      courtName: court.name,
      date,
      timeLabel: quote.timeLabel,
      durationHours: quote.durationHours,
      pricePerPlayer: quote.perPlayer4,
      maxPlayers: 4,
      ownerId: req.user.uid,
      hostName: cleanHost,
      players: [{ uid: req.user.uid, name: cleanHost, role: 'Host' }],
      notes: String(notes || '').trim().slice(0, 240),
      status: 'open',
      createdAt: nowIso,
      updatedAt: nowIso
    };
    await adminDb.runTransaction(async (tx) => {
      const mine = await tx.get(adminDb.collection('padel_open_matches').where('ownerId', '==', req.user.uid));
      if (mine.docs.filter((d) => d.data().date >= wibDate()).length >= 3) {
        throw new HttpError(429, 'Anda sudah punya 3 ajakan main yang akan datang.');
      }
      tx.create(docRef, matchDoc);
    });
    return res.status(201).json({ match: publicMatch({ id: docRef.id, ...matchDoc }, req.user.uid) });
  } catch (err) {
    return sendError(res, err, 'Gagal membuat room Open Play.');
  }
});

app.post('/api/padel/open-matches/:id/join', requireAuth, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const matchId = String(req.params.id || '').trim();
  const cleanName = String(req.body?.playerName || req.user.name || 'Pemain Basko').trim().slice(0, 80);
  if (!matchId) return res.status(400).json({ error: 'ID match tidak valid.' });

  try {
    const matchRef = adminDb.collection('padel_open_matches').doc(matchId);
    const result = await adminDb.runTransaction(async (tx) => {
      const mSnap = await tx.get(matchRef);
      if (!mSnap.exists || mSnap.data().date < wibDate() || LEGACY_SAMPLE_MATCH_IDS.has(matchId)) {
        throw new HttpError(404, 'Room Open Play tidak ditemukan.');
      }
      const match = mSnap.data();
      const players = Array.isArray(match.players) ? [...match.players] : [];
      const maxP = Number(match.maxPlayers) || 4;
      if (players.some((p) => p.uid === req.user.uid)) {
        throw new HttpError(409, 'Anda sudah terdaftar pada room Open Play ini.');
      }
      if (players.length >= maxP || match.status === 'full') {
        throw new HttpError(409, 'Slot pemain pada room ini sudah penuh (4/4).');
      }

      const nowIso = new Date().toISOString();
      players.push({ uid: req.user.uid, name: cleanName, role: 'Player', joinedAt: nowIso });
      const nextStatus = players.length >= maxP ? 'full' : 'open';
      tx.set(matchRef, { players, status: nextStatus, updatedAt: nowIso }, { merge: true });

      return { match: publicMatch({ id: matchId, ...match, players, status: nextStatus }, req.user.uid) };
    });
    return res.json(result);
  } catch (err) {
    return sendError(res, err, 'Gagal bergabung ke Open Play.');
  }
});

// =========================================================================
// BASKO FREE SHUTTLE SEAT RESERVATION (HOTEL / BGM <-> BASKO CITY MALL)
// =========================================================================
app.get('/api/shuttle/availability', async (req, res) => {
  const date = String(req.query.date || wibDate()).trim();
  if (!parseIsoDateUTC(date)) return res.status(400).json({ error: 'Format tanggal tidak valid (YYYY-MM-DD).' });
  const seatsBySlot = {};
  if (adminDb) {
    try {
      const snap = await adminDb
        .collection('shuttle_reservations')
        .where('date', '==', date)
        .get();
      snap.docs.forEach((d) => {
        const row = d.data();
        if (row.status !== 'cancelled') {
          const k = `${row.routeId}_${row.departureTime}`;
          seatsBySlot[k] = (seatsBySlot[k] || 0) + (Number(row.seats) || 1);
        }
      });
    } catch (err) {
      console.error('Shuttle availability failed:', err);
      return res.status(503).json({ error: 'Sisa kursi belum bisa dicek. Coba lagi beberapa saat.' });
    }
  }
  return res.json({ date, capacity: FREE_SHUTTLE_CAPACITY, seatsBySlot, routes: FREE_SHUTTLE_INFO.routes });
});

app.post('/api/shuttle/book', requireAuth, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const {
    date = '',
    routeId = '',
    departureTime = '',
    seats = 1,
    passengerName = '',
    passengerPhone = ''
  } = req.body || {};

  const route = FREE_SHUTTLE_INFO.routes.find((r) => r.id === routeId);
  const seatsNum = Math.trunc(Number(seats));
  const cleanName = String(passengerName || req.user.name || 'Tamu Basko').trim().slice(0, 100);
  const cleanPhone = String(passengerPhone || '').trim().slice(0, 32);

  if (!parseIsoDateUTC(date)) return res.status(400).json({ error: 'Tanggal keberangkatan tidak valid.' });
  if (date > addDays(wibDate(), 7)) return res.status(400).json({ error: 'Kursi shuttle bisa dipesan paling jauh 7 hari ke depan.' });
  if (!route) return res.status(400).json({ error: 'Rute shuttle tidak valid.' });
  if (Date.parse(`${date}T${departureTime}:00+07:00`) <= Date.now()) {
    return res.status(400).json({ error: 'Jam keberangkatan sudah lewat. Pilih jadwal berikutnya.' });
  }
  if (!route.departures.includes(String(departureTime))) {
    return res.status(400).json({ error: 'Jam keberangkatan tidak sesuai jadwal resmi Basko Free Shuttle.' });
  }
  if (!Number.isInteger(seatsNum) || seatsNum < 1 || seatsNum > 4) {
    return res.status(400).json({ error: 'Jumlah kursi harus 1 hingga 4 per reservasi.' });
  }
  if (cleanName.length < 2) return res.status(400).json({ error: 'Nama penumpang wajib diisi.' });

  try {
    const slotKey = `${date}_${route.id}_${String(departureTime).replace(':', '')}`;
    const counterRef = adminDb.collection('shuttle_slots').doc(slotKey);
    const resRef = adminDb.collection('shuttle_reservations').doc();

    const result = await adminDb.runTransaction(async (tx) => {
      const slotSnap = await tx.get(counterRef);
      const mine = await tx.get(adminDb.collection('shuttle_reservations').where('ownerId', '==', req.user.uid));
      if (mine.docs.some((d) => d.data().slotKey === slotKey && d.data().status !== 'cancelled')) {
        throw new HttpError(409, 'Anda sudah punya kursi di jadwal ini. Batalkan dulu bila ingin mengubah jumlahnya.');
      }
      const bookedSeats = slotSnap.exists ? Number(slotSnap.data()?.bookedSeats) || 0 : 0;
      if (bookedSeats + seatsNum > FREE_SHUTTLE_CAPACITY) {
        const remaining = Math.max(0, FREE_SHUTTLE_CAPACITY - bookedSeats);
        throw new HttpError(409, `Kursi shuttle pukul ${departureTime} WIB tersisa ${remaining} kursi. Pilih jam lain.`);
      }

      const nowIso = new Date().toISOString();
      const passCode = generateShuttleCode();
      const docData = {
        passCode,
        slotKey,
        ownerId: req.user.uid,
        ownerEmail: req.user.email || '',
        date,
        routeId: route.id,
        routeLabel: route.directionLabel,
        pickupPoint: route.pickupPoint,
        dropoffPoint: route.dropoffPoint,
        departureTime: String(departureTime),
        seats: seatsNum,
        fare: 0,
        passengerName: cleanName,
        passengerPhone: cleanPhone,
        status: 'confirmed',
        createdAt: nowIso
      };

      tx.set(counterRef, {
        date,
        routeId: route.id,
        departureTime: String(departureTime),
        bookedSeats: bookedSeats + seatsNum,
        updatedAt: nowIso
      }, { merge: true });
      tx.set(resRef, docData);

      return { reservation: { id: resRef.id, ...docData } };
    });

    return res.status(201).json(result);
  } catch (err) {
    return sendError(res, err, 'Gagal memesan kursi Free Shuttle.');
  }
});

app.post('/api/shuttle/:id/cancel', requireAuth, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const id = String(req.params.id || '').trim();
  try {
    const resRef = adminDb.collection('shuttle_reservations').doc(id);
    const out = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(resRef);
      if (!snap.exists) {
        throw new HttpError(404, 'Boarding pass shuttle tidak ditemukan.');
      }
      const data = snap.data();
      if (data.ownerId !== req.user.uid) {
        throw new HttpError(403, 'Akses ditolak.');
      }
      if (data.status === 'cancelled') {
        throw new HttpError(409, 'Reservasi shuttle ini sudah dibatalkan.');
      }
      if (data.status !== 'confirmed' || Date.parse(`${data.date}T${data.departureTime}:00+07:00`) <= Date.now()) {
        throw new HttpError(409, 'Shuttle ini sudah berangkat, jadi tidak bisa dibatalkan.');
      }
      const nowIso = new Date().toISOString();
      if (data.slotKey) {
        const cRef = adminDb.collection('shuttle_slots').doc(data.slotKey);
        const cSnap = await tx.get(cRef);
        if (cSnap.exists) {
          const prev = Number(cSnap.data()?.bookedSeats) || 0;
          tx.set(cRef, { bookedSeats: Math.max(0, prev - (Number(data.seats) || 1)), updatedAt: nowIso }, { merge: true });
        }
      }
      tx.set(resRef, { status: 'cancelled', updatedAt: nowIso }, { merge: true });
      return { reservation: { id, ...data, status: 'cancelled' } };
    });
    return res.json(out);
  } catch (err) {
    return sendError(res, err, 'Gagal membatalkan kursi shuttle.');
  }
});

// Courtside-Style Padel Slot Waitlist ("Kabari Jika Slot Kosong")
app.post('/api/padel/waitlist', requireAuth, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const { date = '', courtId = 'court-1', hour, playerName = '', playerPhone = '' } = req.body || {};
  const court = PADEL_COURTS.find((c) => c.id === courtId);
  const hourNum = Math.trunc(Number(hour));
  const cleanName = String(playerName || req.user.name || 'Pemain Basko').trim().slice(0, 100);
  const cleanPhone = String(playerPhone || '').trim().slice(0, 32);

  if (!parseIsoDateUTC(date)) return res.status(400).json({ error: 'Tanggal main tidak valid.' });
  if (!court) return res.status(400).json({ error: 'Lapangan BPC Padel tidak valid.' });
  if (!PADEL_HOURS.includes(hourNum)) return res.status(400).json({ error: 'Jam main harus 06:00–22:00 WIB.' });
  if (isPastSlot(date, hourNum)) return res.status(400).json({ error: 'Jam main sudah lewat.' });
  if (cleanPhone.length < 6) return res.status(400).json({ error: 'Masukkan nomor WhatsApp aktif untuk notifikasi slot.' });

  try {
    const docId = `${date}_${court.id}_${String(hourNum).padStart(2, '0')}_${req.user.uid}`;
    const ref = adminDb.collection('padel_waitlist').doc(docId);
    const nowIso = new Date().toISOString();
    const payload = {
      ownerId: req.user.uid,
      ownerEmail: req.user.email || '',
      date,
      courtId: court.id,
      courtName: court.name,
      hour: hourNum,
      timeLabel: `${String(hourNum).padStart(2, '0')}:00–${String(hourNum + 1).padStart(2, '0')}:00`,
      playerName: cleanName,
      playerPhone: cleanPhone,
      status: 'waiting',
      createdAt: nowIso
    };
    await ref.set(payload, { merge: true });
    return res.status(201).json({ waitlist: { id: docId, ...payload } });
  } catch (err) {
    return sendError(res, err, 'Gagal mendaftar waitlist slot.');
  }
});

// Admin Concierge: Mark Free Shuttle Passenger as Boarded
app.post('/api/admin/shuttle/:id/boarded', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const id = String(req.params.id || '').trim();
  if (!id) return res.status(400).json({ error: 'ID reservasi shuttle tidak valid.' });
  try {
    const ref = adminDb.collection('shuttle_reservations').doc(id);
    const reservation = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new HttpError(404, 'Reservasi shuttle tidak ditemukan.');
      const data = snap.data();
      if (data.status === 'cancelled') throw new HttpError(409, 'Reservasi shuttle ini sudah dibatalkan.');
      const status = data.status === 'boarded' ? 'confirmed' : 'boarded';
      const nowIso = new Date().toISOString();
      tx.update(ref, { status, boardedAt: status === 'boarded' ? nowIso : null, updatedAt: nowIso });
      return { id, ...data, status };
    });
    return res.json({ reservation });
  } catch (err) {
    return sendError(res, err, 'Gagal memperbarui status boarding shuttle.');
  }
});

app.post('/api/admin/padel/:id/cancel', requireDb, requireAdmin, async (req, res) => {
  try {
    return res.json(await cancelPadel(adminDb, { id: req.params.id, adminLabel: adminLabelOf(req) }));
  } catch (err) {
    return sendError(res, err, 'Gagal membatalkan booking BPC Padel.');
  }
});

app.post('/api/admin/padel/:id/mark-paid', requireDb, requireAdmin, async (req, res) => {
  try {
    return res.json(await settlePadel(adminDb, { id: req.params.id, adminLabel: adminLabelOf(req) }));
  } catch (err) {
    return sendError(res, err, 'Gagal menandai lunas.');
  }
});

app.post('/api/admin/padel/:id/mark-refunded', requireDb, requireAdmin, async (req, res) => {
  try {
    return res.json(await markPadelRefunded(adminDb, { id: req.params.id, adminLabel: adminLabelOf(req) }));
  } catch (err) {
    return sendError(res, err, 'Gagal mencatat pengembalian dana.');
  }
});

app.delete('/api/admin/padel/open-matches/:id', requireDb, requireAdmin, async (req, res) => {
  try {
    await adminDb.collection('padel_open_matches').doc(req.params.id).delete();
    return res.json({ deleted: true });
  } catch (err) {
    return sendError(res, err, 'Gagal menghapus ajakan main.');
  }
});

app.post('/api/admin/padel-waitlist/:id/contacted', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const id = String(req.params.id || '').trim();
  if (!id) return res.status(400).json({ error: 'ID waitlist tidak valid.' });
  try {
    const ref = adminDb.collection('padel_waitlist').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Data waitlist tidak ditemukan.' });
    const data = snap.data();
    const nextStatus = data.status === 'contacted' ? 'waiting' : 'contacted';
    const updates = {
      status: nextStatus,
      contactedBy: nextStatus === 'contacted' ? req.user?.email || 'admin' : null,
      updatedAt: new Date().toISOString()
    };
    await ref.set(updates, { merge: true });
    return res.json({ waitlist: { id, ...data, ...updates } });
  } catch (err) {
    return sendError(res, err, 'Gagal memperbarui status waitlist.');
  }
});

// Admin Member Card Management: Issue New VIP Card or Update Tier & Points
const ALLOWED_MEMBER_TIERS = new Set(['Classic', 'Silver', 'Gold', 'Platinum']);

const parsePoints = (value, min) => {
  const points = Math.trunc(Number(value));
  if (!Number.isFinite(points) || points < min || points > 5000000) throw new HttpError(400, 'Jumlah poin tidak valid.');
  return points;
};

app.post('/api/admin/members', requireDb, requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const name = String(body.name || '').trim().slice(0, 120);
    const tier = body.tier ?? 'Classic';
    if (name.length < 2) throw new HttpError(400, 'Nama pemegang kartu minimal 2 karakter.');
    if (!ALLOWED_MEMBER_TIERS.has(tier)) throw new HttpError(400, 'Level kartu harus Classic, Silver, Gold, atau Platinum.');
    const member = await issueCard(adminDb, {
      input: { name, email: body.email, whatsapp: String(body.whatsapp || '').trim().slice(0, 32), rsvpResort: body.rsvpResort },
      tier,
      points: parsePoints(body.points ?? 250, 0),
      adminLabel: adminLabelOf(req)
    });
    return res.status(201).json({ member });
  } catch (err) {
    return sendError(res, err, 'Gagal menerbitkan kartu member.');
  }
});

app.patch('/api/admin/members/:uid', requireDb, requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const changes = {};
    if (body.tier !== undefined) {
      if (!ALLOWED_MEMBER_TIERS.has(body.tier)) throw new HttpError(400, 'Level kartu harus Classic, Silver, Gold, atau Platinum.');
      changes.tier = body.tier;
    }
    if (body.points !== undefined) changes.points = parsePoints(body.points, 0);
    else if (body.pointsDelta !== undefined) changes.pointsDelta = parsePoints(body.pointsDelta, -5000000);
    if (typeof body.rsvpResort === 'boolean') changes.rsvpResort = body.rsvpResort;
    if (typeof body.active === 'boolean') changes.active = body.active;
    if (body.name) changes.name = String(body.name).trim().slice(0, 120);
    if (body.whatsapp !== undefined) changes.whatsapp = String(body.whatsapp).trim().slice(0, 32);
    return res.json({ member: await adjustCard(adminDb, { uid: req.params.uid, changes, adminLabel: adminLabelOf(req) }) });
  } catch (err) {
    return sendError(res, err, 'Gagal memperbarui kartu member.');
  }
});

// =========================================================================
// MALL PROMOS & TENANT LOGOS (PUBLIC READ + ADMIN CMS CRUD IN FIRESTORE)
// =========================================================================
// Contoh isi hanya ditanam di mode demo. Situs asli kosong sampai admin mengisi promo atau event yang benar.
const seededSamples = new Set();
async function seedDemoSamples(name, items) {
  if (!isDemo || seededSamples.has(name)) return;
  seededSamples.add(name);
  const nowIso = new Date().toISOString();
  await Promise.all(items.map((item) => adminDb.collection(name).doc(item.id).set({ ...item, createdAt: nowIso, updatedAt: nowIso })));
}
const ensureMallPromosSeeded = () => seedDemoSamples('mall_promos', SEED_MALL_PROMOS);
const ensureMallEventsSeeded = () => seedDemoSamples('mall_events', SEED_MALL_EVENTS);

function validatePromoLogoUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('/images/')) return s.slice(0, 300);
  if (s.startsWith('https://')) return s.slice(0, 500);
  if (/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(s) && s.length <= 360000) {
    return s;
  }
  return null;
}

function sanitizeMallPromoPayload(body = {}, isPartial = false) {
  const allowedMalls = new Set(['basko-city-mall', 'basko-grand-mall']);
  const out = {};

  if (!isPartial || body.mallId !== undefined) {
    const mallId = String(body.mallId || '').trim();
    if (!allowedMalls.has(mallId)) {
      return { error: 'Pilih mall yang valid (Basko City Mall atau Basko Grand Mall).' };
    }
    out.mallId = mallId;
  }

  if (!isPartial || body.tenant !== undefined) {
    const tenant = String(body.tenant || '').trim().slice(0, 120);
    if (tenant.length < 2) return { error: 'Nama tenant wajib diisi minimal 2 karakter.' };
    out.tenant = tenant;
  }

  if (body.tenantId !== undefined) {
    out.tenantId = String(body.tenantId || '').trim().slice(0, 100);
  }
  if (body.floor !== undefined) {
    out.floor = String(body.floor || '').trim().slice(0, 24);
  }
  if (body.unit !== undefined) {
    out.unit = String(body.unit || '').trim().slice(0, 48);
  }

  if (!isPartial || body.logoUrl !== undefined) {
    const validLogo = validatePromoLogoUrl(body.logoUrl);
    if (validLogo === null) {
      return { error: 'Logo harus berupa path /images/..., tautan HTTPS valid, atau unggahan gambar PNG/JPG/WEBP/SVG (maks. 250KB).' };
    }
    out.logoUrl = validLogo;
  }

  if (body.websiteUrl !== undefined) {
    const rawWeb = String(body.websiteUrl || '').trim();
    if (!rawWeb) {
      out.websiteUrl = '';
    } else if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(rawWeb) && rawWeb.length <= 400) {
      out.websiteUrl = rawWeb;
    } else {
      return { error: 'URL website tenant harus diawali https:// yang valid.' };
    }
  }

  if (!isPartial || body.tag !== undefined) {
    out.tag = String(body.tag || 'PROMO TENANT').trim().toUpperCase().slice(0, 32) || 'PROMO TENANT';
  }

  if (!isPartial || body.title !== undefined) {
    const title = String(body.title || '').trim().slice(0, 160);
    if (title.length < 3) return { error: 'Judul promo wajib diisi minimal 3 karakter.' };
    out.title = title;
  }

  if (!isPartial || body.desc !== undefined) {
    const desc = String(body.desc || '').trim().slice(0, 420);
    if (desc.length < 5) return { error: 'Deskripsi promo wajib diisi minimal 5 karakter.' };
    out.desc = desc;
  }

  if (!isPartial || body.period !== undefined) {
    out.period = String(body.period || 'Berlaku Bulan Ini').trim().slice(0, 80) || 'Berlaku Bulan Ini';
  }

  if (!isPartial || body.active !== undefined) {
    out.active = body.active === undefined ? true : Boolean(body.active);
  }

  if (body.sortOrder !== undefined) {
    const so = Math.trunc(Number(body.sortOrder));
    if (Number.isFinite(so) && so >= 0 && so <= 999) out.sortOrder = so;
  }

  return { data: out };
}

app.get('/api/mall-promos', async (req, res) => {
  const mallFilter = String(req.query.mallId || '').trim();
  if (!adminDb) return res.json({ promos: [], logoPresets: TENANT_LOGO_PRESETS });
  try {
    await ensureMallPromosSeeded();
    const promos = docsOf(await adminDb.collection('mall_promos').get())
      .filter((p) => isPublicPromo(p) && (!mallFilter || p.mallId === mallFilter))
      .sort(byCmsOrder)
      .map(({ createdBy, updatedBy, ...promo }) => promo);
    return res.json({ promos, logoPresets: TENANT_LOGO_PRESETS });
  } catch (err) {
    return sendError(res, err, 'Promo belum bisa dimuat.');
  }
});

// =========================================================================
// MALL SHOPPING RECEIPT -> BASKO PRIVILEGE POINTS ENGINE (O2O SYNERGY)
// =========================================================================
app.get('/api/receipts/mine', requireDb, requireAuth, async (req, res) => {
  try {
    const snap = await adminDb.collection('mall_receipts').where('ownerId', '==', req.user.uid).get();
    const receipts = docsOf(snap).sort(newestFirst()).map(({ possibleDuplicate, reviewedBy, revokedBy, ...r }) => r);
    return res.json({ receipts });
  } catch (err) {
    return sendError(res, err, 'Gagal memuat riwayat klaim struk.');
  }
});

app.post('/api/receipts/claim', requireDb, requireAuth, async (req, res) => {
  try {
    const { receipt, ...rest } = await submitReceipt(adminDb, { user: req.user, input: req.body || {} });
    const { possibleDuplicate, ...visible } = receipt;
    return res.status(201).json({ receipt: visible, ...rest });
  } catch (err) {
    return sendError(res, err, 'Gagal mengirim struk belanja.');
  }
});

app.post('/api/admin/receipts/:id/review', requireDb, requireAdmin, async (req, res) => {
  try {
    return res.json(
      await reviewReceipt(adminDb, {
        id: req.params.id,
        decision: req.body?.decision,
        note: String(req.body?.note || '').trim().slice(0, 200),
        adminLabel: adminLabelOf(req)
      })
    );
  } catch (err) {
    return sendError(res, err, 'Gagal memeriksa struk.');
  }
});

// =========================================================================
// MALL ATRIUM EVENTS CALENDAR (PUBLIC READ + ADMIN CMS CRUD IN FIRESTORE)
// =========================================================================
function sanitizeMallEventPayload(body = {}, isPartial = false) {
  const out = {};
  if (!isPartial || body.mallId !== undefined) {
    const mallId = String(body.mallId || '').trim();
    if (!EVENT_PLACES.some((place) => place.id === mallId)) return { error: 'Pilih tempat event yang tersedia.' };
    out.mallId = mallId;
  }
  if (!isPartial || body.title !== undefined) {
    const title = String(body.title || '').trim().slice(0, 140);
    if (title.length < 3) return { error: 'Judul event minimal 3 karakter.' };
    out.title = title;
  }
  if (!isPartial || body.category !== undefined) {
    out.category = String(body.category || 'ATRIUM EVENT').trim().toUpperCase().slice(0, 32) || 'ATRIUM EVENT';
  }
  if (!isPartial || body.location !== undefined) {
    const loc = String(body.location || '').trim().slice(0, 140);
    if (loc.length < 3) return { error: 'Lokasi atrium / lantai wajib diisi.' };
    out.location = loc;
  }
  if (!isPartial || body.dateLabel !== undefined) {
    const dl = String(body.dateLabel || '').trim().slice(0, 100);
    if (dl.length < 3) return { error: 'Jadwal / jam event wajib diisi.' };
    out.dateLabel = dl;
  }
  if (body.startIso !== undefined || body.endIso !== undefined) {
    const times = parseEventTimes(body.startIso, body.endIso);
    if (times.error) return times;
    Object.assign(out, times);
  }
  if (body.quota !== undefined) {
    const quota = Number(body.quota || 0);
    if (!Number.isInteger(quota) || quota < 0 || quota > 100000) return { error: 'Kuota event harus angka 0 atau lebih. 0 berarti tanpa batas.' };
    out.quota = quota;
  }
  if (!isPartial || body.desc !== undefined) {
    const desc = String(body.desc || '').trim().slice(0, 400);
    if (desc.length < 5) return { error: 'Deskripsi event minimal 5 karakter.' };
    out.desc = desc;
  }
  if (body.ctaNote !== undefined) out.ctaNote = String(body.ctaNote || '').trim().slice(0, 120);
  if (body.externalUrl !== undefined) {
    const raw = String(body.externalUrl || '').trim();
    if (!raw) out.externalUrl = '';
    else if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(raw) && raw.length <= 400) out.externalUrl = raw;
    else return { error: 'Tautan event harus diawali https:// yang valid.' };
  }
  if (!isPartial || body.active !== undefined) {
    out.active = body.active === undefined ? true : Boolean(body.active);
  }
  return { data: out };
}

app.get('/api/mall-events', async (req, res) => {
  const mallFilter = String(req.query.mallId || '').trim();
  if (!adminDb) return res.json({ events: [] });
  try {
    await ensureMallEventsSeeded();
    const events = docsOf(await adminDb.collection('mall_events').get())
      .filter((e) => isPublicEvent(e) && (!mallFilter || e.mallId === mallFilter))
      .sort(byCmsOrder)
      .map(({ createdBy, updatedBy, ...event }) => event);
    return res.json({ events });
  } catch (err) {
    return sendError(res, err, 'Event belum bisa dimuat.');
  }
});

app.post('/api/events/:id/register', requireDb, requireAuth, async (req, res) => {
  try {
    const result = await registerForEvent(adminDb, { user: req.user, eventId: req.params.id, input: req.body || {}, isVisible: isPublicEvent });
    return res.status(result.alreadyRegistered ? 200 : 201).json(result);
  } catch (err) {
    return sendError(res, err, 'Gagal mendaftar event.');
  }
});

app.post('/api/events/:id/cancel', requireDb, requireAuth, async (req, res) => {
  try {
    return res.json(await cancelEventRegistration(adminDb, { user: req.user, eventId: req.params.id }));
  } catch (err) {
    return sendError(res, err, 'Gagal membatalkan pendaftaran event.');
  }
});

// =========================================================================
// BASKO PADANG OPERATIONS & FRONT-OFFICE ADMIN DASHBOARD API (`/api/admin/*`)
// =========================================================================
app.get('/api/admin/overview', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  try {
    await Promise.all([syncCatalogToFirestore(), ensureMallPromosSeeded(), ensureMallEventsSeeded()]);
    const [bookingsSnap, paymentsSnap, pmsSnap, checkinsSnap, padelSnap, membersSnap, inquiriesSnap, roomsSnap, vouchersSnap, mallPromosSnap, mallEventsSnap, receiptsSnap, shuttleSnap, waitlistSnap, incidentsSnap, eventRegsSnap] = await Promise.all([
      adminDb.collection('bookings').get(),
      adminDb.collection('payments').get(),
      adminDb.collection('pms_outbox').get(),
      adminDb.collection('checkins').get(),
      adminDb.collection('padel_bookings').get(),
      adminDb.collection('members').get(),
      adminDb.collection('inquiries').get(),
      adminDb.collection('rooms').orderBy('sortOrder', 'asc').get(),
      adminDb.collection('vouchers').get(),
      adminDb.collection('mall_promos').get(),
      adminDb.collection('mall_events').get(),
      adminDb.collection('mall_receipts').get(),
      adminDb.collection('shuttle_reservations').get(),
      adminDb.collection('padel_waitlist').get(),
      adminDb.collection('payment_incidents').orderBy('createdAt', 'desc').limit(20).get(),
      adminDb.collection('event_registrations').get()
    ]);

    const payMap = new Map(paymentsSnap.docs.map((d) => [d.id, d.data()]));
    const pmsMap = new Map(pmsSnap.docs.map((d) => [d.id, d.data()]));
    const checkinMap = new Map(checkinsSnap.docs.map((d) => [d.id, d.data()]));

    const bookings = bookingsSnap.docs
      .map((doc) => {
        const b = { id: doc.id, ...doc.data() };
        const p = payMap.get(doc.id) || null;
        const pms = pmsMap.get(doc.id) || null;
        const preCheckIn = checkinMap.get(doc.id) || null;
        return {
          ...b,
          status: effectiveStatus(b),
          payment: p,
          preCheckIn,
          pmsSync: pms ? { lastEvent: pms.lastEvent, status: pms.delivery?.status || 'queued_for_pms', updatedAt: pms.updatedAt } : null
        };
      })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const padelBookings = padelSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((p) => !p.parentSlotId)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const padelWaitlist = waitlistSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const members = membersSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

    const inquiries = inquiriesSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const vouchers = vouchersSnap.docs
      .map((d) => ({ id: d.id, ...d.data(), status: voucherStatus(d.data()) }))
      .sort((a, b) => (b.claimedAt || b.createdAt || '').localeCompare(a.claimedAt || a.createdAt || ''));

    const mallReceipts = receiptsSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const shuttleReservations = shuttleSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const rooms = docsOf(roomsSnap).filter((r) => isBookableProperty(r.propertyId));
    const mallPromos = docsOf(mallPromosSnap)
      .map((p) => ({ ...p, sample: Boolean(p.sample) || isUntouchedSample(p, LEGACY_SAMPLE_PROMO_IDS) }))
      .sort(byCmsOrder);
    const mallEvents = docsOf(mallEventsSnap)
      .map((e) => ({ ...e, sample: Boolean(e.sample) || isUntouchedSample(e, LEGACY_SAMPLE_EVENT_IDS) }))
      .sort(byCmsOrder);

    let confirmedCount = 0;
    let cancelledCount = 0;
    let paidRevenue = 0;
    let pendingRevenue = 0;
    let payAtHotelRevenue = 0;
    let refundsPending = 0;

    for (const b of bookings) {
      if (b.payment?.status === 'refund_pending') refundsPending += 1;
      if (b.status === 'cancelled' || b.status === 'expired') {
        cancelledCount += 1;
        continue;
      }
      if (b.status === 'confirmed') confirmedCount += 1;
      const st = b.payment?.status || (b.paymentMethod === 'pay_at_hotel' ? 'pay_at_hotel' : 'pending');
      if (st === 'paid') paidRevenue += Number(b.totalPrice) || 0;
      else if (st === 'pay_at_hotel') payAtHotelRevenue += Number(b.totalPrice) || 0;
      else pendingRevenue += Number(b.totalPrice) || 0;
    }

    const activePadel = padelBookings.filter((p) => p.status === 'confirmed');
    const padelRevenue = activePadel.reduce((sum, p) => sum + (Number(p.totalPrice) || 0), 0);
    const activeReceipts = mallReceipts.filter((r) => r.status === 'credited');
    const mallReceiptsVolume = activeReceipts.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
    const activeShuttles = shuttleReservations.filter((s) => s.status !== 'cancelled');

    return res.json({
      adminEmail: req.user?.email || 'API-KEY',
      gateway: getGatewayConfig(),
      stats: {
        totalBookings: bookings.length,
        confirmedBookings: confirmedCount,
        cancelledBookings: cancelledCount,
        paidRevenue,
        pendingRevenue,
        payAtHotelRevenue,
        grossHotelVolume: paidRevenue + pendingRevenue + payAtHotelRevenue,
        padelBookingsCount: activePadel.length,
        padelRevenue,
        padelWaitlistCount: padelWaitlist.length,
        membersCount: members.length,
        totalPointsIssued: members.filter((m) => m.active !== false).reduce((sum, m) => sum + (Number(m.points) || 0), 0),
        inquiriesCount: inquiries.length,
        vouchersClaimedCount: vouchersSnap.size,
        preCheckInsCount: checkinsSnap.size,
        mallPromosCount: mallPromos.length,
        mallEventsCount: mallEvents.length,
        mallReceiptsCount: activeReceipts.length,
        mallReceiptsVolume,
        mallReceiptsPending: mallReceipts.filter((r) => r.status === 'pending_review').length,
        refundsPending,
        shuttleBookingsCount: activeShuttles.length
      },
      bookings,
      paymentIncidents: docsOf(incidentsSnap),
      padelBookings,
      padelWaitlist,
      members,
      inquiries,
      rooms,
      promos: PROMO_CODES,
      mallPromos,
      mallEvents,
      eventRegistrations: docsOf(eventRegsSnap).sort(newestFirst()),
      mallReceipts,
      vouchers,
      shuttleReservations,
      logoPresets: TENANT_LOGO_PRESETS
    });
  } catch (err) {
    return sendError(res, err, 'Gagal memuat dashboard operasional.');
  }
});

// Petugas menandai uang sudah diterima di front office
app.post('/api/admin/bookings/:id/mark-paid', requireDb, requireAdmin, async (req, res) => {
  try {
    const ref = adminDb.collection('bookings').doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpError(404, 'Reservasi tidak ditemukan.');
    if (['cancelled', 'expired'].includes(effectiveStatus(snap.data()))) {
      throw new HttpError(409, 'Reservasi ini sudah batal atau lewat batas bayar, jadi tidak bisa ditandai lunas.');
    }
    const result = await settlePayment(adminDb, { bookingId: ref.id, details: { verifiedBy: adminLabelOf(req) } });
    if (result.changed) await syncBookingToPms(result.booking, result.payment, 'payment.settled');
    return res.json(result);
  } catch (err) {
    return sendError(res, err, 'Gagal menandai lunas.');
  }
});

// Hanya mencatat bahwa petugas sudah mengembalikan uang. Tidak memindahkan uang.
app.post('/api/admin/bookings/:id/mark-refunded', requireDb, requireAdmin, async (req, res) => {
  try {
    const bookingRef = adminDb.collection('bookings').doc(req.params.id);
    const payRef = adminDb.collection('payments').doc(req.params.id);
    const payment = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(payRef);
      if (!snap.exists || snap.data().status !== 'refund_pending') throw new HttpError(409, 'Tidak ada pengembalian dana yang menunggu.');
      const nowIso = new Date().toISOString();
      const changes = { status: 'refunded', refundedAt: nowIso, refundedBy: adminLabelOf(req), updatedAt: nowIso };
      tx.update(payRef, changes);
      tx.update(bookingRef, { paymentStatus: 'refunded', updatedAt: nowIso });
      return { ...snap.data(), ...changes };
    });
    return res.json({ payment });
  } catch (err) {
    return sendError(res, err, 'Gagal mencatat pengembalian dana.');
  }
});

app.post('/api/admin/bookings/:id/cancel', requireDb, requireAdmin, async (req, res) => {
  try {
    const result = await cancelBooking(adminDb, { bookingId: req.params.id, adminLabel: adminLabelOf(req) });
    await syncBookingToPms(result.booking, result.payment, 'reservation.cancelled');
    return res.json(result);
  } catch (err) {
    return sendError(res, err, 'Gagal membatalkan reservasi.');
  }
});

app.post('/api/admin/vouchers/redeem', requireDb, requireAdmin, async (req, res) => {
  try {
    return res.json(await redeemVoucher(adminDb, { code: req.body?.code, adminLabel: adminLabelOf(req) }));
  } catch (err) {
    return sendError(res, err, 'Gagal menukar voucher.');
  }
});

// Admin Room Inventory Quota & Base Price Manager
app.patch('/api/admin/rooms/:roomId', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const roomId = String(req.params.roomId || '').trim();
  const { availableUnits, basePrice } = req.body || {};
  const updates = {};
  if (availableUnits !== undefined) {
    const u = Math.trunc(Number(availableUnits));
    if (!Number.isInteger(u) || u < 0 || u > 200) {
      return res.status(400).json({ error: 'Kuota kamar harus antara 0 hingga 200.' });
    }
    updates.availableUnits = u;
  }
  if (basePrice !== undefined) {
    const bp = Math.trunc(Number(basePrice));
    if (!Number.isInteger(bp) || bp < 200000 || bp > 50000000) {
      return res.status(400).json({ error: 'Tarif dasar kamar tidak valid.' });
    }
    updates.basePrice = bp;
    updates.memberPrice = memberNightlyRate(bp, 'Classic');
    updates.breakfastPrice = bp + 135000;
    updates.stayShopPrice = bp + 250000;
  }
  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'Tidak ada perubahan yang dikirim.' });
  }
  try {
    const ref = adminDb.collection('rooms').doc(roomId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Tipe kamar tidak ditemukan.' });
    await ref.set(updates, { merge: true });
    return res.json({ room: { id: snap.id, ...snap.data(), ...updates } });
  } catch (err) {
    return sendError(res, err, 'Gagal memperbarui kuota kamar.');
  }
});

// Admin Inquiry CRM Status Manager
app.patch('/api/admin/inquiries/:id', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const id = String(req.params.id || '').trim();
  const status = String(req.body?.status || '').trim();
  const allowed = new Set(['received', 'contacted', 'proposal_sent', 'closed']);
  if (!allowed.has(status)) return res.status(400).json({ error: 'Status inquiry tidak valid.' });
  try {
    const ref = adminDb.collection('inquiries').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Inquiry tidak ditemukan.' });
    await ref.set({ status, updatedAt: new Date().toISOString() }, { merge: true });
    return res.json({ inquiry: { id: snap.id, ...snap.data(), status } });
  } catch (err) {
    return sendError(res, err, 'Gagal mengubah status inquiry.');
  }
});

// Admin Mall Promo & Tenant Logo CMS (`POST / PATCH / DELETE /api/admin/mall-promos`)
app.post('/api/admin/mall-promos', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const parsed = sanitizeMallPromoPayload(req.body, false);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  try {
    await ensureMallPromosSeeded();
    const nowIso = new Date().toISOString();
    const docRef = adminDb.collection('mall_promos').doc();
    const record = {
      ...parsed.data,
      sortOrder: parsed.data.sortOrder ?? 10,
      createdBy: req.user?.email || 'admin-api',
      createdAt: nowIso,
      updatedAt: nowIso
    };
    await docRef.set(record);
    return res.status(201).json({ promo: { id: docRef.id, ...record } });
  } catch (err) {
    return sendError(res, err, 'Gagal menambah promo mall.');
  }
});

app.patch('/api/admin/mall-promos/:id', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const id = String(req.params.id || '').trim();
  if (!id) return res.status(400).json({ error: 'ID promo tidak valid.' });
  const parsed = sanitizeMallPromoPayload(req.body, true);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  if (Object.keys(parsed.data).length === 0) {
    return res.status(400).json({ error: 'Tidak ada perubahan yang dikirim.' });
  }
  try {
    await ensureMallPromosSeeded();
    const ref = adminDb.collection('mall_promos').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Promo mall tidak ditemukan.' });
    const updates = {
      ...parsed.data,
      sample: keepsSample({ id, ...snap.data() }, LEGACY_SAMPLE_PROMO_IDS, parsed.data),
      updatedBy: req.user?.email || 'admin-api',
      updatedAt: new Date().toISOString()
    };
    await ref.set(updates, { merge: true });
    return res.json({ promo: { id: snap.id, ...snap.data(), ...updates } });
  } catch (err) {
    return sendError(res, err, 'Gagal memperbarui promo mall.');
  }
});

app.delete('/api/admin/mall-promos/:id', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const id = String(req.params.id || '').trim();
  if (!id) return res.status(400).json({ error: 'ID promo tidak valid.' });
  try {
    await ensureMallPromosSeeded();
    const ref = adminDb.collection('mall_promos').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Promo mall tidak ditemukan.' });
    await ref.delete();
    return res.json({ deleted: true, id });
  } catch (err) {
    return sendError(res, err, 'Gagal menghapus promo mall.');
  }
});

// Admin Mall Atrium Events CMS (`POST / PATCH / DELETE /api/admin/mall-events`)
app.post('/api/admin/mall-events', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const parsed = sanitizeMallEventPayload(req.body, false);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  try {
    await ensureMallEventsSeeded();
    const nowIso = new Date().toISOString();
    const docRef = adminDb.collection('mall_events').doc();
    const record = {
      ...parsed.data,
      sortOrder: 10,
      createdBy: req.user?.email || 'admin-api',
      createdAt: nowIso,
      updatedAt: nowIso
    };
    await docRef.set(record);
    return res.status(201).json({ event: { id: docRef.id, ...record } });
  } catch (err) {
    return sendError(res, err, 'Gagal menambah event atrium.');
  }
});

app.patch('/api/admin/mall-events/:id', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const id = String(req.params.id || '').trim();
  const parsed = sanitizeMallEventPayload(req.body, true);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  try {
    await ensureMallEventsSeeded();
    const ref = adminDb.collection('mall_events').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Event tidak ditemukan.' });
    const updates = { ...parsed.data, sample: keepsSample({ id, ...snap.data() }, LEGACY_SAMPLE_EVENT_IDS, parsed.data), updatedBy: req.user?.email || 'admin-api', updatedAt: new Date().toISOString() };
    await ref.set(updates, { merge: true });
    return res.json({ event: { id: snap.id, ...snap.data(), ...updates } });
  } catch (err) {
    return sendError(res, err, 'Gagal memperbarui event.');
  }
});

app.delete('/api/admin/mall-events/:id', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  try {
    await ensureMallEventsSeeded();
    return res.json(await deleteEvent(adminDb, { eventId: req.params.id }));
  } catch (err) {
    return sendError(res, err, 'Gagal menghapus event.');
  }
});

// Admin Mall Receipt Fraud Audit: Revoke Claimed Receipt & Atomically Revert Member Points
app.post('/api/admin/receipts/:id/revoke', requireDb, requireAdmin, async (req, res) => {
  const id = req.params.id;
  const reason = String(req.body?.reason || 'Dibatalkan oleh verifikasi staf mall').trim().slice(0, 200);
  try {
    const receiptRef = adminDb.collection('mall_receipts').doc(id);
    const result = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(receiptRef);
      if (!snap.exists) throw new HttpError(404, 'Data struk belanja tidak ditemukan.');
      const receipt = snap.data();
      if (receipt.status !== 'credited') throw new HttpError(409, 'Struk ini tidak punya poin yang bisa ditarik.');
      const loyalty = await readLoyalty(tx, adminDb, receipt.ownerId, `receipt_${id}`);
      const nowIso = new Date().toISOString();
      let member = null;
      if (loyalty.earned) member = reverseLoyalty(tx, adminDb, loyalty, nowIso);
      else if (loyalty.member) {
        // Struk versi lama belum punya catatan poin.
        member = applyDelta(loyalty.member, { points: -(Number(receipt.pointsEarned) || 0), spend: -(Number(receipt.amount) || 0) }, nowIso);
        tx.set(loyalty.memberRef, member, { merge: true });
      }
      const changes = { status: 'revoked', revokeReason: reason, revokedBy: adminLabelOf(req), revokedAt: nowIso, updatedAt: nowIso };
      tx.update(receiptRef, changes);
      return { receipt: { id, ...receipt, ...changes }, member };
    });
    return res.json(result);
  } catch (err) {
    return sendError(res, err, 'Gagal membatalkan poin struk.');
  }
});

function csvSafeCell(val) {
  let s = String(val ?? '');
  // Prevent CSV formula injection in Excel / Google Sheets
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

// Multi-Dataset Accounting & CRM Export (`GET /api/admin/export/:dataset?format=csv|json`)
app.get('/api/admin/export/:dataset', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const dataset = String(req.params.dataset || '').trim().toLowerCase();
  const format = String(req.query.format || 'csv').trim().toLowerCase();
  const allowed = new Set(['padel', 'members', 'receipts', 'inquiries', 'shuttle', 'waitlist']);
  if (!allowed.has(dataset)) {
    return res.status(400).json({ error: 'Dataset export tidak valid (gunakan: padel, members, receipts, inquiries, shuttle, waitlist).' });
  }

  try {
    let rows = [];
    let headers = [];
    if (dataset === 'padel') {
      const snap = await adminDb.collection('padel_bookings').get();
      rows = snap.docs
        .map((d) => d.data())
        .filter((p) => !p.parentSlotId)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
        .map((p) => ({
          bookingCode: p.bookingCode,
          createdAt: p.createdAt,
          status: p.status,
          courtName: p.courtName,
          date: p.date,
          timeLabel: p.timeLabel,
          durationHours: p.durationHours || 1,
          playerName: p.playerName,
          playerPhone: p.playerPhone,
          playerEmail: p.playerEmail,
          paymentChannelLabel: p.paymentChannelLabel,
          totalPrice: p.totalPrice
        }));
      headers = ['bookingCode', 'createdAt', 'status', 'courtName', 'date', 'timeLabel', 'durationHours', 'playerName', 'playerPhone', 'playerEmail', 'paymentChannelLabel', 'totalPrice'];
    } else if (dataset === 'members') {
      const snap = await adminDb.collection('members').get();
      rows = snap.docs
        .map((d) => d.data())
        .sort((a, b) => (b.points || 0) - (a.points || 0))
        .map((m) => ({
          code: m.code,
          name: m.name,
          email: m.email,
          whatsapp: m.whatsapp,
          tier: m.tier,
          points: m.points,
          totalNights: m.totalNights,
          totalSpend: m.totalSpend,
          bookingsCount: m.bookingsCount,
          rsvpResort: m.rsvpResort ? 'YES' : 'NO',
          joinedAt: m.joinedAt
        }));
      headers = ['code', 'name', 'email', 'whatsapp', 'tier', 'points', 'totalNights', 'totalSpend', 'bookingsCount', 'rsvpResort', 'joinedAt'];
    } else if (dataset === 'receipts') {
      const snap = await adminDb.collection('mall_receipts').get();
      rows = snap.docs
        .map((d) => d.data())
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
        .map((r) => ({
          receiptNumber: r.receiptNumber,
          createdAt: r.createdAt,
          status: r.status,
          mallName: r.mallName,
          tenant: r.tenant,
          amount: r.amount,
          pointsEarned: r.pointsEarned,
          ownerEmail: r.ownerEmail,
          purchaseDate: r.purchaseDate
        }));
      headers = ['receiptNumber', 'createdAt', 'status', 'mallName', 'tenant', 'amount', 'pointsEarned', 'ownerEmail', 'purchaseDate'];
    } else if (dataset === 'inquiries') {
      const snap = await adminDb.collection('inquiries').get();
      rows = snap.docs
        .map((d) => d.data())
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
        .map((i) => ({
          createdAt: i.createdAt,
          status: i.status,
          inquiryType: i.inquiryType,
          propertyName: i.propertyName,
          contactName: i.contactName,
          contactEmail: i.contactEmail,
          contactPhone: i.contactPhone,
          eventDate: i.eventDate,
          estimatedGuests: i.estimatedGuests,
          notes: i.notes
        }));
      headers = ['createdAt', 'status', 'inquiryType', 'propertyName', 'contactName', 'contactEmail', 'contactPhone', 'eventDate', 'estimatedGuests', 'notes'];
    } else if (dataset === 'shuttle') {
      const snap = await adminDb.collection('shuttle_reservations').get();
      rows = snap.docs
        .map((d) => d.data())
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
        .map((s) => ({
          passCode: s.passCode,
          date: s.date,
          departureTime: s.departureTime,
          routeLabel: s.routeLabel,
          seats: s.seats,
          status: s.status,
          passengerName: s.passengerName,
          passengerPhone: s.passengerPhone,
          ownerEmail: s.ownerEmail,
          createdAt: s.createdAt
        }));
      headers = ['passCode', 'date', 'departureTime', 'routeLabel', 'seats', 'status', 'passengerName', 'passengerPhone', 'ownerEmail', 'createdAt'];
    } else if (dataset === 'waitlist') {
      const snap = await adminDb.collection('padel_waitlist').get();
      rows = snap.docs
        .map((d) => d.data())
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
        .map((w) => ({
          date: w.date,
          courtName: w.courtName,
          timeLabel: w.timeLabel,
          playerName: w.playerName,
          playerPhone: w.playerPhone,
          ownerEmail: w.ownerEmail,
          status: w.status,
          createdAt: w.createdAt
        }));
      headers = ['date', 'courtName', 'timeLabel', 'playerName', 'playerPhone', 'ownerEmail', 'status', 'createdAt'];
    }

    if (format === 'json') {
      return res.json({ dataset, count: rows.length, rows });
    }
    const csvLines = [
      headers.join(','),
      ...rows.map((row) => headers.map((h) => csvSafeCell(row[h])).join(','))
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="basko-padang-${dataset}-${wibDate()}.csv"`);
    return res.send(csvLines.join('\n'));
  } catch (err) {
    return sendError(res, err, 'Gagal mengekspor data.');
  }
});

// Hotel PMS / Accounting Export Endpoint (`GET /api/admin/bookings-export?format=json|csv`)
app.get('/api/admin/bookings-export', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });

  try {
    const [bookingsSnap, paymentsSnap] = await Promise.all([
      adminDb.collection('bookings').get(),
      adminDb.collection('payments').get()
    ]);
    const payMap = new Map(paymentsSnap.docs.map((d) => [d.id, d.data()]));
    const rows = bookingsSnap.docs
      .map((doc) => {
        const b = { id: doc.id, ...doc.data() };
        const p = payMap.get(doc.id) || null;
        return {
          bookingCode: b.bookingCode,
          createdAt: b.createdAt,
          status: effectiveStatus(b),
          propertyName: b.propertyName,
          roomName: b.roomName,
          ratePlanLabel: b.ratePlanLabel,
          checkIn: b.checkIn,
          checkOut: b.checkOut,
          nights: b.nights,
          roomsCount: b.roomsCount,
          guestName: b.guestName,
          guestEmail: b.guestEmail,
          guestPhone: b.guestPhone,
          totalPrice: b.totalPrice,
          paymentProvider: p?.provider || 'hotel_frontdesk',
          paymentChannel: p?.channelLabel || b.paymentMethod,
          paymentStatus: p?.status || (b.paymentMethod === 'pay_at_hotel' ? 'pay_at_hotel' : 'pending'),
          paymentReference: p?.reference || ''
        };
      })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    if (String(req.query.format || '').toLowerCase() === 'csv') {
      const headers = Object.keys(rows[0] || { bookingCode: '', status: '' });
      const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => csvSafeCell(r[h])).join(','))].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="basko-padang-bookings.csv"');
      return res.send(csv);
    }
    return res.json({ count: rows.length, bookings: rows });
  } catch (err) {
    return sendError(res, err, 'Gagal mengekspor data booking.');
  }
});

// Digital Pre-Check-In & Express Arrival Preferences (Marriott Bonvoy / ALL Accor pattern)
app.post('/api/bookings/:id/checkin', requireAuth, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const bookingId = String(req.params.id || '').trim();
  if (!bookingId) return res.status(400).json({ error: 'ID reservasi tidak valid.' });

  const ALLOWED_ETA = new Set(['14:00 WIB', '15:00 WIB', '16:00 WIB', '18:00 WIB', '20:00+ WIB']);
  const ALLOWED_BED = new Set(['King Bed', 'Twin Bed', 'Sesuai Ketersediaan']);
  const ALLOWED_FLOOR = new Set(['Lantai Tinggi', 'Dekat Lift', 'Tenang / Jauh dari Lift']);
  const ALLOWED_PILLOW = new Set(['Soft Feather', 'Firm Ergonomic', 'Standar']);

  const etaTime = ALLOWED_ETA.has(req.body?.etaTime) ? req.body.etaTime : '15:00 WIB';
  const bedPreference = ALLOWED_BED.has(req.body?.bedPreference) ? req.body.bedPreference : 'Sesuai Ketersediaan';
  const floorPreference = ALLOWED_FLOOR.has(req.body?.floorPreference) ? req.body.floorPreference : 'Lantai Tinggi';
  const pillowType = ALLOWED_PILLOW.has(req.body?.pillowType) ? req.body.pillowType : 'Standar';
  const airportTransfer = Boolean(req.body?.airportTransfer);
  const notes = String(req.body?.notes || '').trim().slice(0, 300);

  try {
    const bookingSnap = await adminDb.collection('bookings').doc(bookingId).get();
    if (!bookingSnap.exists) return res.status(404).json({ error: 'Reservasi tidak ditemukan.' });
    const booking = bookingSnap.data();
    if (booking.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'Anda tidak memiliki akses ke reservasi ini.' });
    }
    if (effectiveStatus(booking) !== 'confirmed') {
      return res.status(409).json({ error: 'Pre-Check-In dibuka setelah reservasi terkonfirmasi.' });
    }

    const nowIso = new Date().toISOString();
    const preCheckIn = {
      bookingId,
      bookingCode: booking.bookingCode,
      ownerId: req.user.uid,
      etaTime,
      bedPreference,
      floorPreference,
      pillowType,
      airportTransfer,
      notes,
      status: 'ready',
      updatedAt: nowIso
    };
    await adminDb.collection('checkins').doc(bookingId).set(preCheckIn, { merge: true });
    return res.json({ preCheckIn });
  } catch (err) {
    return sendError(res, err, 'Gagal menyimpan Digital Pre-Check-In.');
  }
});

const withVoucherStatus = (v) => ({ ...v, status: voucherStatus(v) });

app.get('/api/vouchers/mine', requireDb, requireAuth, async (req, res) => {
  try {
    const snap = await adminDb.collection('vouchers').where('ownerId', '==', req.user.uid).get();
    return res.json({ vouchers: docsOf(snap).map(withVoucherStatus).sort(newestFirst('claimedAt')) });
  } catch (err) {
    return sendError(res, err, 'Gagal memuat voucher mall.');
  }
});

app.post('/api/vouchers/claim', requireDb, requireAuth, async (req, res) => {
  try {
    const result = await claimVoucher(adminDb, { user: req.user, promoId: req.body?.promoId, isVisible: isPublicPromo });
    return res.status(result.alreadyClaimed ? 200 : 201).json(result);
  } catch (err) {
    return sendError(res, err, 'Gagal mengklaim voucher mall.');
  }
});

// Authenticated user dashboard: bookings (joined with live payments & preCheckIn) + padelBookings + vouchers + inquiries + membership
app.get('/api/my-bookings', requireAuth, async (req, res) => {
  if (!adminDb) {
    return res.status(503).json({ error: 'Database unavailable' });
  }
  try {
    const [bookingsSnap, paymentsSnap, checkinsSnap, padelSnap, vouchersSnap, inquiriesSnap, shuttleSnap, memberSnap, eventRegsSnap] = await Promise.all([
      adminDb.collection('bookings').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('payments').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('checkins').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('padel_bookings').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('vouchers').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('inquiries').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('shuttle_reservations').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('members').doc(req.user.uid).get(),
      adminDb.collection('event_registrations').where('ownerId', '==', req.user.uid).get()
    ]);
    const payMap = new Map(paymentsSnap.docs.map((d) => [d.id, d.data()]));
    const checkinMap = new Map(checkinsSnap.docs.map((d) => [d.id, d.data()]));
    const bookings = bookingsSnap.docs
      .map((doc) => ({
        id: doc.id,
        ...doc.data(),
        status: effectiveStatus(doc.data()),
        canCancel: canGuestCancel(doc.data()),
        payment: payMap.get(doc.id) || null,
        preCheckIn: checkinMap.get(doc.id) || null
      }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const padelBookings = padelSnap.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .filter((p) => !p.parentSlotId)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const vouchers = docsOf(vouchersSnap)
      .map(withVoucherStatus)
      .sort((a, b) => (b.claimedAt || '').localeCompare(a.claimedAt || ''));
    const inquiries = inquiriesSnap.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const shuttleReservations = shuttleSnap.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const member = memberSnap.exists ? memberSnap.data() : null;
    // Jadwal bisa diubah petugas setelah tamu mendaftar; tampilkan yang terbaru.
    const eventRegistrations = await Promise.all(docsOf(eventRegsSnap).sort(newestFirst()).map(async (reg) => {
      const live = reg.status === 'registered' ? (await adminDb.collection('mall_events').doc(reg.eventId).get()).data() : null;
      return live ? { ...reg, title: live.title, location: live.location, startIso: live.startIso || '', endIso: live.endIso || '' } : reg;
    }));
    return res.json({ bookings, padelBookings, vouchers, inquiries, shuttleReservations, member, eventRegistrations });
  } catch (err) {
    return sendError(res, err, 'Failed to load bookings');
  }
});

app.get('/api/membership/me', requireDb, requireAuth, async (req, res) => {
  try {
    const snap = await adminDb.collection('members').doc(req.user.uid).get();
    return res.json({ member: snap.exists ? snap.data() : guestProfile(req.user) });
  } catch (err) {
    return sendError(res, err, 'Gagal memuat profil member.');
  }
});

app.post('/api/membership/register', requireDb, requireAuth, async (req, res) => {
  try {
    const result = await registerMember(adminDb, { user: req.user, input: req.body || {} });
    return res.status(result.created ? 201 : 200).json(result);
  } catch (err) {
    return sendError(res, err, 'Gagal menyimpan kartu member.');
  }
});

// Server-validated Ballroom, MICE & Mall Leasing Inquiries
app.post('/api/inquiries', requireAuth, async (req, res) => {
  if (!adminDb) {
    return res.status(503).json({ error: 'Database unavailable' });
  }
  const validated = validateInquiryPayload(req.body);
  if (validated.error) {
    return res.status(400).json({ error: validated.error });
  }
  try {
    const nowIso = new Date().toISOString();
    const docRef = adminDb.collection('inquiries').doc();
    const payload = {
      ownerId: req.user.uid,
      ...validated,
      status: 'received',
      createdAt: nowIso
    };
    await docRef.set(payload);
    return res.status(201).json({ inquiry: { id: docRef.id, ...payload } });
  } catch (err) {
    return sendError(res, err, 'Gagal mengirim permintaan.');
  }
});

app.delete('/api/inquiries/:id', requireAuth, async (req, res) => {
  if (!adminDb) {
    return res.status(503).json({ error: 'Database unavailable' });
  }
  const inquiryId = String(req.params.id || '').trim();
  if (!inquiryId) {
    return res.status(400).json({ error: 'ID permintaan tidak valid.' });
  }
  try {
    const ref = adminDb.collection('inquiries').doc(inquiryId);
    const snap = await ref.get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'Permintaan tidak ditemukan.' });
    }
    if (snap.data().ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'Anda tidak memiliki akses untuk menghapus permintaan ini.' });
    }
    await ref.delete();
    return res.json({ ok: true, id: inquiryId });
  } catch (err) {
    return sendError(res, err, 'Gagal menghapus permintaan.');
  }
});

const distDir = path.join(__dirname, 'dist');
app.use(
  '/assets',
  express.static(path.join(distDir, 'assets'), {
    maxAge: '1y',
    immutable: true
  })
);
app.use(
  '/images',
  express.static(path.join(distDir, 'images'), {
    maxAge: '5m',
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
    }
  })
);
app.use(
  express.static(distDir, {
    index: false,
    maxAge: 0
  })
);

// Berkas aset yang tidak ada harus 404, bukan halaman HTML (tab lama setelah rilis baru).
app.use('/assets', (_req, res) => res.status(404).type('text/plain').send('Berkas tidak ditemukan.'));

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

app.get('/robots.txt', (req, res) => {
  const origin = publicBaseUrl;
  res.type('text/plain').send(
    `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\n\nSitemap: ${origin}/sitemap.xml\n`
  );
});

app.get('/sitemap.xml', (req, res) => {
  const origin = publicBaseUrl;
  const today = wibDate();
  const urls = Object.entries(SEO_ROUTES)
    .filter(([, meta]) => !meta.noindex)
    .map(([routePath, meta]) => {
      const loc = `${origin}${routePath === '/' ? '' : routePath}`;
      return `  <url>\n    <loc>${escapeAttr(loc)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${meta.changefreq || 'weekly'}</changefreq>\n    <priority>${meta.priority || '0.8'}</priority>\n  </url>`;
    })
    .join('\n');
  res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
  );
});

let cachedHtmlTemplate = null;

function renderSeoHtml(req) {
  const indexFile = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexFile)) return null;
  if (!cachedHtmlTemplate) {
    cachedHtmlTemplate = fs.readFileSync(indexFile, 'utf8');
  }
  const origin = publicBaseUrl;
  const routePath = normalizePathname(req.path);
  const meta = SEO_ROUTES[routePath] || SEO_ROUTES['/'];
  const canonicalUrl = `${origin}${routePath === '/' ? '' : routePath}`;
  const ogImage = `${origin}${meta.image}`;
  const jsonLdScripts = meta.noindex
    ? ''
    : buildJsonLd(routePath, origin)
        .map((schema) => `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>`)
        .join('\n    ');

  const seoHead = [
    `<meta name="keywords" content="${escapeAttr(meta.keywords)}" />`,
    `<meta name="robots" content="${meta.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large'}" />`,
    `<meta name="geo.region" content="ID-SB" />`,
    `<meta name="geo.placename" content="Padang, Sumatera Barat" />`,
    `<meta name="geo.position" content="-0.9022;100.3508" />`,
    `<meta name="ICBM" content="-0.9022, 100.3508" />`,
    `<link rel="canonical" href="${escapeAttr(canonicalUrl)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="id_ID" />`,
    `<meta property="og:site_name" content="Basko Padang" />`,
    `<meta property="og:title" content="${escapeAttr(meta.title)}" />`,
    `<meta property="og:description" content="${escapeAttr(meta.description)}" />`,
    `<meta property="og:url" content="${escapeAttr(canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeAttr(ogImage)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeAttr(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeAttr(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeAttr(ogImage)}" />`,
    jsonLdScripts,
    isDemo ? '<script>window.__BASKO_DEMO__ = true;</script>' : ''
  ].join('\n    ');

  return cachedHtmlTemplate
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeAttr(meta.title)}</title>`)
    .replace(
      /<meta\s+name="description"[\s\S]*?\/>/,
      `<meta name="description" content="${escapeAttr(meta.description)}" />`
    )
    .replace('<!--SEO_HEAD-->', seoHead);
}

// Strict 404 JSON guard for unknown /api/* endpoints (never fall through to SPA HTML)
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

app.get('/{*splat}', (req, res) => {
  const html = renderSeoHtml(req);
  if (html) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.type('text/html').send(html);
  } else {
    res.status(503).send('Application build not found. Run npm run build first.');
  }
});

// JSON rusak atau kesalahan tak terduga dijawab singkat, rinciannya hanya di log.
app.use((err, _req, res, next) => {
  if (res.headersSent) return next(err);
  if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'Permintaan tidak bisa dibaca.' });
  return sendError(res, err, 'Terjadi gangguan di server.');
});

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

const server = app.listen(port, host, () => {
  console.log(`Basko Padang server listening at http://localhost:${server.address().port} (mode: ${backend.mode})`);
  syncCatalogToFirestore();
});
