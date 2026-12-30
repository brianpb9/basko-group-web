// Data umum tanpa masuk: kesehatan server, kamar, tenant, sisa kamar, dan kode promo.
import { SEED_ROOMS, SEED_TENANTS } from '../../data/seedData.js';
import { calcExactNights, PROMO_CODES, evaluatePromoCode } from '../bookingService.js';
import { bookedUnitsAtPeak, bookingsFrom, roomUnits } from '../bookingFlow.js';
import { docsOf } from '../http/helpers.js';
import { publicRooms, publicTenants } from '../catalogStore.js';

export function registerCatalogRoutes(app, ctx) {
  const { adminDb, mode, requireDb, syncCatalogToFirestore } = ctx;

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'basko-padang-web', mode: mode, databaseReady: Boolean(adminDb) });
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
}
