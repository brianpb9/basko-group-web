// Titik masuk server: merangkai pengaturan, pagar keamanan, dan semua jalur API.
import compression from 'compression';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_ORIGIN } from './src/data/seoRoutes.js';
import { createBackend } from './src/server/backend.js';
import { HOLD_MS } from './src/server/bookingFlow.js';
import { createCatalogStore } from './src/server/catalogStore.js';
import { sendError } from './src/server/errors.js';
import { seedDemo } from './src/server/demoData.js';
import { createAuth } from './src/server/http/auth.js';
import { applyGuards } from './src/server/http/guards.js';
import { stopGracefully } from './src/server/http/shutdown.js';
import { createPmsSync } from './src/server/pmsOutbox.js';
import { registerAccountRoutes } from './src/server/routes/account.js';
import { registerAdminRoutes } from './src/server/routes/admin.js';
import { registerBookingsRoutes } from './src/server/routes/bookings.js';
import { registerCatalogRoutes } from './src/server/routes/catalog.js';
import { registerMallRoutes } from './src/server/routes/mall.js';
import { registerMembersRoutes } from './src/server/routes/members.js';
import { registerPadelRoutes } from './src/server/routes/padel.js';
import { registerPages } from './src/server/routes/pages.js';
import { registerPaymentsRoutes } from './src/server/routes/payments.js';
import { registerShuttleRoutes } from './src/server/routes/shuttle.js';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const firebaseConfig = JSON.parse(fs.readFileSync(path.join(rootDir, 'firebase-applet-config.json'), 'utf8'));

const backend = createBackend(firebaseConfig);
const isDemo = backend.mode === 'demo';
const core = {
  adminDb: backend.db,
  adminAuth: backend.auth,
  mode: backend.mode,
  isDemo,
  holdMs: isDemo && Number(process.env.DEMO_HOLD_MS) > 0 ? Number(process.env.DEMO_HOLD_MS) : HOLD_MS,
  publicBaseUrl: String(process.env.PUBLIC_BASE_URL || SITE_ORIGIN).replace(/\/$/, ''),
  distDir: path.join(rootDir, 'dist')
};
const catalog = createCatalogStore(core);
const ctx = { ...core, ...createAuth(core), ...catalog, syncBookingToPms: createPmsSync(core) };

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
applyGuards(app, ctx);

registerCatalogRoutes(app, ctx);
registerBookingsRoutes(app, ctx);
registerPaymentsRoutes(app, ctx);
registerPadelRoutes(app, ctx);
registerShuttleRoutes(app, ctx);
registerMembersRoutes(app, ctx);
registerMallRoutes(app, ctx);
registerAccountRoutes(app, ctx);
registerAdminRoutes(app, ctx);
registerPages(app, ctx); // terakhir: menangkap semua alamat yang bukan API

// JSON rusak atau kesalahan tak terduga dijawab singkat, rinciannya hanya di log.
app.use((err, _req, res, next) => {
  if (res.headersSent) return next(err);
  if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'Permintaan tidak bisa dibaca.' });
  return sendError(res, err, 'Terjadi gangguan di server.');
});

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

// Demo online kosong setiap kali server baru menyala, jadi diisi data contoh sebelum dibuka untuk pengunjung.
if (isDemo && process.env.DEMO_PASSWORD) await seedDemo(app, process.env.DEMO_PASSWORD);

const server = app.listen(port, host, () => {
  console.log(`Basko Lifestyle server listening at http://localhost:${server.address().port} (mode: ${backend.mode})`);
  catalog.syncCatalogToFirestore();
});
stopGracefully(server);
