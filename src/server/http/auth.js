// Pemeriksaan siapa yang meminta: tamu, member, atau petugas.
import crypto from 'node:crypto';
import { DEMO_ADMIN_EMAIL } from '../backend.js';

export function secretMatches(given, expected) {
  const digest = (v) => crypto.createHash('sha256').update(String(v)).digest();
  return Boolean(given && expected) && crypto.timingSafeEqual(digest(given), digest(expected));
}

export function createAuth({ adminDb, adminAuth, isDemo }) {
  function requireDb(_req, res, next) {
    if (!adminDb) return res.status(503).json({ error: 'Layanan sedang tidak tersedia. Coba lagi beberapa saat.' });
    return next();
  }

  // Dipakai halaman yang boleh dibuka tanpa masuk, tetapi menampilkan harga member bila sudah masuk.
  async function optionalAuth(req, _res, next) {
    const header = req.headers.authorization || '';
    if (adminAuth && header.startsWith('Bearer ')) {
      req.user = await adminAuth.verifyIdToken(header.slice(7).trim()).catch(() => null);
    }
    next();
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

  // Daftar admin hanya dari pengaturan server ADMIN_EMAILS (pisahkan dengan koma). Kosong = tidak ada admin.
  function getAllowedAdminEmails() {
    const raw = isDemo ? DEMO_ADMIN_EMAIL : process.env.ADMIN_EMAILS || '';
    return new Set(raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  }

  async function requireAdmin(req, res, next) {
    // Support automated PMS/ERP API Key if configured
    if (secretMatches(req.headers['x-admin-api-key'], process.env.ADMIN_API_KEY)) {
      req.isAdminApiKey = true;
      return next();
    }

    // Otherwise verify Firebase Google Sign-In ID Token against Admin Email Allowlist
    if (!adminAuth) {
      return res.status(503).json({ error: 'Authentication service unavailable' });
    }
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Login akun Admin Basko diperlukan.' });
    }
    try {
      const idToken = authHeader.slice(7).trim();
      const decoded = await adminAuth.verifyIdToken(idToken);
      const email = String(decoded.email || '').trim().toLowerCase();
      if (!email || decoded.email_verified !== true || !getAllowedAdminEmails().has(email)) {
        return res.status(403).json({ error: 'Akses khusus staf & manajemen Basko Padang.' });
      }
      req.user = decoded;
      return next();
    } catch {
      return res.status(401).json({ error: 'Sesi admin tidak valid atau kedaluwarsa.' });
    }
  }

  return { requireDb, optionalAuth, requireAuth, requireAdmin };
}
