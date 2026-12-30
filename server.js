import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp as initializeAdminApp, getApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { SEED_ROOMS, SEED_TENANTS, SEED_MALL_PROMOS, TENANT_LOGO_PRESETS, SEED_MALL_EVENTS } from './src/data/seedData.js';
import { SEO_ROUTES, SITE_ORIGIN, normalizePathname, buildJsonLd } from './src/data/seoRoutes.js';
import {
  parseIsoDateUTC,
  calcExactNights,
  datesOverlap,
  generateBookingCode,
  computeMemberTier,
  makeMemberCode,
  PROMO_CODES,
  evaluatePromoCode,
  computeAuthoritativeQuote,
  validateGuestPayload,
  validateInquiryPayload,
  PADEL_COURTS,
  PADEL_HOURS,
  PADEL_ADDONS,
  SEED_PADEL_OPEN_MATCHES,
  getPadelHourPrice,
  computePadelQuote,
  generatePadelCode,
  generateShuttleCode,
  findRoomById
} from './src/server/bookingService.js';
import { FREE_SHUTTLE_INFO, FREE_SHUTTLE_CAPACITY } from './src/data/shuttleSchedule.js';
import {
  PAYMENT_CHANNELS,
  resolvePaymentChannel,
  getGatewayConfig,
  createGatewayPayment,
  verifyXenditWebhook,
  verifyDuitkuWebhook,
  buildPmsBookingPayload,
  dispatchPmsWebhook
} from './src/server/paymentGateway.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const configPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));

let adminDb = null;
let adminAuth = null;

try {
  const adminApp = getApps().length
    ? getApps()[0]
    : initializeAdminApp({ projectId: firebaseConfig.projectId });
  adminDb = getAdminFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
  adminAuth = getAdminAuth(adminApp);
} catch (err) {
  console.warn('Firebase Admin SDK initialization deferred:', err?.message || err);
}

let catalogSynced = false;

async function syncCatalogToFirestore() {
  if (!adminDb || catalogSynced) return;
  try {
    const validTenantIds = new Set(SEED_TENANTS.map((t) => t.id));
    const existingSnap = await adminDb.collection('tenants').get();
    const batch = adminDb.batch();
    for (const doc of existingSnap.docs) {
      if (!validTenantIds.has(doc.id)) {
        batch.delete(doc.ref);
      }
    }
    for (const room of SEED_ROOMS) {
      batch.set(adminDb.collection('rooms').doc(room.id), room, { merge: true });
    }
    for (const tenant of SEED_TENANTS) {
      batch.set(adminDb.collection('tenants').doc(tenant.id), tenant, { merge: true });
    }
    await batch.commit();
    catalogSynced = true;
    console.log(`Synced ${SEED_ROOMS.length} rooms and ${SEED_TENANTS.length} scraped tenants into Firestore.`);
  } catch (err) {
    console.warn('Catalog sync skipped (check credentials/network):', err?.message || err);
  }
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

const DEFAULT_ADMIN_EMAILS = ['brianpb9@gmail.com'];

function getAllowedAdminEmails() {
  const raw = String(process.env.ADMIN_EMAILS || '').trim();
  const list = raw
    ? raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
    : DEFAULT_ADMIN_EMAILS;
  return new Set(list);
}

async function requireAdmin(req, res, next) {
  // Support automated PMS/ERP API Key if configured
  const configuredKey = process.env.ADMIN_API_KEY;
  const providedKey = String(req.headers['x-admin-api-key'] || '');
  if (configuredKey && providedKey && providedKey === configuredKey) {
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
    if (!email || !getAllowedAdminEmails().has(email)) {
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

const writeRateLimit = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 30, label: 'transaksi' });
const promoRateLimit = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 60, label: 'pengecekan promo' });

app.use('/api/bookings', (req, res, next) => (req.method === 'POST' ? writeRateLimit(req, res, next) : next()));
app.use('/api/padel/bookings', (req, res, next) => (req.method === 'POST' ? writeRateLimit(req, res, next) : next()));
app.use('/api/padel/open-matches', (req, res, next) => (req.method === 'POST' ? writeRateLimit(req, res, next) : next()));
app.use('/api/shuttle/book', (req, res, next) => (req.method === 'POST' ? writeRateLimit(req, res, next) : next()));
app.use('/api/receipts/claim', (req, res, next) => (req.method === 'POST' ? writeRateLimit(req, res, next) : next()));
app.use('/api/vouchers/claim', (req, res, next) => (req.method === 'POST' ? writeRateLimit(req, res, next) : next()));
app.use('/api/inquiries', (req, res, next) => (req.method === 'POST' ? writeRateLimit(req, res, next) : next()));
app.use('/api/promo/validate', (req, res, next) => (req.method === 'POST' ? promoRateLimit(req, res, next) : next()));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'basko-padang-web',
    firestoreReady: Boolean(adminDb),
    authReady: Boolean(adminAuth),
    securityHeaders: true,
    rateLimiting: true,
    paymentGateway: getGatewayConfig(),
    roomsCount: SEED_ROOMS.length,
    tenantsCount: SEED_TENANTS.length,
    timestamp: new Date().toISOString()
  });
});

app.get('/api/payment-methods', (_req, res) => {
  res.json({
    gateway: getGatewayConfig(),
    channels: PAYMENT_CHANNELS.map(({ id, group, label, sub, badge, bookingMethod }) => ({
      id,
      group,
      label,
      sub,
      badge,
      bookingMethod
    }))
  });
});

app.get('/api/catalog', async (_req, res) => {
  if (!adminDb) {
    return res.json({ rooms: SEED_ROOMS, tenants: SEED_TENANTS, source: 'fallback' });
  }
  try {
    await syncCatalogToFirestore();
    const [roomsSnap, tenantsSnap] = await Promise.all([
      adminDb.collection('rooms').orderBy('sortOrder', 'asc').get(),
      adminDb.collection('tenants').get()
    ]);
    const rooms = roomsSnap.empty
      ? SEED_ROOMS
      : roomsSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    const tenants = tenantsSnap.empty
      ? SEED_TENANTS
      : tenantsSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    return res.json({ rooms, tenants, source: 'firestore' });
  } catch (err) {
    console.warn('Catalog read fallback:', err?.message || err);
    return res.json({ rooms: SEED_ROOMS, tenants: SEED_TENANTS, source: 'fallback' });
  }
});

