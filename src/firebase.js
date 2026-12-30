import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

// Server menyisipkan penanda ini hanya di mode demo. Situs asli menolak token demo.
export const IS_DEMO = typeof window !== 'undefined' && window.__BASKO_DEMO__ === true;
export const DEMO_USERS = [
  { id: 'tamu-a', label: 'Tamu A' },
  { id: 'tamu-b', label: 'Tamu B' },
  { id: 'admin', label: 'Admin' }
];

const DEMO_KEY = 'basko_demo_user';
const demoListeners = new Set();

function demoUser(id) {
  const known = DEMO_USERS.find((u) => u.id === id);
  if (!known) return null;
  return { uid: `demo-${id}`, displayName: `Demo ${known.label}`, email: `${id}@example.test`, getIdToken: async () => `demo:${id}` };
}

// Data tidak pernah dibaca langsung dari Firestore; semuanya lewat API server.
export const auth = IS_DEMO
  ? { currentUser: demoUser(sessionStorage.getItem(DEMO_KEY)) }
  : getAuth(initializeApp(firebaseConfig));

export function signInDemo(id) {
  auth.currentUser = demoUser(id);
  if (auth.currentUser) sessionStorage.setItem(DEMO_KEY, id);
  else sessionStorage.removeItem(DEMO_KEY);
  demoListeners.forEach((listener) => listener(auth.currentUser));
  return auth.currentUser;
}

export function onUserChanged(callback) {
  if (!IS_DEMO) return onAuthStateChanged(auth, callback);
  demoListeners.add(callback);
  callback(auth.currentUser);
  return () => demoListeners.delete(callback);
}

export function getStandaloneUrl() {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') url.hostname = 'localhost';
  return url.toString();
}

export function isEmbeddedPreview() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function signInWithGoogle() {
  if (IS_DEMO) return signInDemo('tamu-a');
  if (window.location.hostname === '127.0.0.1') {
    window.location.replace(getStandaloneUrl());
    return null;
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

const POPUP_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/unauthorized-domain'
]);

// Masuk bila perlu. Kegagalan diberi pesan yang siap tampil; popupBlocked = tawarkan buka tab baru.
export async function ensureSignedIn() {
  if (auth.currentUser) return auth.currentUser;
  try {
    return await signInWithGoogle();
  } catch (cause) {
    const popupBlocked = isEmbeddedPreview() || POPUP_CODES.has(cause?.code);
    const err = new Error(
      popupBlocked
        ? 'Jendela masuk Google tertutup atau diblokir. Coba lagi, atau buka halaman ini di tab baru.'
        : 'Gagal masuk dengan Google. Silakan coba lagi.'
    );
    err.popupBlocked = popupBlocked;
    throw err;
  }
}

export async function signOutUser() {
  if (IS_DEMO) signInDemo(null);
  else await signOut(auth);
}
