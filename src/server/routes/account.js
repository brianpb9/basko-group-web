// Halaman Pesanan Saya dan permintaan acara milik tamu.
import { validateInquiryPayload } from '../bookingService.js';
import { sendError } from '../errors.js';
import { canGuestCancel, effectiveStatus } from '../bookingFlow.js';
import { voucherStatus } from '../voucherFlow.js';
import { docsOf, newestFirst } from '../http/helpers.js';

const withVoucherStatus = (v) => ({ ...v, status: voucherStatus(v) });

export function registerAccountRoutes(app, ctx) {
  const { adminDb, requireAuth } = ctx;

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
}