// Real-time room availability across overlapping confirmed Firestore bookings
app.get('/api/availability', async (req, res) => {
  const checkIn = String(req.query.checkIn || '');
  const checkOut = String(req.query.checkOut || '');
  const propertyId = String(req.query.propertyId || 'all');

  const nights = calcExactNights(checkIn, checkOut);
  if (!nights) {
    return res.status(400).json({ error: 'Parameter checkIn & checkOut wajib format YYYY-MM-DD dan checkOut > checkIn.' });
  }

  let roomsList = SEED_ROOMS;
  const bookedByRoom = {};

  if (adminDb) {
    try {
      await syncCatalogToFirestore();
      const [roomsSnap, bookingsSnap] = await Promise.all([
        adminDb.collection('rooms').orderBy('sortOrder', 'asc').get(),
        adminDb.collection('bookings').where('status', '==', 'confirmed').get()
      ]);
      if (!roomsSnap.empty) {
        roomsList = roomsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }
      for (const doc of bookingsSnap.docs) {
        const b = doc.data();
        if (b.checkIn && b.checkOut && datesOverlap(checkIn, checkOut, b.checkIn, b.checkOut)) {
          bookedByRoom[b.roomId] = (bookedByRoom[b.roomId] || 0) + (Number(b.roomsCount) || 1);
        }
      }
    } catch (err) {
      console.warn('Availability fallback:', err?.message || err);
    }
  }

  const filtered = roomsList.filter((r) => propertyId === 'all' || r.propertyId === propertyId);
  const availability = filtered.map((r) => {
    const totalUnits = Number(r.availableUnits) || 1;
    const bookedUnits = bookedByRoom[r.id] || 0;
    const remainingUnits = Math.max(0, totalUnits - bookedUnits);
    return {
      roomId: r.id,
      propertyId: r.propertyId,
      name: r.name,
      totalUnits,
      bookedUnits,
      remainingUnits,
      available: remainingUnits > 0
    };
  });

  return res.json({
    checkIn,
    checkOut,
    nights,
    propertyId,
    availability,
    rooms: availability,
    source: adminDb ? 'firestore' : 'fallback'
  });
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

// Server-authoritative booking price quote
app.post('/api/bookings/quote', async (req, res) => {
  const { roomId, ratePlan = 'breakfast', checkIn, checkOut, roomsCount = 1, addons = [], promoCode = '' } = req.body || {};
  let room = findRoomById(roomId);
  if (adminDb && roomId) {
    try {
      const snap = await adminDb.collection('rooms').doc(String(roomId)).get();
      if (snap.exists) room = { id: snap.id, ...snap.data() };
    } catch {
      // use seed fallback
    }
  }
  const quote = computeAuthoritativeQuote({ room, ratePlan, checkIn, checkOut, roomsCount, addonIds: addons, promoCode });
  if (quote.error) {
    return res.status(400).json({ error: quote.error });
  }
  return res.json({
    roomId: quote.room.id,
    propertyId: quote.room.propertyId,
    propertyName: quote.room.propertyName,
    roomName: quote.room.name,
    ratePlan: quote.plan.id,
    ratePlanLabel: quote.plan.label,
    nights: quote.nights,
    roomsCount: quote.roomsCount,
    nightlyRate: quote.nightlyRate,
    roomSubtotal: quote.roomSubtotal,
    addons: quote.addons,
    addonsTotal: quote.addonsTotal,
    promoCode: quote.promoCode,
    promoLabel: quote.promoLabel,
    promoDiscount: quote.promoDiscount,
    subtotal: quote.subtotal,
    discount: quote.discount,
    taxAndService: quote.taxAndService,
    totalPrice: quote.totalPrice,
    pointsEarned: quote.pointsEarned
  });
});

// Public E-Voucher verification (requires BOTH exact bookingCode AND matching guestEmail)
app.get('/api/bookings/verify', async (req, res) => {
  const code = String(req.query.code || '').trim().toUpperCase();
  const email = String(req.query.email || '').trim().toLowerCase();
  if (!code || !email) {
    return res.status(400).json({ error: 'Masukkan kode booking (BSK-...) dan email tamu.' });
  }
  if (!adminDb) {
    return res.status(503).json({ error: 'Database unavailable' });
  }
  try {
    const snap = await adminDb.collection('bookings').where('bookingCode', '==', code).limit(3).get();
    const matchDoc = snap.docs.find((d) => String(d.data().guestEmail || '').trim().toLowerCase() === email);
    if (!matchDoc) {
      return res.status(404).json({ error: 'Reservasi tidak ditemukan. Periksa kembali kode booking dan email Anda.' });
    }
    const b = matchDoc.data();
    const paySnap = await adminDb.collection('payments').doc(matchDoc.id).get().catch(() => null);
    const pay = paySnap && paySnap.exists ? paySnap.data() : null;
    return res.json({
      booking: {
        bookingCode: b.bookingCode,
        status: b.status,
        propertyName: b.propertyName,
        roomName: b.roomName,
        ratePlanLabel: b.ratePlanLabel,
        checkIn: b.checkIn,
        checkOut: b.checkOut,
        nights: b.nights,
        roomsCount: b.roomsCount,
        adults: b.adults,
        children: b.children,
        addons: b.addons || [],
        guestName: b.guestName,
        paymentMethod: b.paymentMethod,
        paymentStatus: pay?.status || (b.paymentMethod === 'pay_at_hotel' ? 'pay_at_hotel' : 'pending'),
        paymentChannelLabel: pay?.channelLabel || null,
        paymentProvider: pay?.provider || null,
        paymentReference: pay?.reference || null,
        paidAt: pay?.paidAt || null,
        totalPrice: b.totalPrice,
        createdAt: b.createdAt
      }
    });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal memverifikasi kode booking.' });
  }
});

// Helper: persist normalized PMS outbox event & optionally push webhook
async function syncBookingToPms(booking, payment, eventType) {
  const payload = buildPmsBookingPayload(booking, payment, eventType);
  const delivery = await dispatchPmsWebhook(payload);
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

// Transactional authenticated hotel/resort room booking + Basko Privilege points + Payment Gateway + PMS Sync
app.post('/api/bookings', requireAuth, async (req, res) => {
  if (!adminDb) {
    return res.status(503).json({ error: 'Database unavailable' });
  }
  const {
    roomId,
    ratePlan = 'breakfast',
    checkIn,
    checkOut,
    roomsCount = 1,
    addons = [],
    promoCode = '',
    guestName,
    guestEmail,
    guestPhone,
    specialRequest = '',
    paymentMethod = 'pay_at_hotel',
    paymentChannel,
    preferredProvider,
    adults = 2,
    children = 0
  } = req.body || {};

  const resolvedChannel = resolvePaymentChannel(paymentChannel, paymentMethod);
  const normalizedMethod = resolvedChannel.bookingMethod;

  const guest = validateGuestPayload({
    guestName,
    guestEmail,
    guestPhone,
    specialRequest,
    paymentMethod: normalizedMethod,
    adults,
    children
  });
  if (guest.error) {
    return res.status(400).json({ error: guest.error });
  }

  try {
    await syncCatalogToFirestore();
    const roomRef = adminDb.collection('rooms').doc(String(roomId || ''));
    const memberRef = adminDb.collection('members').doc(req.user.uid);
    const bookingsCol = adminDb.collection('bookings');

    const result = await adminDb.runTransaction(async (tx) => {
      const roomSnap = await tx.get(roomRef);
      const room = roomSnap.exists ? { id: roomSnap.id, ...roomSnap.data() } : findRoomById(roomId);
      const quote = computeAuthoritativeQuote({ room, ratePlan, checkIn, checkOut, roomsCount, addonIds: addons, promoCode });
      if (quote.error) {
        const e = new Error(quote.error);
        e.httpStatus = 400;
        throw e;
      }

      // Check real overlapping inventory inside transaction
      const overlapQuery = bookingsCol.where('roomId', '==', quote.room.id).where('status', '==', 'confirmed');
      const overlapSnap = await tx.get(overlapQuery);
      let bookedUnits = 0;
      for (const doc of overlapSnap.docs) {
        const existing = doc.data();
        if (existing.checkIn && existing.checkOut && datesOverlap(checkIn, checkOut, existing.checkIn, existing.checkOut)) {
          bookedUnits += Number(existing.roomsCount) || 1;
        }
      }

      const totalUnits = Number(quote.room.availableUnits) || 1;
      const remaining = Math.max(0, totalUnits - bookedUnits);
      if (remaining < quote.roomsCount) {
        const e = new Error(
          remaining === 0
            ? `Maaf, ${quote.room.name} sudah penuh pada ${checkIn} s/d ${checkOut}. Silakan pilih tanggal atau tipe kamar lain.`
            : `Maaf, ${quote.room.name} hanya tersisa ${remaining} kamar pada tanggal tersebut.`
        );
        e.httpStatus = 409;
        throw e;
      }

      const memberSnap = await tx.get(memberRef);
      const existingMember = memberSnap.exists ? memberSnap.data() : null;
      const nowIso = new Date().toISOString();
      const bookingCode = generateBookingCode();
      const bookingRef = bookingsCol.doc();

      // Exact 26-field schema matching audited firestore.rules
      const bookingDoc = {
        bookingCode,
        ownerId: req.user.uid,
        propertyId: quote.room.propertyId,
        propertyName: quote.room.propertyName,
        roomId: quote.room.id,
        roomName: quote.room.name,
        ratePlan: quote.plan.id,
        ratePlanLabel: quote.plan.label,
        checkIn,
        checkOut,
        nights: quote.nights,
        roomsCount: quote.roomsCount,
        adults: guest.adults,
        children: guest.children,
        addons: quote.addons,
        guestName: guest.guestName,
        guestEmail: guest.guestEmail,
        guestPhone: guest.guestPhone,
        specialRequest: guest.specialRequest,
        paymentMethod: guest.paymentMethod,
        subtotal: quote.subtotal,
        taxAndService: quote.taxAndService,
        discount: quote.discount,
        totalPrice: quote.totalPrice,
        status: 'confirmed',
        createdAt: nowIso
      };

      const prevPoints = existingMember ? Number(existingMember.points) || 250 : 250;
      const prevNights = existingMember ? Number(existingMember.totalNights) || 0 : 0;
      const prevSpend = existingMember ? Number(existingMember.totalSpend) || 0 : 0;
      const prevBookings = existingMember ? Number(existingMember.bookingsCount) || 0 : 0;

      const nextPoints = prevPoints + quote.pointsEarned;
      const nextNights = prevNights + quote.nights;
      const nextSpend = prevSpend + quote.totalPrice;
      const nextBookings = prevBookings + 1;
      const nextTier = computeMemberTier(nextNights, nextSpend);
      const memberCode = existingMember?.code || makeMemberCode(req.user.uid, guest.guestPhone);

      const memberDoc = {
        uid: req.user.uid,
        active: true,
        name: existingMember?.name || guest.guestName || req.user.name || 'Member Basko',
        email: existingMember?.email || req.user.email || guest.guestEmail,
        whatsapp: existingMember?.whatsapp || guest.guestPhone,
        code: memberCode,
        referralCode: existingMember?.referralCode || `BASKO-${memberCode.slice(-4)}`,
        tier: nextTier,
        points: nextPoints,
        totalNights: nextNights,
        totalSpend: nextSpend,
        bookingsCount: nextBookings,
        rsvpResort: Boolean(existingMember?.rsvpResort),
        joinedAt: existingMember?.joinedAt || nowIso,
        updatedAt: nowIso
      };

      tx.set(bookingRef, bookingDoc);
      tx.set(memberRef, memberDoc, { merge: true });

      return {
        booking: { id: bookingRef.id, ...bookingDoc },
        pointsEarned: quote.pointsEarned,
        remainingAfterBooking: remaining - quote.roomsCount,
        member: memberDoc
      };
    });

    // Provision Payment Gateway invoice (Xendit / Duitku / Sandbox) & persist in backend-only `payments/{bookingId}`
    let payment = null;
    try {
      payment = await createGatewayPayment({
        booking: result.booking,
        channel: resolvedChannel,
        baseUrl: getRequestOrigin(req),
        preferredProvider
      });
      await adminDb.collection('payments').doc(result.booking.id).set(payment);
    } catch (payErr) {
      console.warn('Payment gateway fallback:', payErr?.message || payErr);
      payment = await createGatewayPayment({
        booking: result.booking,
        channel: resolvedChannel,
        baseUrl: getRequestOrigin(req),
        preferredProvider: 'sandbox'
      });
      await adminDb.collection('payments').doc(result.booking.id).set(payment).catch(() => {});
    }

    const pmsSync = await syncBookingToPms(result.booking, payment, 'reservation.created');

    return res.status(201).json({
      ...result,
      payment,
      pmsSync
    });
  } catch (err) {
    const status = err?.httpStatus || 500;
    return res.status(status).json({ error: err?.message || 'Gagal memproses reservasi.' });
  }
});

// Transactional booking cancellation + inventory release & loyalty points adjustment + PMS sync
app.post('/api/bookings/:id/cancel', requireAuth, async (req, res) => {
  if (!adminDb) {
    return res.status(503).json({ error: 'Database unavailable' });
  }
  const bookingId = String(req.params.id || '').trim();
  if (!bookingId) {
    return res.status(400).json({ error: 'ID reservasi tidak valid.' });
  }

  try {
    const bookingRef = adminDb.collection('bookings').doc(bookingId);
    const memberRef = adminDb.collection('members').doc(req.user.uid);
    const paymentRef = adminDb.collection('payments').doc(bookingId);

    const result = await adminDb.runTransaction(async (tx) => {
      const bookingSnap = await tx.get(bookingRef);
      if (!bookingSnap.exists) {
        const e = new Error('Reservasi tidak ditemukan.');
        e.httpStatus = 404;
        throw e;
      }
      const booking = bookingSnap.data();
      if (booking.ownerId !== req.user.uid) {
        const e = new Error('Anda tidak memiliki akses untuk membatalkan reservasi ini.');
        e.httpStatus = 403;
        throw e;
      }
      if (booking.status === 'cancelled') {
        const e = new Error('Reservasi ini sudah dibatalkan sebelumnya.');
        e.httpStatus = 409;
        throw e;
      }

      const [memberSnap, paySnap] = await Promise.all([tx.get(memberRef), tx.get(paymentRef)]);
      let updatedMember = null;
      if (memberSnap.exists) {
        const m = memberSnap.data();
        const pointsToRevert = Math.floor((Number(booking.totalPrice) || 0) / 10000);
        const nextPoints = Math.max(250, (Number(m.points) || 250) - pointsToRevert);
        const nextNights = Math.max(0, (Number(m.totalNights) || 0) - (Number(booking.nights) || 0));
        const nextSpend = Math.max(0, (Number(m.totalSpend) || 0) - (Number(booking.totalPrice) || 0));
        const nextBookings = Math.max(0, (Number(m.bookingsCount) || 0) - 1);
        updatedMember = {
          ...m,
          points: nextPoints,
          totalNights: nextNights,
          totalSpend: nextSpend,
          bookingsCount: nextBookings,
          tier: computeMemberTier(nextNights, nextSpend),
          updatedAt: new Date().toISOString()
        };
        tx.set(memberRef, updatedMember, { merge: true });
      }

      let updatedPayment = paySnap.exists ? paySnap.data() : null;
      if (updatedPayment && updatedPayment.status !== 'paid') {
        updatedPayment = { ...updatedPayment, status: 'cancelled', updatedAt: new Date().toISOString() };
        tx.set(paymentRef, updatedPayment, { merge: true });
      }

      tx.update(bookingRef, { status: 'cancelled' });
      return {
        booking: { id: bookingSnap.id, ...booking, status: 'cancelled' },
        member: updatedMember,
        payment: updatedPayment
      };
    });

    await syncBookingToPms(result.booking, result.payment, 'reservation.cancelled');
    return res.json(result);
  } catch (err) {
    const status = err?.httpStatus || 500;
    return res.status(status).json({ error: err?.message || 'Gagal membatalkan reservasi.' });
  }
});

// Poll payment status for a specific booking (owner-verified)
app.get('/api/payments/:bookingId', requireAuth, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const bookingId = String(req.params.bookingId || '').trim();
  try {
    const paySnap = await adminDb.collection('payments').doc(bookingId).get();
    if (!paySnap.exists) return res.status(404).json({ error: 'Data pembayaran tidak ditemukan.' });
    const payment = paySnap.data();
    if (payment.ownerId !== req.user.uid) return res.status(403).json({ error: 'Akses ditolak.' });
    return res.json({ payment });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal memuat status pembayaran.' });
  }
});

// Sandbox instant payment confirmation (ONLY permitted when payment.sandboxMode === true)
app.post('/api/payments/:bookingId/simulate-paid', requireAuth, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const bookingId = String(req.params.bookingId || '').trim();
  try {
    const payRef = adminDb.collection('payments').doc(bookingId);
    const bookingRef = adminDb.collection('bookings').doc(bookingId);
    const [paySnap, bookingSnap] = await Promise.all([payRef.get(), bookingRef.get()]);
    if (!paySnap.exists || !bookingSnap.exists) {
      return res.status(404).json({ error: 'Invoice pembayaran tidak ditemukan.' });
    }
    const payment = paySnap.data();
    const booking = { id: bookingSnap.id, ...bookingSnap.data() };
    if (payment.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'Anda tidak berwenang mengubah invoice ini.' });
    }
    if (!payment.sandboxMode) {
      return res.status(403).json({ error: 'Simulasi pembayaran hanya tersedia pada mode sandbox.' });
    }
    if (booking.status === 'cancelled') {
      return res.status(409).json({ error: 'Reservasi ini sudah dibatalkan.' });
    }
    const nowIso = new Date().toISOString();
    const updatedPayment = {
      ...payment,
      status: 'paid',
      paidAt: payment.paidAt || nowIso,
      updatedAt: nowIso
    };
    await payRef.set(updatedPayment, { merge: true });
    const pmsSync = await syncBookingToPms(booking, updatedPayment, 'payment.settled');
    return res.json({ payment: updatedPayment, pmsSync });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal mengonfirmasi pembayaran sandbox.' });
  }
});

