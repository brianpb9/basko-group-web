const idr = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const day = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const clock = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });

export const formatIDR = (num) => idr.format(num || 0);

// '2026-12-31' -> 'Kam, 31 Des 2026'
export function formatDate(iso) {
  const ms = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(ms) ? String(iso || '-') : day.format(ms);
}

export const formatClockWib = (iso) => `${clock.format(new Date(iso))} WIB`;
