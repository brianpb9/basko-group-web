// Pilihan terang/gelap: ikut perangkat sampai tamu memilih sendiri.
const KEY = 'basko-theme';

export function currentTheme() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch { /* penyimpanan diblokir */ }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function saveTheme(theme) {
  try { localStorage.setItem(KEY, theme); } catch { /* cukup untuk kunjungan ini */ }
}
