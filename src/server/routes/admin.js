// Dashboard petugas: ringkasan, kuota kamar, permintaan, dan ekspor.
import { TENANT_LOGO_PRESETS, LEGACY_SAMPLE_PROMO_IDS, LEGACY_SAMPLE_EVENT_IDS } from '../../data/seedData.js';
import { memberNightlyRate } from '../../data/membership.js';
import { wibDate } from '../../lib/wib.js';
import { PROMO_CODES } from '../bookingService.js';
import { getGatewayConfig } from '../paymentGateway.js';
import { sendError } from '../errors.js';
import { effectiveStatus, isBookableProperty } from '../bookingFlow.js';
import { voucherStatus } from '../voucherFlow.js';
import { docsOf, newestFirst, byCmsOrder, csvSafeCell } from '../http/helpers.js';
import { isUntouchedSample } from '../catalogStore.js';

export function registerAdminRoutes(app, ctx) {
  const { adminDb, requireAdmin, syncCatalogToFirestore, ensureMallPromosSeeded, ensureMallEventsSeeded } = ctx;

  // BASKO PADANG OPERATIONS & FRONT-OFFICE ADMIN DASHBOARD API (`/api/admin/*`)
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
}