// Production Xendit Invoice Webhook (`POST /api/webhooks/xendit`)
app.post('/api/webhooks/xendit', async (req, res) => {
  const verification = verifyXenditWebhook(req.headers['x-callback-token']);
  if (!verification.ok) {
    return res.status(401).json({ error: verification.reason || 'Invalid Xendit callback token' });
  }
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const externalId = String(req.body?.external_id || '').trim().toUpperCase();
  const rawStatus = String(req.body?.status || '').trim().toUpperCase();
  if (!externalId) return res.status(400).json({ error: 'Missing external_id' });

  try {
    const snap = await adminDb.collection('payments').where('bookingCode', '==', externalId).limit(1).get();
    if (snap.empty) return res.status(404).json({ error: 'Payment not found' });
    const payDoc = snap.docs[0];
    const current = payDoc.data();
    const nextStatus = rawStatus === 'PAID' || rawStatus === 'SETTLED' ? 'paid' : rawStatus === 'EXPIRED' ? 'expired' : current.status;
    const nowIso = new Date().toISOString();
    const updated = {
      ...current,
      status: nextStatus,
      paidAt: nextStatus === 'paid' ? req.body?.paid_at || nowIso : current.paidAt,
      webhookEventId: req.body?.id || null,
      updatedAt: nowIso
    };
    await payDoc.ref.set(updated, { merge: true });
    const bookingSnap = await adminDb.collection('bookings').doc(payDoc.id).get();
    if (bookingSnap.exists && nextStatus === 'paid') {
      await syncBookingToPms({ id: bookingSnap.id, ...bookingSnap.data() }, updated, 'payment.settled');
    }
    return res.json({ received: true, bookingCode: externalId, status: nextStatus });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Webhook processing error' });
  }
});

// Production Duitku Callback Webhook (`POST /api/webhooks/duitku`)
app.post('/api/webhooks/duitku', async (req, res) => {
  const { merchantCode, amount, merchantOrderId, signature, resultCode, reference } = req.body || {};
  const verification = verifyDuitkuWebhook({ merchantCode, amount, merchantOrderId, signature });
  if (!verification.ok) {
    return res.status(401).json({ error: verification.reason || 'Invalid Duitku signature' });
  }
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const code = String(merchantOrderId || '').trim().toUpperCase();
  if (!code) return res.status(400).json({ error: 'Missing merchantOrderId' });

  try {
    const snap = await adminDb.collection('payments').where('bookingCode', '==', code).limit(1).get();
    if (snap.empty) return res.status(404).json({ error: 'Payment not found' });
    const payDoc = snap.docs[0];
    const current = payDoc.data();
    const nextStatus = String(resultCode) === '00' ? 'paid' : 'failed';
    const nowIso = new Date().toISOString();
    const updated = {
      ...current,
      status: nextStatus,
      reference: reference || current.reference,
      paidAt: nextStatus === 'paid' ? nowIso : current.paidAt,
      updatedAt: nowIso
    };
    await payDoc.ref.set(updated, { merge: true });
    const bookingSnap = await adminDb.collection('bookings').doc(payDoc.id).get();
    if (bookingSnap.exists && nextStatus === 'paid') {
      await syncBookingToPms({ id: bookingSnap.id, ...bookingSnap.data() }, updated, 'payment.settled');
    }
    return res.json({ received: true, bookingCode: code, status: nextStatus });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Duitku webhook processing error' });
  }
});

// =========================================================================
// BPC PADEL PADANG (LT. 4 INDOOR FULL AC) REAL-TIME COURT SLOT BOOKING
// =========================================================================
app.get('/api/padel/slots', async (req, res) => {
  const date = String(req.query.date || new Date().toISOString().slice(0, 10)).trim();
  if (!parseIsoDateUTC(date)) {
    return res.status(400).json({ error: 'Format tanggal wajib YYYY-MM-DD.' });
  }
  const taken = new Set();
  if (adminDb) {
    try {
      const snap = await adminDb
        .collection('padel_bookings')
        .where('date', '==', date)
        .where('status', '==', 'confirmed')
        .get();
      for (const doc of snap.docs) {
        const d = doc.data();
        taken.add(`${d.courtId}:${d.hour}`);
      }
    } catch (err) {
      console.warn('Padel slots fallback:', err?.message || err);
    }
  }
  const courts = PADEL_COURTS.map((court) => ({
    ...court,
    slots: PADEL_HOURS.map((hour) => {
      const { tier, price } = getPadelHourPrice(hour);
      const startLabel = `${String(hour).padStart(2, '0')}:00`;
      const endLabel = `${String(hour + 1).padStart(2, '0')}:00`;
      return {
        hour,
        timeLabel: `${startLabel}–${endLabel}`,
        tier,
        price,
        memberPrice: Math.round(price * 0.9),
        available: !taken.has(`${court.id}:${hour}`)
      };
    })
  }));
  return res.json({ date, courts, addons: PADEL_ADDONS, source: adminDb ? 'firestore' : 'fallback' });
});

