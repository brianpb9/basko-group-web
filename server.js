import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp as initializeAdminApp, getApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { SEED_ROOMS, SEED_TENANTS } from './src/data/seedData.js';
import { SEO_ROUTES, SITE_ORIGIN, normalizePathname, buildJsonLd } from './src/data/seoRoutes.js';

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
