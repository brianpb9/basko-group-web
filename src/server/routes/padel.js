// Lapangan padel: jadwal, booking, ajakan main, dan daftar tunggu.
import { PADEL_MEMBER_DISCOUNT_PCT } from '../../data/membership.js';
import { addDays, wibDate } from '../../lib/wib.js';
import {
  parseIsoDateUTC,
  PADEL_COURTS,
  PADEL_HOURS,
  PADEL_ADDONS,
  LEGACY_SAMPLE_MATCH_IDS,
  getPadelHourPrice,
  computePadelQuote
} from '../bookingService.js';
import { HttpError, sendError } from '../errors.js';
import { bookPadel, cancelPadel, isPastSlot, markPadelRefunded, settlePadel } from '../padelFlow.js';
import { adminLabelOf, docsOf } from '../http/helpers.js';

// COURTSIDE-STYLE OPEN PLAY / CARI TEMAN MAIN PADEL (FIRESTORE)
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

export function registerPadelRoutes(app, ctx) {
  const { adminDb, requireDb, optionalAuth, requireAuth, requireAdmin } = ctx;

  // BPC PADEL PADANG (LT. 4 INDOOR FULL AC) REAL-TIME COURT SLOT BOOKING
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
}