app.post('/api/padel/bookings', requireAuth, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const {
    date,
    courtId,
    hour,
    hours,
    addons = {},
    playerName,
    playerPhone,
    paymentChannel = 'qris',
    notes = ''
  } = req.body || {};
  const court = PADEL_COURTS.find((c) => c.id === courtId);
  const rawHours = Array.isArray(hours) && hours.length > 0 ? hours : [hour];
  const requestedHours = [...new Set(rawHours.map((h) => Math.trunc(Number(h))))]
    .filter((h) => PADEL_HOURS.includes(h))
    .sort((a, b) => a - b);

  if (!parseIsoDateUTC(date)) return res.status(400).json({ error: 'Tanggal main tidak valid (YYYY-MM-DD).' });
  if (!court) return res.status(400).json({ error: 'Lapangan BPC Padel tidak valid.' });
  if (requestedHours.length < 1 || requestedHours.length > 4) {
    return res.status(400).json({ error: 'Pilih 1 hingga 4 jam bermain antara 06:00 hingga 22:00 WIB.' });
  }
  const cleanName = String(playerName || req.user.name || '').trim().slice(0, 120);
  const cleanPhone = String(playerPhone || '').trim().slice(0, 32);
  if (cleanName.length < 2) return res.status(400).json({ error: 'Nama pemain wajib diisi.' });
  if (cleanPhone.length < 6) return res.status(400).json({ error: 'Nomor WhatsApp aktif wajib diisi.' });

  try {
    const slotRefs = requestedHours.map((h) => {
      const slotKey = `${date}_${court.id}_${String(h).padStart(2, '0')}`;
      return { hour: h, slotKey, ref: adminDb.collection('padel_bookings').doc(slotKey) };
    });
    const memberRef = adminDb.collection('members').doc(req.user.uid);
    const channel = resolvePaymentChannel(paymentChannel, 'pay_at_hotel');

    const result = await adminDb.runTransaction(async (tx) => {
      const [slotSnaps, memberSnap] = await Promise.all([
        Promise.all(slotRefs.map((s) => tx.get(s.ref))),
        tx.get(memberRef)
      ]);

      for (let i = 0; i < slotSnaps.length; i += 1) {
        if (slotSnaps[i].exists && slotSnaps[i].data()?.status === 'confirmed') {
          const hh = String(slotRefs[i].hour).padStart(2, '0');
          const e = new Error(`Slot ${court.name} pukul ${hh}:00 sudah terpesan. Pilih jam atau court lain.`);
          e.httpStatus = 409;
          throw e;
        }
      }

      const existingMember = memberSnap.exists ? memberSnap.data() : null;
      const isMember = Boolean(existingMember?.active);
      const quote = computePadelQuote({ hours: requestedHours, isMember, addons });
      if (quote.error) {
        const e = new Error(quote.error);
        e.httpStatus = 400;
        throw e;
      }

      const nowIso = new Date().toISOString();
      const bookingCode = generatePadelCode();
      const primaryKey = slotRefs[0].slotKey;

      const primaryDoc = {
        bookingCode,
        ownerId: req.user.uid,
        date,
        courtId: court.id,
        courtName: court.name,
        hour: quote.hours[0],
        hours: quote.hours,
        durationHours: quote.durationHours,
        timeLabel: quote.timeLabel,
        sessionTier: quote.sessionTier,
        basePrice: quote.courtSubtotal,
        memberDiscount: quote.memberDiscount,
        addons: quote.addons,
        addonsTotal: quote.addonsTotal,
        totalPrice: quote.totalPrice,
        perPlayer4: quote.perPlayer4,
        playerName: cleanName,
        playerEmail: req.user.email || '',
        playerPhone: cleanPhone,
        paymentChannel: channel.id,
        paymentChannelLabel: channel.label,
        paymentStatus: channel.id === 'pay_at_hotel' ? 'pay_at_venue' : 'pending',
        notes: String(notes || '').trim().slice(0, 300),
        status: 'confirmed',
        createdAt: nowIso
      };

      // Write primary slot doc + lock any secondary consecutive slot docs with linked parentId
      slotRefs.forEach((s, idx) => {
        if (idx === 0) {
          tx.set(s.ref, primaryDoc);
        } else {
          const singlePrice = getPadelHourPrice(s.hour);
          tx.set(s.ref, {
            bookingCode,
            parentSlotId: primaryKey,
            ownerId: req.user.uid,
            date,
            courtId: court.id,
            courtName: court.name,
            hour: s.hour,
            hours: quote.hours,
            durationHours: quote.durationHours,
            timeLabel: `${String(s.hour).padStart(2, '0')}:00–${String(s.hour + 1).padStart(2, '0')}:00`,
            sessionTier: singlePrice.tier,
            basePrice: 0,
            memberDiscount: 0,
            addons: [],
            addonsTotal: 0,
            totalPrice: 0,
            playerName: cleanName,
            playerEmail: req.user.email || '',
            playerPhone: cleanPhone,
            paymentChannel: channel.id,
            paymentChannelLabel: channel.label,
            paymentStatus: channel.id === 'pay_at_hotel' ? 'pay_at_venue' : 'pending',
            notes: `Lanjutan slot ${bookingCode}`,
            status: 'confirmed',
            createdAt: nowIso
          });
        }
      });

      const prevPoints = existingMember ? Number(existingMember.points) || 250 : 250;
      const memberCode = existingMember?.code || makeMemberCode(req.user.uid, cleanPhone);
      const updatedMember = {
        uid: req.user.uid,
        active: true,
        name: existingMember?.name || cleanName,
        email: existingMember?.email || req.user.email || '',
        whatsapp: existingMember?.whatsapp || cleanPhone,
        code: memberCode,
        referralCode: existingMember?.referralCode || `BASKO-${memberCode.slice(-4)}`,
        tier: computeMemberTier(Number(existingMember?.totalNights) || 0, (Number(existingMember?.totalSpend) || 0) + quote.totalPrice),
        points: prevPoints + quote.pointsEarned,
        totalNights: Number(existingMember?.totalNights) || 0,
        totalSpend: (Number(existingMember?.totalSpend) || 0) + quote.totalPrice,
        bookingsCount: Number(existingMember?.bookingsCount) || 0,
        rsvpResort: Boolean(existingMember?.rsvpResort),
        joinedAt: existingMember?.joinedAt || nowIso,
        updatedAt: nowIso
      };

      tx.set(memberRef, updatedMember, { merge: true });
      return { booking: { id: primaryKey, ...primaryDoc }, pointsEarned: quote.pointsEarned, member: updatedMember };
    });

    return res.status(201).json(result);
  } catch (err) {
    return res.status(err?.httpStatus || 500).json({ error: err?.message || 'Gagal memesan slot BPC Padel.' });
  }
});

app.post('/api/padel/bookings/:id/cancel', requireAuth, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const id = String(req.params.id || '').trim();
  try {
    const ref = adminDb.collection('padel_bookings').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Booking BPC Padel tidak ditemukan.' });
    const data = snap.data();
    if (data.ownerId !== req.user.uid) return res.status(403).json({ error: 'Akses ditolak.' });
    if (data.status === 'cancelled') return res.status(409).json({ error: 'Booking ini sudah dibatalkan.' });
    const nowIso = new Date().toISOString();
    const childSnap = await adminDb.collection('padel_bookings').where('parentSlotId', '==', id).get();
    const batch = adminDb.batch();
    batch.set(ref, { status: 'cancelled', updatedAt: nowIso }, { merge: true });
    childSnap.docs.forEach((d) => {
      batch.set(d.ref, { status: 'cancelled', updatedAt: nowIso }, { merge: true });
    });
    await batch.commit();
    return res.json({ booking: { id, ...data, status: 'cancelled' }, releasedSlots: 1 + childSnap.size });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal membatalkan booking BPC Padel.' });
  }
});

// =========================================================================
// COURTSIDE-STYLE OPEN PLAY / CARI TEMAN MAIN PADEL (FIRESTORE)
// =========================================================================
let openMatchesChecked = false;

async function ensureOpenMatchesSeeded() {
  if (!adminDb || openMatchesChecked) return;
  try {
    const snap = await adminDb.collection('padel_open_matches').limit(1).get();
    if (snap.empty) {
      const batch = adminDb.batch();
      const now = new Date();
      const nowIso = now.toISOString();
      for (const item of SEED_PADEL_OPEN_MATCHES) {
        const d = new Date(now.getTime() + (item.dateOffsetDays || 1) * 86400000);
        const dateStr = d.toISOString().slice(0, 10);
        batch.set(adminDb.collection('padel_open_matches').doc(item.id), {
          ...item,
          date: dateStr,
          createdAt: nowIso,
          updatedAt: nowIso
        });
      }
      await batch.commit();
    }
    openMatchesChecked = true;
  } catch (err) {
    console.warn('Open matches seed skipped:', err?.message || err);
  }
}

app.get('/api/padel/open-matches', async (_req, res) => {
  if (!adminDb) {
    const now = new Date();
    const fallback = SEED_PADEL_OPEN_MATCHES.map((m) => ({
      ...m,
      date: new Date(now.getTime() + (m.dateOffsetDays || 1) * 86400000).toISOString().slice(0, 10)
    }));
    return res.json({ matches: fallback, source: 'fallback' });
  }
  try {
    await ensureOpenMatchesSeeded();
    const snap = await adminDb.collection('padel_open_matches').get();
    const matches = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.timeLabel || '').localeCompare(b.timeLabel || ''));
    return res.json({ matches, source: 'firestore' });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal memuat room Open Play.' });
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
    await docRef.set(matchDoc);
    return res.status(201).json({ match: { id: docRef.id, ...matchDoc } });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal membuat room Open Play.' });
  }
});

