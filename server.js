import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp as initializeAdminApp, getApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { SEED_ROOMS, SEED_TENANTS } from './src/data/seedData.js';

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

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'basko-group-web', timestamp: new Date().toISOString() });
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

app.get('/api/my-bookings', requireAuth, async (req, res) => {
  if (!adminDb) {
    return res.status(503).json({ error: 'Database unavailable' });
  }
  try {
    const snap = await adminDb
      .collection('bookings')
      .where('ownerId', '==', req.user.uid)
      .get();
    const bookings = snap.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return res.json({ bookings });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Failed to load bookings' });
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

app.get('/{*splat}', (_req, res) => {
  const indexFile = path.join(distDir, 'index.html');
  if (fs.existsSync(indexFile)) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.sendFile(indexFile);
  } else {
    res.status(503).send('Application build not found. Run npm run build first.');
  }
});

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`Basko Group server listening at http://localhost:${port}`);
  syncCatalogToFirestore();
});
