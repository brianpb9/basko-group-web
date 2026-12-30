// Katalog kamar, tenant, promo, dan event: isi awal serta aturan apa yang boleh tampil ke umum.
import {
  SEED_ROOMS,
  SEED_TENANTS,
  SEED_MALL_PROMOS,
  SEED_MALL_EVENTS,
  INACTIVE_TENANT_IDS,
  LEGACY_SAMPLE_PROMO_IDS,
  LEGACY_SAMPLE_EVENT_IDS
} from '../data/seedData.js';
import { memberNightlyRate } from '../data/membership.js';
import { isBookableProperty } from './bookingFlow.js';
import { createCache } from './cache.js';

const PUBLIC_CACHE_MS = 30 * 1000;

export function publicRooms(rooms) {
  return rooms
    .filter((r) => isBookableProperty(r.propertyId))
    .map((r) => ({ ...r, memberPrice: memberNightlyRate(r.basePrice, 'Classic') }));
}

export const publicTenants = (tenants) => tenants.filter((t) => t.active !== false && !INACTIVE_TENANT_IDS.has(t.id));

// Contoh lama yang belum pernah diedit admin disembunyikan dari publik.
export const isUntouchedSample = (doc, legacyIds) => legacyIds.has(doc.id) && doc.createdAt === doc.updatedAt;

// Contoh tetap contoh sampai judulnya diganti; sekadar menyalakan/mematikan tidak menjadikannya promo asli.
export const keepsSample = (doc, legacyIds, changes) =>
  (Boolean(doc.sample) || isUntouchedSample(doc, legacyIds)) && (changes.title === undefined || changes.title === doc.title);

export function createCatalogStore({ adminDb, isDemo }) {
  let catalogSynced = false;
  const publicCache = createCache(PUBLIC_CACHE_MS);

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

  const isPublicPromo = (p) => p.active !== false && (isDemo || !p.sample) && !isUntouchedSample(p, LEGACY_SAMPLE_PROMO_IDS);

  const isPublicEvent = (e) => e.active !== false && (isDemo || !e.sample) && !isUntouchedSample(e, LEGACY_SAMPLE_EVENT_IDS);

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

  return { publicCache, syncCatalogToFirestore, isPublicPromo, isPublicEvent, ensureMallPromosSeeded, ensureMallEventsSeeded };
}
