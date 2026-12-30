// Kursi shuttle gratis hotel dan mal.
import { addDays, wibDate } from '../../lib/wib.js';
import { FREE_SHUTTLE_INFO, FREE_SHUTTLE_CAPACITY } from '../../data/shuttleSchedule.js';
import { parseIsoDateUTC, generateShuttleCode } from '../bookingService.js';
import { HttpError, sendError } from '../errors.js';

export function registerShuttleRoutes(app, ctx) {
  const { adminDb, requireAuth, requireAdmin } = ctx;

  // BASKO FREE SHUTTLE SEAT RESERVATION (HOTEL / BGM <-> BASKO CITY MALL)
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
}
