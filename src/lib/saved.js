// Kamar dan event yang disimpan tamu. Tersimpan di perangkat ini saja, tanpa perlu masuk.
import { useSyncExternalStore } from 'react';

const KEY = 'basko-tersimpan';
const MAX = 50;
const EMPTY = { rooms: [], events: [] };
const listeners = new Set();
let cache = null;

const ids = (list) => (Array.isArray(list) ? [...new Set(list.filter((id) => typeof id === 'string' && id))].slice(0, MAX) : []);

export function parseSaved(text) {
  try {
    const data = JSON.parse(text || 'null');
    return { rooms: ids(data?.rooms), events: ids(data?.events) };
  } catch {
    return EMPTY;
  }
}

// Yang baru disimpan tampil paling atas.
export function toggleId(list, id) {
  return list.includes(id) ? list.filter((x) => x !== id) : [id, ...list].slice(0, MAX);
}

function read() {
  if (!cache) {
    try { cache = parseSaved(localStorage.getItem(KEY)); } catch { cache = EMPTY; }
  }
  return cache;
}

function emit() {
  listeners.forEach((fn) => fn());
}

export function toggleSaved(kind, id) {
  cache = { ...read(), [kind]: toggleId(read()[kind], id) };
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* cukup untuk kunjungan ini */ }
  emit();
}

function subscribe(fn) {
  const sync = (e) => {
    if (e.key !== KEY && e.key !== null) return;
    cache = null;
    fn();
  };
  listeners.add(fn);
  window.addEventListener('storage', sync);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('storage', sync);
  };
}

export const useSaved = () => useSyncExternalStore(subscribe, read);