app.post('/api/padel/open-matches/:id/join', requireAuth, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const matchId = String(req.params.id || '').trim();
  const cleanName = String(req.body?.playerName || req.user.name || 'Pemain Basko').trim().slice(0, 80);
  if (!matchId) return res.status(400).json({ error: 'ID match tidak valid.' });

  try {
    const matchRef = adminDb.collection('padel_open_matches').doc(matchId);
    const memberRef = adminDb.collection('members').doc(req.user.uid);
    const result = await adminDb.runTransaction(async (tx) => {
      const [mSnap, memSnap] = await Promise.all([tx.get(matchRef), tx.get(memberRef)]);
      if (!mSnap.exists) {
        const e = new Error('Room Open Play tidak ditemukan.');
        e.httpStatus = 404;
        throw e;
      }
      const match = mSnap.data();
      const players = Array.isArray(match.players) ? [...match.players] : [];
      const maxP = Number(match.maxPlayers) || 4;
      if (players.some((p) => p.uid === req.user.uid)) {
        const e = new Error('Anda sudah terdaftar pada room Open Play ini.');
        e.httpStatus = 409;
        throw e;
      }
      if (players.length >= maxP || match.status === 'full') {
        const e = new Error('Slot pemain pada room ini sudah penuh (4/4).');
        e.httpStatus = 409;
        throw e;
      }

      const nowIso = new Date().toISOString();
      players.push({ uid: req.user.uid, name: cleanName, role: 'Player', joinedAt: nowIso });
      const nextStatus = players.length >= maxP ? 'full' : 'open';
      tx.set(matchRef, { players, status: nextStatus, updatedAt: nowIso }, { merge: true });

      // Award +25 community points to Basko Privilege member
      const existing = memSnap.exists ? memSnap.data() : null;
      const code = existing?.code || makeMemberCode(req.user.uid, '');
      const updatedMember = {
        uid: req.user.uid,
        active: true,
        name: existing?.name || cleanName,
        email: existing?.email || req.user.email || '',
        whatsapp: existing?.whatsapp || '',
        code,
        referralCode: existing?.referralCode || `BASKO-${code.slice(-4)}`,
        tier: computeMemberTier(Number(existing?.totalNights) || 0, Number(existing?.totalSpend) || 0),
        points: (existing ? Number(existing.points) || 250 : 250) + 25,
        totalNights: Number(existing?.totalNights) || 0,
        totalSpend: Number(existing?.totalSpend) || 0,
        bookingsCount: Number(existing?.bookingsCount) || 0,
        rsvpResort: Boolean(existing?.rsvpResort),
        joinedAt: existing?.joinedAt || nowIso,
        updatedAt: nowIso
      };
      tx.set(memberRef, updatedMember, { merge: true });
      return { match: { id: matchId, ...match, players, status: nextStatus }, pointsEarned: 25, member: updatedMember };
    });
    return res.json(result);
  } catch (err) {
    return res.status(err?.httpStatus || 500).json({ error: err?.message || 'Gagal bergabung ke Open Play.' });
  }
});

// =========================================================================
// BASKO FREE SHUTTLE SEAT RESERVATION (HOTEL / BGM <-> BASKO CITY MALL)
// =========================================================================
app.get('/api/shuttle/availability', async (req, res) => {
  const date = String(req.query.date || new Date().toISOString().slice(0, 10)).trim();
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
      console.warn('Shuttle availability lookup failed:', err?.message || err);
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
  if (!route) return res.status(400).json({ error: 'Rute shuttle tidak valid.' });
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
    const memberRef = adminDb.collection('members').doc(req.user.uid);

    const result = await adminDb.runTransaction(async (tx) => {
      const [slotSnap, memSnap] = await Promise.all([tx.get(counterRef), tx.get(memberRef)]);
      const bookedSeats = slotSnap.exists ? Number(slotSnap.data()?.bookedSeats) || 0 : 0;
      if (bookedSeats + seatsNum > FREE_SHUTTLE_CAPACITY) {
        const remaining = Math.max(0, FREE_SHUTTLE_CAPACITY - bookedSeats);
        const e = new Error(`Kursi shuttle pukul ${departureTime} WIB tersisa ${remaining} kursi. Pilih jam lain.`);
        e.httpStatus = 409;
        throw e;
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

      const existing = memSnap.exists ? memSnap.data() : null;
      const code = existing?.code || makeMemberCode(req.user.uid, cleanPhone);
      const updatedMember = {
        uid: req.user.uid,
        active: true,
        name: existing?.name || cleanName,
        email: existing?.email || req.user.email || '',
        whatsapp: existing?.whatsapp || cleanPhone,
        code,
        referralCode: existing?.referralCode || `BASKO-${code.slice(-4)}`,
        tier: computeMemberTier(Number(existing?.totalNights) || 0, Number(existing?.totalSpend) || 0),
        points: (existing ? Number(existing.points) || 250 : 250) + 10,
        totalNights: Number(existing?.totalNights) || 0,
        totalSpend: Number(existing?.totalSpend) || 0,
        bookingsCount: Number(existing?.bookingsCount) || 0,
        rsvpResort: Boolean(existing?.rsvpResort),
        joinedAt: existing?.joinedAt || nowIso,
        updatedAt: nowIso
      };
      tx.set(memberRef, updatedMember, { merge: true });
      return { reservation: { id: resRef.id, ...docData }, pointsEarned: 10, member: updatedMember };
    });

    return res.status(201).json(result);
  } catch (err) {
    return res.status(err?.httpStatus || 500).json({ error: err?.message || 'Gagal memesan kursi Free Shuttle.' });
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
        const e = new Error('Boarding pass shuttle tidak ditemukan.');
        e.httpStatus = 404;
        throw e;
      }
      const data = snap.data();
      if (data.ownerId !== req.user.uid) {
        const e = new Error('Akses ditolak.');
        e.httpStatus = 403;
        throw e;
      }
      if (data.status === 'cancelled') {
        const e = new Error('Reservasi shuttle ini sudah dibatalkan.');
        e.httpStatus = 409;
        throw e;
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
    return res.status(err?.httpStatus || 500).json({ error: err?.message || 'Gagal membatalkan kursi shuttle.' });
  }
});

// Courtside-Style Padel Slot Waitlist ("Kabari Jika Slot Kosong")
app.post('/api/padel/waitlist', writeRateLimit, requireAuth, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const { date = '', courtId = 'court-1', hour, playerName = '', playerPhone = '' } = req.body || {};
  const court = PADEL_COURTS.find((c) => c.id === courtId);
  const hourNum = Math.trunc(Number(hour));
  const cleanName = String(playerName || req.user.name || 'Pemain Basko').trim().slice(0, 100);
  const cleanPhone = String(playerPhone || '').trim().slice(0, 32);

  if (!parseIsoDateUTC(date)) return res.status(400).json({ error: 'Tanggal main tidak valid.' });
  if (!court) return res.status(400).json({ error: 'Lapangan BPC Padel tidak valid.' });
  if (!PADEL_HOURS.includes(hourNum)) return res.status(400).json({ error: 'Jam main harus 06:00–22:00 WIB.' });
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
    return res.status(500).json({ error: err?.message || 'Gagal mendaftar waitlist slot.' });
  }
});

// Admin Concierge: Mark Free Shuttle Passenger as Boarded
app.post('/api/admin/shuttle/:id/boarded', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const id = String(req.params.id || '').trim();
  if (!id) return res.status(400).json({ error: 'ID reservasi shuttle tidak valid.' });
  try {
    const ref = adminDb.collection('shuttle_reservations').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Reservasi shuttle tidak ditemukan.' });
    const data = snap.data();
    const nextStatus = data.status === 'boarded' ? 'confirmed' : 'boarded';
    const nowIso = new Date().toISOString();
    await ref.set({ status: nextStatus, boardedAt: nextStatus === 'boarded' ? nowIso : null, updatedAt: nowIso }, { merge: true });
    return res.json({ reservation: { id, ...data, status: nextStatus } });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal memperbarui status boarding shuttle.' });
  }
});

app.post('/api/admin/padel/:id/cancel', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const id = String(req.params.id || '').trim();
  if (!id) return res.status(400).json({ error: 'ID booking padel tidak valid.' });
  try {
    const ref = adminDb.collection('padel_bookings').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Booking BPC Padel tidak ditemukan.' });
    const data = snap.data();
    if (data.status === 'cancelled') return res.status(409).json({ error: 'Booking ini sudah dibatalkan.' });
    const nowIso = new Date().toISOString();
    const childSnap = await adminDb.collection('padel_bookings').where('parentSlotId', '==', id).get();
    const batch = adminDb.batch();
    batch.set(
      ref,
      { status: 'cancelled', cancelledBy: req.user?.email || 'admin', updatedAt: nowIso },
      { merge: true }
    );
    childSnap.docs.forEach((d) => {
      batch.set(
        d.ref,
        { status: 'cancelled', cancelledBy: req.user?.email || 'admin', updatedAt: nowIso },
        { merge: true }
      );
    });
    await batch.commit();
    return res.json({ booking: { id, ...data, status: 'cancelled' }, releasedSlots: 1 + childSnap.size });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal membatalkan booking BPC Padel.' });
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
    return res.status(500).json({ error: err?.message || 'Gagal memperbarui status waitlist.' });
  }
});

// Admin Member Card Management: Issue New VIP Card or Update Tier & Points
const ALLOWED_MEMBER_TIERS = new Set(['Classic', 'Silver', 'Gold', 'Platinum']);

app.post('/api/admin/members', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const { name = '', email = '', whatsapp = '', tier = 'Classic', points = 250, rsvpResort = false } = req.body || {};
  const cleanName = String(name || '').trim().slice(0, 120);
  const cleanEmail = String(email || '').trim().toLowerCase().slice(0, 160);
  const cleanWa = String(whatsapp || '').trim().slice(0, 32);
  const cleanTier = ALLOWED_MEMBER_TIERS.has(tier) ? tier : 'Classic';
  const initPoints = Math.max(0, Math.min(1000000, Math.trunc(Number(points) || 0)));
  if (cleanName.length < 2) return res.status(400).json({ error: 'Nama pemegang kartu minimal 2 karakter.' });

  try {
    const nowIso = new Date().toISOString();
    const docRef = adminDb.collection('members').doc();
    const code = makeMemberCode(docRef.id, cleanWa || cleanName);
    const memberDoc = {
      uid: docRef.id,
      active: true,
      name: cleanName,
      email: cleanEmail,
      whatsapp: cleanWa,
      code,
      referralCode: `BASKO-${code.slice(-4)}`,
      tier: cleanTier,
      points: initPoints,
      totalNights: 0,
      totalSpend: 0,
      bookingsCount: 0,
      rsvpResort: Boolean(rsvpResort),
      issuedBy: req.user?.email || 'admin',
      joinedAt: nowIso,
      updatedAt: nowIso
    };
    await docRef.set(memberDoc);
    return res.status(201).json({ member: { id: docRef.id, ...memberDoc } });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal menerbitkan kartu member.' });
  }
});

