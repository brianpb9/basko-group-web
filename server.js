import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp as initializeAdminApp, getApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { SEED_ROOMS, SEED_TENANTS } from './src/data/seedData.js';
import { SEO_ROUTES, SITE_ORIGIN, normalizePathname, buildJsonLd } from './src/data/seoRoutes.js';
import {
  calcExactNights,
  datesOverlap,
  generateBookingCode,
  computeMemberTier,
  makeMemberCode,
  computeAuthoritativeQuote,
  validateGuestPayload,
  validateInquiryPayload,
  findRoomById
} from './src/server/bookingService.js';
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

const app = express();
app.use(express.json({ limit: '256kb' }));
app.use(express.urlencoded({ extended: true, limit: '256kb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'basko-padang-web',
    firestoreReady: Boolean(adminDb),
    authReady: Boolean(adminAuth),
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

// Server-authoritative booking price quote
app.post('/api/bookings/quote', async (req, res) => {
  const { roomId, ratePlan = 'breakfast', checkIn, checkOut, roomsCount = 1, addons = [] } = req.body || {};
  let room = findRoomById(roomId);
  if (adminDb && roomId) {
    try {
      const snap = await adminDb.collection('rooms').doc(String(roomId)).get();
      if (snap.exists) room = { id: snap.id, ...snap.data() };
    } catch {
      // use seed fallback
    }
  }
  const quote = computeAuthoritativeQuote({ room, ratePlan, checkIn, checkOut, roomsCount, addonIds: addons });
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
      const quote = computeAuthoritativeQuote({ room, ratePlan, checkIn, checkOut, roomsCount, addonIds: addons });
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

// Hotel PMS / Accounting Export Endpoint (`GET /api/admin/bookings-export?format=json|csv`)
app.get('/api/admin/bookings-export', async (req, res) => {
  const configuredKey = process.env.ADMIN_API_KEY;
  if (!configuredKey) {
    return res.status(503).json({ error: 'ADMIN_API_KEY belum dikonfigurasi pada environment Cloud Run.' });
  }
  const providedKey = String(req.headers['x-admin-api-key'] || '');
  if (!providedKey || providedKey !== configuredKey) {
    return res.status(401).json({ error: 'Unauthorized admin API key' });
  }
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

// Authenticated user dashboard: bookings (joined with live payments) + inquiries + membership
app.get('/api/my-bookings', requireAuth, async (req, res) => {
  if (!adminDb) {
    return res.status(503).json({ error: 'Database unavailable' });
  }
  try {
    const [bookingsSnap, paymentsSnap, inquiriesSnap, memberSnap] = await Promise.all([
      adminDb.collection('bookings').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('payments').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('inquiries').where('ownerId', '==', req.user.uid).get(),
      adminDb.collection('members').doc(req.user.uid).get()
    ]);
    const payMap = new Map(paymentsSnap.docs.map((d) => [d.id, d.data()]));
    const bookings = bookingsSnap.docs
      .map((doc) => ({ id: doc.id, ...doc.data(), payment: payMap.get(doc.id) || null }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const inquiries = inquiriesSnap.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const member = memberSnap.exists ? memberSnap.data() : null;
    return res.json({ bookings, inquiries, member });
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
    `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`
  );
});

app.get('/sitemap.xml', (req, res) => {
  const origin = getRequestOrigin(req);
  const today = new Date().toISOString().slice(0, 10);
  const urls = Object.entries(SEO_ROUTES)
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
  const jsonLdScripts = buildJsonLd(routePath, origin)
    .map((schema) => `<script type="application/ld+json">${JSON.stringify(schema)}</script>`)
    .join('\n    ');

  const seoHead = [
    `<meta name="keywords" content="${escapeAttr(meta.keywords)}" />`,
    `<meta name="robots" content="index, follow, max-image-preview:large" />`,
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
