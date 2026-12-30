// Pembantu tanggal event. Semua tanggal memakai kalender Padang (WIB).
import { eventPlace } from '../data/eventPlaces.js';
import { addDays, wibDate } from './wib.js';

const shortDay = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' });
const longDay = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat('id-ID', { weekday: 'long', timeZone: 'UTC' });
const monthYear = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const hour = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
const utc = (iso) => new Date(`${iso}T00:00:00Z`);

export const isDated = (ev) => Boolean(ev?.startIso && ev?.endIso);
export const hasEnded = (ev, nowMs = Date.now()) => isDated(ev) && Date.parse(ev.endIso) <= nowMs;
export const firstDay = (ev) => wibDate(Date.parse(ev.startIso));
export const lastDay = (ev) => wibDate(Date.parse(ev.endIso) - 1);
export const isOnDay = (ev, day) => isDated(ev) && firstDay(ev) <= day && day <= lastDay(ev);
export const longDate = (iso) => longDay.format(utc(iso));
export const weekdayName = (iso) => weekday.format(utc(iso));
export const monthLabel = (month) => monthYear.format(utc(`${month}-01`));

export function shiftMonth(month, by) {
  const d = utc(`${month}-01`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
}

// Kotak kalender mulai Senin, selalu minggu penuh.
export function monthDays(month) {
  const first = `${month}-01`;
  const start = addDays(first, -((utc(first).getUTCDay() + 6) % 7));
  const next = `${shiftMonth(month, 1)}-01`;
  const days = [];
  for (let d = start; d < next || days.length % 7; d = addDays(d, 1)) days.push(d);
  return days;
}

export const upcoming = (events, nowMs = Date.now()) =>
  events.filter((e) => isDated(e) && !hasEnded(e, nowMs)).sort((a, b) => a.startIso.localeCompare(b.startIso));

export function eventWhen(ev) {
  if (!isDated(ev)) return ev.dateLabel || 'Tanggal menyusul';
  const start = new Date(ev.startIso);
  const sameDay = firstDay(ev) === lastDay(ev);
  return sameDay ? `${shortDay.format(start)} · ${hour.format(start)}` : `${shortDay.format(start)} – ${shortDay.format(Date.parse(ev.endIso) - 1)}`;
}

export function eventHours(ev) {
  return isDated(ev) ? `${hour.format(new Date(ev.startIso))}–${hour.format(new Date(ev.endIso))} WIB` : '';
}

export function googleCalendarUrl(ev) {
  // Tanpa tanggal pasti, tombol kalender disembunyikan daripada menebak tanggal.
  if (!isDated(ev)) return '';
  const stamp = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: 'TEMPLATE',
    text: `${ev.title} — Basko Lifestyle`,
    dates: `${stamp(ev.startIso)}/${stamp(ev.endIso)}`,
    details: `${ev.desc || ''}${ev.ctaNote ? `\n\n${ev.ctaNote}` : ''}`,
    location: ev.location || eventPlace(ev.mallId).name
  })}`;
}