app.patch('/api/admin/members/:uid', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const uid = String(req.params.uid || '').trim();
  if (!uid) return res.status(400).json({ error: 'ID member tidak valid.' });

  try {
    const ref = adminDb.collection('members').doc(uid);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Data member tidak ditemukan.' });
    const existing = snap.data();
    const updates = { updatedAt: new Date().toISOString(), updatedBy: req.user?.email || 'admin' };

    if (req.body?.tier !== undefined) {
      if (!ALLOWED_MEMBER_TIERS.has(req.body.tier)) {
        return res.status(400).json({ error: 'Level kartu harus Classic, Silver, Gold, atau Platinum.' });
      }
      updates.tier = req.body.tier;
    }
    if (req.body?.points !== undefined) {
      const pts = Math.trunc(Number(req.body.points));
      if (!Number.isFinite(pts) || pts < 0 || pts > 5000000) {
        return res.status(400).json({ error: 'Saldo poin tidak valid (0–5.000.000).' });
      }
      updates.points = pts;
    } else if (req.body?.pointsDelta !== undefined) {
      const delta = Math.trunc(Number(req.body.pointsDelta));
      if (Number.isFinite(delta)) {
        updates.points = Math.max(0, (Number(existing.points) || 0) + delta);
      }
    }
    if (typeof req.body?.rsvpResort === 'boolean') updates.rsvpResort = req.body.rsvpResort;
    if (typeof req.body?.active === 'boolean') updates.active = req.body.active;
    if (req.body?.name) updates.name = String(req.body.name).trim().slice(0, 120);
    if (req.body?.whatsapp !== undefined) updates.whatsapp = String(req.body.whatsapp).trim().slice(0, 32);

    await ref.set(updates, { merge: true });
    return res.json({ member: { id: uid, ...existing, ...updates } });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal memperbarui kartu member.' });
  }
});

// =========================================================================
// MALL PROMOS & TENANT LOGOS (PUBLIC READ + ADMIN CMS CRUD IN FIRESTORE)
// =========================================================================
let mallPromosChecked = false;

async function ensureMallPromosSeeded() {
  if (!adminDb || mallPromosChecked) return;
  try {
    const snap = await adminDb.collection('mall_promos').limit(1).get();
    if (snap.empty) {
      const batch = adminDb.batch();
      const nowIso = new Date().toISOString();
      for (const item of SEED_MALL_PROMOS) {
        batch.set(adminDb.collection('mall_promos').doc(item.id), {
          ...item,
          createdAt: nowIso,
          updatedAt: nowIso
        });
      }
      await batch.commit();
      console.log(`Seeded ${SEED_MALL_PROMOS.length} verified mall promos into Firestore.`);
    }
    mallPromosChecked = true;
  } catch (err) {
    console.warn('Mall promos seed check skipped:', err?.message || err);
  }
}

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
  if (!adminDb) {
    const fallback = SEED_MALL_PROMOS.filter((p) => p.active && (!mallFilter || p.mallId === mallFilter));
    return res.json({ promos: fallback, logoPresets: TENANT_LOGO_PRESETS, source: 'fallback' });
  }
  try {
    await ensureMallPromosSeeded();
    const snap = await adminDb.collection('mall_promos').get();
    let promos = snap.empty
      ? SEED_MALL_PROMOS
      : snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    promos = promos
      .filter((p) => p.active !== false && (!mallFilter || p.mallId === mallFilter))
      .sort((a, b) => (Number(a.sortOrder ?? 99) - Number(b.sortOrder ?? 99)) || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    return res.json({ promos, logoPresets: TENANT_LOGO_PRESETS, source: 'firestore' });
  } catch (err) {
    const fallback = SEED_MALL_PROMOS.filter((p) => p.active && (!mallFilter || p.mallId === mallFilter));
    return res.json({ promos: fallback, logoPresets: TENANT_LOGO_PRESETS, source: 'fallback' });
  }
});

// =========================================================================
// MALL SHOPPING RECEIPT -> BASKO PRIVILEGE POINTS ENGINE (O2O SYNERGY)
// =========================================================================
app.get('/api/receipts/mine', requireAuth, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  try {
    const snap = await adminDb
      .collection('mall_receipts')
      .where('ownerId', '==', req.user.uid)
      .get();
    const receipts = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return res.json({ receipts });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal memuat riwayat klaim struk.' });
  }
});

app.post('/api/receipts/claim', requireAuth, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const allowedMalls = new Set(['basko-city-mall', 'basko-grand-mall']);
  const mallId = String(req.body?.mallId || '').trim();
  const tenant = String(req.body?.tenant || '').trim().slice(0, 120);
  const receiptNumberRaw = String(req.body?.receiptNumber || '').trim().toUpperCase();
  const receiptKeyClean = receiptNumberRaw.replace(/[^A-Z0-9-]/g, '').slice(0, 48);
  const amount = Math.trunc(Number(req.body?.amount));
  const purchaseDate = String(req.body?.purchaseDate || new Date().toISOString().slice(0, 10)).trim();

  if (!allowedMalls.has(mallId)) return res.status(400).json({ error: 'Pilih mall yang valid.' });
  if (tenant.length < 2) return res.status(400).json({ error: 'Pilih atau masukkan nama tenant tempat belanja.' });
  if (receiptKeyClean.length < 4) return res.status(400).json({ error: 'Nomor struk / invoice minimal 4 karakter.' });
  if (!Number.isFinite(amount) || amount < 50000 || amount > 100000000) {
    return res.status(400).json({ error: 'Nominal struk minimal Rp 50.000 dan maksimal Rp 100.000.000.' });
  }

  try {
    const docId = `${mallId}_${receiptKeyClean}`;
    const receiptRef = adminDb.collection('mall_receipts').doc(docId);
    const memberRef = adminDb.collection('members').doc(req.user.uid);
    const pointsEarned = Math.max(5, Math.floor(amount / 10000));

    const result = await adminDb.runTransaction(async (tx) => {
      const [rSnap, mSnap] = await Promise.all([tx.get(receiptRef), tx.get(memberRef)]);
      if (rSnap.exists) {
        const err = new Error('Nomor struk ini sudah pernah diklaim menjadi poin Basko Privilege.');
        err.httpStatus = 409;
        throw err;
      }

      const nowIso = new Date().toISOString();
      const existingMember = mSnap.exists ? mSnap.data() : null;
      const prevPoints = existingMember ? Number(existingMember.points) || 250 : 250;
      const prevSpend = existingMember ? Number(existingMember.totalSpend) || 0 : 0;
      const prevNights = existingMember ? Number(existingMember.totalNights) || 0 : 0;
      const memberCode = existingMember?.code || makeMemberCode(req.user.uid, '');

      const receiptDoc = {
        ownerId: req.user.uid,
        ownerEmail: req.user.email || '',
        mallId,
        mallName: mallId === 'basko-city-mall' ? 'Basko City Mall' : 'Basko Grand Mall',
        tenant,
        receiptNumber: receiptKeyClean,
        amount,
        purchaseDate,
        pointsEarned,
        status: 'credited',
        createdAt: nowIso
      };

      const nextSpend = prevSpend + amount;
      const updatedMember = {
        uid: req.user.uid,
        active: true,
        name: existingMember?.name || req.user.name || 'Member Basko',
        email: existingMember?.email || req.user.email || '',
        whatsapp: existingMember?.whatsapp || '',
        code: memberCode,
        referralCode: existingMember?.referralCode || `BASKO-${memberCode.slice(-4)}`,
        tier: computeMemberTier(prevNights, nextSpend),
        points: prevPoints + pointsEarned,
        totalNights: prevNights,
        totalSpend: nextSpend,
        bookingsCount: Number(existingMember?.bookingsCount) || 0,
        rsvpResort: Boolean(existingMember?.rsvpResort),
        joinedAt: existingMember?.joinedAt || nowIso,
        updatedAt: nowIso
      };

      tx.set(receiptRef, receiptDoc);
      tx.set(memberRef, updatedMember, { merge: true });
      return { receipt: { id: docId, ...receiptDoc }, pointsEarned, member: updatedMember };
    });

    return res.status(201).json(result);
  } catch (err) {
    return res.status(err?.httpStatus || 500).json({ error: err?.message || 'Gagal mengklaim poin struk belanja.' });
  }
});

// =========================================================================
// MALL ATRIUM EVENTS CALENDAR (PUBLIC READ + ADMIN CMS CRUD IN FIRESTORE)
// =========================================================================
let mallEventsChecked = false;

async function ensureMallEventsSeeded() {
  if (!adminDb || mallEventsChecked) return;
  try {
    const snap = await adminDb.collection('mall_events').limit(1).get();
    if (snap.empty) {
      const batch = adminDb.batch();
      const nowIso = new Date().toISOString();
      for (const item of SEED_MALL_EVENTS) {
        batch.set(adminDb.collection('mall_events').doc(item.id), {
          ...item,
          createdAt: nowIso,
          updatedAt: nowIso
        });
      }
      await batch.commit();
      console.log(`Seeded ${SEED_MALL_EVENTS.length} mall events into Firestore.`);
    }
    mallEventsChecked = true;
  } catch (err) {
    console.warn('Mall events seed check skipped:', err?.message || err);
  }
}

