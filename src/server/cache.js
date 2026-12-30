// Simpanan singkat untuk data umum, supaya setiap pembuka halaman tidak membaca ulang seluruh katalog.
// clear() dipanggil setiap petugas mengubah isi, jadi perubahan langsung tampil.
export function createCache(ttlMs, now = Date.now) {
  const entries = new Map();
  return {
    get(key, load) {
      const hit = entries.get(key);
      if (hit && hit.until > now()) return hit.value;
      const entry = { until: now() + ttlMs, value: Promise.resolve().then(load) };
      entries.set(key, entry);
      // Kegagalan tidak disimpan: permintaan berikutnya mencoba lagi.
      entry.value.catch(() => {
        if (entries.get(key) === entry) entries.delete(key);
      });
      return entry.value;
    },
    clear: (key) => entries.delete(key)
  };
}
