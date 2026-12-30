// Memasang website sebagai aplikasi di layar utama HP.
import { useSyncExternalStore } from 'react';

let prompt = null;
let installed = false;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

export function installMode({ standalone, hasPrompt, userAgent = '', touchPoints = 0 }) {
  if (standalone) return 'none';
  if (hasPrompt) return 'prompt';
  // iPad baru mengaku sebagai Mac, bedanya layar sentuh.
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);
  return ios ? 'ios' : 'none';
}

const isStandalone = () => installed || window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

export function setupInstall() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    prompt = e;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    prompt = null;
    emit();
  });
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
}

export async function askInstall() {
  const e = prompt;
  if (!e) return;
  prompt = null; // Browser hanya mengizinkan satu kali pakai.
  await e.prompt();
  emit();
}

const mode = () => installMode({ standalone: isStandalone(), hasPrompt: Boolean(prompt), userAgent: navigator.userAgent, touchPoints: navigator.maxTouchPoints });
const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const useInstallMode = () => useSyncExternalStore(subscribe, mode);