function sanitizeMallEventPayload(body = {}, isPartial = false) {
  const allowedMalls = new Set(['basko-city-mall', 'basko-grand-mall']);
  const out = {};
  if (!isPartial || body.mallId !== undefined) {
    const mallId = String(body.mallId || '').trim();
    if (!allowedMalls.has(mallId)) return { error: 'Pilih mall yang valid (Basko City Mall / Basko Grand Mall).' };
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
  if (body.startIso !== undefined) out.startIso = String(body.startIso || '').trim().slice(0, 40);
  if (body.endIso !== undefined) out.endIso = String(body.endIso || '').trim().slice(0, 40);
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
  if (!adminDb) {
    const fallback = SEED_MALL_EVENTS.filter((e) => e.active && (!mallFilter || e.mallId === mallFilter));
    return res.json({ events: fallback, source: 'fallback' });
  }
  try {
    await ensureMallEventsSeeded();
    const snap = await adminDb.collection('mall_events').get();
    let events = snap.empty ? SEED_MALL_EVENTS : snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    events = events
      .filter((e) => e.active !== false && (!mallFilter || e.mallId === mallFilter))
      .sort((a, b) => (Number(a.sortOrder ?? 99) - Number(b.sortOrder ?? 99)) || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    return res.json({ events, source: 'firestore' });
  } catch {
    const fallback = SEED_MALL_EVENTS.filter((e) => e.active && (!mallFilter || e.mallId === mallFilter));
    return res.json({ events: fallback, source: 'fallback' });
  }
});

// =========================================================================
// BASKO PADANG OPERATIONS & FRONT-OFFICE ADMIN DASHBOARD API (`/api/admin/*`)
// =========================================================================
app.get('/api/admin/overview', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  try {
    await Promise.all([syncCatalogToFirestore(), ensureMallPromosSeeded(), ensureMallEventsSeeded()]);
    const [bookingsSnap, paymentsSnap, pmsSnap, checkinsSnap, padelSnap, membersSnap, inquiriesSnap, roomsSnap, vouchersSnap, mallPromosSnap, mallEventsSnap, receiptsSnap, shuttleSnap, waitlistSnap] = await Promise.all([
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
      adminDb.collection('padel_waitlist').get()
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
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.claimedAt || b.createdAt || '').localeCompare(a.claimedAt || a.createdAt || ''));

    const mallReceipts = receiptsSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const shuttleReservations = shuttleSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const rooms = roomsSnap.empty ? SEED_ROOMS : roomsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    const mallPromos = (mallPromosSnap.empty ? SEED_MALL_PROMOS : mallPromosSnap.docs.map((d) => ({ id: d.id, ...d.data() })))
      .sort((a, b) => (Number(a.sortOrder ?? 99) - Number(b.sortOrder ?? 99)) || (b.updatedAt || '').localeCompare(a.updatedAt || ''));

    const mallEvents = (mallEventsSnap.empty ? SEED_MALL_EVENTS : mallEventsSnap.docs.map((d) => ({ id: d.id, ...d.data() })))
      .sort((a, b) => (Number(a.sortOrder ?? 99) - Number(b.sortOrder ?? 99)) || (b.updatedAt || '').localeCompare(a.updatedAt || ''));

    let confirmedCount = 0;
    let cancelledCount = 0;
    let paidRevenue = 0;
    let pendingRevenue = 0;
    let payAtHotelRevenue = 0;

    for (const b of bookings) {
      if (b.status === 'cancelled') {
        cancelledCount += 1;
        continue;
      }
      confirmedCount += 1;
      const st = b.payment?.status || (b.paymentMethod === 'pay_at_hotel' ? 'pay_at_hotel' : 'pending');
      if (st === 'paid') paidRevenue += Number(b.totalPrice) || 0;
      else if (st === 'pay_at_hotel') payAtHotelRevenue += Number(b.totalPrice) || 0;
      else pendingRevenue += Number(b.totalPrice) || 0;
    }

    const activePadel = padelBookings.filter((p) => p.status === 'confirmed');
    const padelRevenue = activePadel.reduce((sum, p) => sum + (Number(p.totalPrice) || 0), 0);
    const activeReceipts = mallReceipts.filter((r) => r.status !== 'revoked');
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
        totalPointsIssued: members.reduce((sum, m) => sum + (Number(m.points) || 0), 0),
        inquiriesCount: inquiries.length,
        vouchersClaimedCount: vouchersSnap.size,
        preCheckInsCount: checkinsSnap.size,
        mallPromosCount: mallPromos.length,
        mallEventsCount: mallEvents.length,
        mallReceiptsCount: activeReceipts.length,
        mallReceiptsVolume,
        shuttleBookingsCount: activeShuttles.length
      },
      bookings,
      padelBookings,
      padelWaitlist,
      members,
      inquiries,
      rooms,
      promos: PROMO_CODES,
      mallPromos,
      mallEvents,
      mallReceipts,
      vouchers,
      shuttleReservations,
      logoPresets: TENANT_LOGO_PRESETS
    });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal memuat dashboard operasional.' });
  }
});

// Admin Front Office: Mark Booking as Settled / Paid (with PMS sync)
app.post('/api/admin/bookings/:id/mark-paid', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const bookingId = String(req.params.id || '').trim();
  try {
    const bookingRef = adminDb.collection('bookings').doc(bookingId);
    const payRef = adminDb.collection('payments').doc(bookingId);
    const [bSnap, pSnap] = await Promise.all([bookingRef.get(), payRef.get()]);
    if (!bSnap.exists) return res.status(404).json({ error: 'Reservasi tidak ditemukan.' });
    const booking = { id: bSnap.id, ...bSnap.data() };
    const nowIso = new Date().toISOString();
    const existingPay = pSnap.exists ? pSnap.data() : null;
    const updatedPayment = {
      paymentId: bookingId,
      bookingId,
      bookingCode: booking.bookingCode,
      ownerId: booking.ownerId,
      provider: existingPay?.provider || 'front_office_manual',
      sandboxMode: Boolean(existingPay?.sandboxMode),
      channelId: existingPay?.channelId || booking.paymentMethod || 'pay_at_hotel',
      channelLabel: existingPay?.channelLabel || 'Lunas Front Office',
      amount: booking.totalPrice,
      currency: 'IDR',
      reference: existingPay?.reference || `FO-PAID-${booking.bookingCode}`,
      ...existingPay,
      status: 'paid',
      paidAt: existingPay?.paidAt || nowIso,
      verifiedBy: req.user?.email || 'admin-api',
      updatedAt: nowIso
    };
    await payRef.set(updatedPayment, { merge: true });
    const pmsSync = await syncBookingToPms(booking, updatedPayment, 'payment.settled');
    return res.json({ payment: updatedPayment, pmsSync });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal menandai lunas.' });
  }
});

// Admin Front Office: Cancel Booking & release inventory
app.post('/api/admin/bookings/:id/cancel', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const bookingId = String(req.params.id || '').trim();
  try {
    const bookingRef = adminDb.collection('bookings').doc(bookingId);
    const payRef = adminDb.collection('payments').doc(bookingId);
    const [bSnap, pSnap] = await Promise.all([bookingRef.get(), payRef.get()]);
    if (!bSnap.exists) return res.status(404).json({ error: 'Reservasi tidak ditemukan.' });
    const booking = { id: bSnap.id, ...bSnap.data(), status: 'cancelled' };
    await bookingRef.update({ status: 'cancelled' });
    let updatedPay = pSnap.exists ? pSnap.data() : null;
    if (updatedPay && updatedPay.status !== 'paid') {
      updatedPay = { ...updatedPay, status: 'cancelled', updatedAt: new Date().toISOString() };
      await payRef.set(updatedPay, { merge: true });
    }
    await syncBookingToPms(booking, updatedPay, 'reservation.cancelled');
    return res.json({ booking, payment: updatedPay });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal membatalkan reservasi.' });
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
    updates.memberPrice = Math.round(bp * 0.88);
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
    return res.status(500).json({ error: err?.message || 'Gagal memperbarui kuota kamar.' });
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
    return res.status(500).json({ error: err?.message || 'Gagal mengubah status inquiry.' });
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
    return res.status(500).json({ error: err?.message || 'Gagal menambah promo mall.' });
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
      updatedBy: req.user?.email || 'admin-api',
      updatedAt: new Date().toISOString()
    };
    await ref.set(updates, { merge: true });
    return res.json({ promo: { id: snap.id, ...snap.data(), ...updates } });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal memperbarui promo mall.' });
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
    return res.status(500).json({ error: err?.message || 'Gagal menghapus promo mall.' });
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
    return res.status(500).json({ error: err?.message || 'Gagal menambah event atrium.' });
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
    const updates = { ...parsed.data, updatedBy: req.user?.email || 'admin-api', updatedAt: new Date().toISOString() };
    await ref.set(updates, { merge: true });
    return res.json({ event: { id: snap.id, ...snap.data(), ...updates } });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal memperbarui event.' });
  }
});

app.delete('/api/admin/mall-events/:id', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const id = String(req.params.id || '').trim();
  try {
    await ensureMallEventsSeeded();
    const ref = adminDb.collection('mall_events').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Event tidak ditemukan.' });
    await ref.delete();
    return res.json({ deleted: true, id });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal menghapus event.' });
  }
});

// Admin Mall Receipt Fraud Audit: Revoke Claimed Receipt & Atomically Revert Member Points
app.post('/api/admin/receipts/:id/revoke', requireAdmin, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const id = String(req.params.id || '').trim();
  const reason = String(req.body?.reason || 'Dibatalkan oleh verifikasi staf mall').trim().slice(0, 200);
  if (!id) return res.status(400).json({ error: 'ID struk tidak valid.' });

  try {
    const receiptRef = adminDb.collection('mall_receipts').doc(id);
    const result = await adminDb.runTransaction(async (tx) => {
      const rSnap = await tx.get(receiptRef);
      if (!rSnap.exists) {
        const err = new Error('Data struk belanja tidak ditemukan.');
        err.httpStatus = 404;
        throw err;
      }
      const receipt = rSnap.data();
      if (receipt.status === 'revoked') {
        const err = new Error('Struk ini sudah pernah dibatalkan sebelumnya.');
        err.httpStatus = 409;
        throw err;
      }

      const nowIso = new Date().toISOString();
      let updatedMember = null;
      if (receipt.ownerId) {
        const memberRef = adminDb.collection('members').doc(receipt.ownerId);
        const mSnap = await tx.get(memberRef);
        if (mSnap.exists) {
          const m = mSnap.data();
          const nextPoints = Math.max(0, (Number(m.points) || 0) - (Number(receipt.pointsEarned) || 0));
          const nextSpend = Math.max(0, (Number(m.totalSpend) || 0) - (Number(receipt.amount) || 0));
          const totalNights = Number(m.totalNights) || 0;
          updatedMember = {
            ...m,
            points: nextPoints,
            totalSpend: nextSpend,
            tier: computeMemberTier(totalNights, nextSpend),
            updatedAt: nowIso
          };
          tx.set(memberRef, updatedMember, { merge: true });
        }
      }

      const updatedReceipt = {
        ...receipt,
        status: 'revoked',
        revokeReason: reason,
        revokedBy: req.user?.email || 'admin-api',
        revokedAt: nowIso,
        updatedAt: nowIso
      };
      tx.set(receiptRef, updatedReceipt, { merge: true });
      return { receipt: { id, ...updatedReceipt }, member: updatedMember };
    });

    return res.json(result);
  } catch (err) {
    return res.status(err?.httpStatus || 500).json({ error: err?.message || 'Gagal membatalkan poin struk.' });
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
    res.setHeader('Content-Disposition', `attachment; filename="basko-padang-${dataset}-${new Date().toISOString().slice(0, 10)}.csv"`);
    return res.send(csvLines.join('\n'));
  } catch (err) {
    return res.status(500).json({ error: err?.message || `Gagal mengekspor data ${dataset}.` });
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
          status: b.status,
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
      const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="basko-padang-bookings.csv"');
      return res.send(csv);
    }
    return res.json({ count: rows.length, bookings: rows });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal mengekspor data booking.' });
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
    if (booking.status === 'cancelled') {
      return res.status(409).json({ error: 'Reservasi yang sudah dibatalkan tidak dapat Pre-Check-In.' });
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
    return res.status(500).json({ error: err?.message || 'Gagal menyimpan Digital Pre-Check-In.' });
  }
});

