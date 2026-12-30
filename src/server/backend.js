// Memilih sumber data: Firebase asli, demo di memori, atau tidak ada sama sekali.
//   Cloud Run (K_SERVICE)      -> Firebase asli
//   BASKO_DEMO=1               -> demo di memori, ditolak di produksi (aturannya di demoMode.js)
//   USE_LIVE_FIREBASE=1        -> Firebase asli dari laptop (sengaja harus eksplisit)
//   selain itu                 -> tanpa database, API tulis menjawab 503
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { isDemoAllowed } from './demoMode.js';
import { MemoryFirestore } from './memoryFirestore.js';

export const DEMO_ADMIN_EMAIL = 'admin@example.test';

function demoAuth() {
  return {
    async verifyIdToken(token) {
      const match = /^demo:([a-z0-9-]{1,40})$/.exec(String(token));
      if (!match) throw new Error('Token demo tidak valid');
      const id = match[1];
      return { uid: `demo-${id}`, name: `Demo ${id}`, email: `${id}@example.test`, email_verified: true };
    }
  };
}

export function createBackend(firebaseConfig, env = process.env) {
  if (env.BASKO_DEMO === '1') {
    if (!isDemoAllowed(env)) throw new Error('BASKO_DEMO tidak boleh dipakai di produksi.');
    return { mode: 'demo', db: new MemoryFirestore(), auth: demoAuth() };
  }
  if (!env.K_SERVICE && env.USE_LIVE_FIREBASE !== '1') {
    return { mode: 'offline', db: null, auth: null };
  }
  try {
    const app = getApps().length ? getApps()[0] : initializeApp({ projectId: firebaseConfig.projectId });
    return { mode: 'live', db: getFirestore(app, firebaseConfig.firestoreDatabaseId), auth: getAuth(app) };
  } catch (err) {
    console.error('Firebase Admin SDK gagal dimuat:', err?.message || err);
    return { mode: 'offline', db: null, auth: null };
  }
}
