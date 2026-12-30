// Tanggal kalender Padang (WIB, UTC+7, tanpa daylight saving).
// Dipakai server dan browser supaya "hari ini" sama di semua zona waktu perangkat.
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 86400000;

export function wibDate(ms = Date.now()) {
  return new Date(ms + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

export function wibHour(ms = Date.now()) {
  return new Date(ms + WIB_OFFSET_MS).getUTCHours();
}

export function addDays(isoDate, days) {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function wibYearMonth(ms = Date.now()) {
  return wibDate(ms).slice(2, 7).replace('-', '');
}
