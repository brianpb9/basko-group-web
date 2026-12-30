// Reservasi kamar: harga, pesan, batal, pre-check-in, dan catatan lunas oleh petugas.
import { resolvePaymentChannel, availableChannels, createGatewayPayment } from '../paymentGateway.js';
import { HttpError, sendError } from '../errors.js';
import { cancelBooking, createBooking, effectiveStatus, loadRoom, openPayment, quoteStay, settlePayment } from '../bookingFlow.js';
import { adminLabelOf } from '../http/helpers.js';

export function registerBookingsRoutes(app, ctx) {
  const { adminDb, holdMs, publicBaseUrl, requireDb, optionalAuth, requireAuth, requireAdmin, syncCatalogToFirestore, syncBookingToPms } = ctx;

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
}