// Basko Malls O2O Promo Voucher Wallet (`GET /api/vouchers/mine`, `POST /api/vouchers/claim`)
app.get('/api/vouchers/mine', requireAuth, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  try {
    const snap = await adminDb.collection('vouchers').where('ownerId', '==', req.user.uid).get();
    const vouchers = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.claimedAt || '').localeCompare(a.claimedAt || ''));
    return res.json({ vouchers });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal memuat voucher mall.' });
  }
});

app.post('/api/vouchers/claim', requireAuth, async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Database unavailable' });
  const mallId = String(req.body?.mallId || '').trim();
  const mallName = String(req.body?.mallName || '').trim().slice(0, 80);
  const title = String(req.body?.title || '').trim().slice(0, 120);
  const tenant = String(req.body?.tenant || '').trim().slice(0, 80);
  const period = String(req.body?.period || '').trim().slice(0, 80);

  if (!['basko-city-mall', 'basko-grand-mall'].includes(mallId) || title.length < 3) {
    return res.status(400).json({ error: 'Data promo mall tidak valid.' });
  }

  try {
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 42);
    const docId = `${req.user.uid}_${mallId}_${slug}`;
    const ref = adminDb.collection('vouchers').doc(docId);
    const existing = await ref.get();
    if (existing.exists) {
      return res.json({ voucher: { id: existing.id, ...existing.data() }, alreadyClaimed: true });
    }
    const prefix = mallId === 'basko-city-mall' ? 'BCM' : 'BGM';
    const uidTail = String(req.user.uid || 'BSK').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(-3).padStart(3, '8');
    const titleHash = String(title.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 900 + 100, 137));
    const voucherCode = `VCH-${prefix}-${uidTail}${titleHash.slice(-2)}`;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const voucherDoc = {
      voucherCode,
      ownerId: req.user.uid,
      ownerEmail: req.user.email || '',
      mallId,
      mallName: mallName || (mallId === 'basko-city-mall' ? 'Basko City Mall Padang' : 'Basko Grand Mall Padang'),
      title,
      tenant,
      period,
      expiresAt,
      status: 'active',
      claimedAt: now.toISOString()
    };
    await ref.set(voucherDoc);
    return res.status(201).json({ voucher: { id: docId, ...voucherDoc }, alreadyClaimed: false });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal mengklaim voucher mall.' });
  }
});

// Authenticated user dashboard: bookings (joined with live payments & preCheckIn) + padelBookings + vouchers + inquiries + membership
app.get('/api/my-bookings', requireAuth, async (req, res) => {
  if (!adminDb) {
    return res.status(503).json({ error: 'Database unavailable' });
  }
  try {
    const [bookingsSnap, paymentsSnap, checkinsSnap, padelSnap, vouchersSnap, inquiriesSnap, shuttleSnap, memberSnap] = await Promise.all([
      adminDb.collection('bookings').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('payments').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('checkins').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('padel_bookings').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('vouchers').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('inquiries').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('shuttle_reservations').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('members').doc(req.user.uid).get()
    ]);
    const payMap = new Map(paymentsSnap.docs.map((d) => [d.id, d.data()]));
    const checkinMap = new Map(checkinsSnap.docs.map((d) => [d.id, d.data()]));
    const bookings = bookingsSnap.docs
      .map((doc) => ({
        id: doc.id,
        ...doc.data(),
        payment: payMap.get(doc.id) || null,
        preCheckIn: checkinMap.get(doc.id) || null
      }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const padelBookings = padelSnap.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .filter((p) => !p.parentSlotId)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const vouchers = vouchersSnap.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => (b.claimedAt || '').localeCompare(a.claimedAt || ''));
    const inquiries = inquiriesSnap.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const shuttleReservations = shuttleSnap.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const member = memberSnap.exists ? memberSnap.data() : null;
    return res.json({ bookings, padelBookings, vouchers, inquiries, shuttleReservations, member });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Failed to load bookings' });
  }
});

// Persistent Basko Privilege Membership (Firestore `members/{uid}`)
app.get('/api/membership/me', requireAuth, async (req, res) => {
  if (!adminDb) {
    return res.status(503).json({ error: 'Database unavailable' });
  }
  try {
    const docSnap = await adminDb.collection('members').doc(req.user.uid).get();
    if (!docSnap.exists) {
      const code = makeMemberCode(req.user.uid);
      return res.json({
        member: {
          uid: req.user.uid,
          active: false,
          name: req.user.name || '',
          email: req.user.email || '',
          whatsapp: '',
          code,
          referralCode: `BASKO-${code.slice(-4)}`,
          tier: 'Classic',
          points: 250,
          totalNights: 0,
          totalSpend: 0,
          bookingsCount: 0,
          rsvpResort: false
        }
      });
    }
    return res.json({ member: docSnap.data() });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal memuat profil member.' });
  }
});

app.post('/api/membership/register', requireAuth, async (req, res) => {
  if (!adminDb) {
    return res.status(503).json({ error: 'Database unavailable' });
  }
  const { name, whatsapp = '', rsvpResort, referredBy = '' } = req.body || {};
  const cleanName = String(name || req.user.name || 'Member Basko').trim().slice(0, 120);
  const cleanWa = String(whatsapp || '').trim().slice(0, 32);
  const cleanRef = String(referredBy || '').trim().toUpperCase().slice(0, 24);

  try {
    const memberRef = adminDb.collection('members').doc(req.user.uid);
    const saved = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(memberRef);
      const existing = snap.exists ? snap.data() : null;
      const nowIso = new Date().toISOString();
      const code = existing?.code || makeMemberCode(req.user.uid, cleanWa);
      const myRefCode = existing?.referralCode || `BASKO-${code.slice(-4)}`;

      // Award +250 referral bonus once on initial activation if valid non-self referral code supplied
      const eligibleRefBonus =
        !existing?.active && cleanRef && cleanRef.startsWith('BASKO-') && cleanRef !== myRefCode ? 250 : 0;

      const totalNights = Number(existing?.totalNights) || 0;
      const totalSpend = Number(existing?.totalSpend) || 0;
      const memberDoc = {
        uid: req.user.uid,
        active: true,
        name: cleanName || existing?.name || 'Member Basko',
        email: req.user.email || existing?.email || '',
        whatsapp: cleanWa || existing?.whatsapp || '',
        code,
        referralCode: myRefCode,
        referredBy: existing?.referredBy || (eligibleRefBonus ? cleanRef : ''),
        tier: computeMemberTier(totalNights, totalSpend),
        points: (existing ? Number(existing.points) || 250 : 250) + eligibleRefBonus,
        totalNights,
        totalSpend,
        bookingsCount: Number(existing?.bookingsCount) || 0,
        rsvpResort: typeof rsvpResort === 'boolean' ? rsvpResort : Boolean(existing?.rsvpResort),
        joinedAt: existing?.joinedAt || nowIso,
        updatedAt: nowIso
      };
      tx.set(memberRef, memberDoc, { merge: true });
      return { member: memberDoc, referralBonusAwarded: eligibleRefBonus };
    });
    return res.status(201).json(saved);
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Gagal menyimpan kartu member.' });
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
    return res.status(500).json({ error: err?.message || 'Gagal mengirim permintaan.' });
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
    return res.status(500).json({ error: err?.message || 'Gagal menghapus permintaan.' });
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

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getRequestOrigin(req) {
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const hostHeader = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!hostHeader || hostHeader.startsWith('127.0.0.1') || hostHeader.startsWith('localhost')) {
    return SITE_ORIGIN;
  }
  return `${proto}://${hostHeader}`;
}

app.get('/robots.txt', (req, res) => {
  const origin = getRequestOrigin(req);
  res.type('text/plain').send(
    `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\n\nSitemap: ${origin}/sitemap.xml\n`
  );
});

app.get('/sitemap.xml', (req, res) => {
  const origin = getRequestOrigin(req);
  const today = new Date().toISOString().slice(0, 10);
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
  const origin = getRequestOrigin(req);
  const routePath = normalizePathname(req.path);
  const meta = SEO_ROUTES[routePath] || SEO_ROUTES['/'];
  const canonicalUrl = `${origin}${routePath === '/' ? '' : routePath}`;
  const ogImage = `${origin}${meta.image}`;
  const jsonLdScripts = meta.noindex
    ? ''
    : buildJsonLd(routePath, origin)
        .map((schema) => `<script type="application/ld+json">${JSON.stringify(schema)}</script>`)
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
    jsonLdScripts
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

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`Basko Padang server listening at http://localhost:${port}`);
  syncCatalogToFirestore();
});
