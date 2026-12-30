// Pendaftaran event: satu akun satu pendaftaran per event, kuota dijaga di dalam transaksi.
import { HttpError } from './errors.js';
import { randomCode } from './loyalty.js';

export const MAX_EVENT_SEATS = 6;
const MAX_EVENT_DAYS = 60;

// Tanggal mulai dan selesai diisi berpasangan, atau dikosongkan dua-duanya bila belum pasti.
export function parseEventTimes(startRaw, endRaw) {
  const start = String(startRaw || '').trim();
  const end = String(endRaw || '').trim();
  if (!start && !end) return { startIso: '', endIso: '' };
  const from = Date.parse(start);
  const to = Date.parse(end);
  if (Number.isNaN(from) || Number.isNaN(to)) return { error: 'Isi tanggal mulai dan selesai event dengan lengkap.' };
  if (to <= from) return { error: 'Waktu selesai event harus sesudah waktu mulai.' };
  if (to - from > MAX_EVENT_DAYS * 86400000) return { error: `Event paling lama ${MAX_EVENT_DAYS} hari.` };
  return { startIso: new Date(from).toISOString(), endIso: new Date(to).toISOString() };
}

const cleanId = (raw) => {
  const id = String(raw || '').trim();
  if (!id || id.includes('/') || id.length > 128) throw new HttpError(400, 'Event tidak valid.');
  return id;
};
const refsOf = (db, eventId, uid) => ({
  eventRef: db.collection('mall_events').doc(eventId),
  regRef: db.collection('event_registrations').doc(`${eventId}_${uid}`)
});
const seatsTaken = (event) => Math.max(0, Number(event?.registeredSeats) || 0);

export async function registerForEvent(db, { user, eventId, input = {}, isVisible, nowMs = Date.now() }) {
  const id = cleanId(eventId);
  const seats = Number(input.seats ?? 1);
  const name = String(input.name || user.name || '').trim().slice(0, 120);
  const phone = String(input.phone || '').trim().slice(0, 32);
  if (!Number.isInteger(seats) || seats < 1 || seats > MAX_EVENT_SEATS) throw new HttpError(400, `Pilih 1 sampai ${MAX_EVENT_SEATS} orang.`);
  if (name.length < 2) throw new HttpError(400, 'Isi nama pendaftar.');
  const { eventRef, regRef } = refsOf(db, id, user.uid);
  return db.runTransaction(async (tx) => {
    const eventSnap = await tx.get(eventRef);
    const regSnap = await tx.get(regRef);
    const event = eventSnap.exists ? { id, ...eventSnap.data() } : null;
    if (!event || !isVisible(event)) throw new HttpError(404, 'Event ini sudah tidak tersedia.');
    if (!event.startIso || !event.endIso) throw new HttpError(409, 'Tanggal event ini belum pasti, jadi pendaftaran belum dibuka.');
    if (Date.parse(event.endIso) <= nowMs) throw new HttpError(409, 'Event ini sudah selesai.');
    const existing = regSnap.exists ? regSnap.data() : null;
    if (existing?.status === 'registered') return { registration: { id: regRef.id, ...existing }, alreadyRegistered: true };
    const taken = seatsTaken(event);
    const quota = Number(event.quota) || 0;
    if (quota && taken + seats > quota) {
      throw new HttpError(409, taken >= quota ? 'Kuota event sudah penuh.' : `Sisa kuota event tinggal ${quota - taken} orang.`);
    }
    const registration = {
      eventId: id,
      ownerId: user.uid,
      ownerEmail: user.email || '',
      name,
      phone,
      seats,
      code: existing?.code || `EVT-${randomCode(6)}`,
      title: event.title,
      mallId: event.mallId,
      location: event.location || '',
      startIso: event.startIso,
      endIso: event.endIso,
      status: 'registered',
      createdAt: new Date(nowMs).toISOString()
    };
    tx.set(regRef, registration);
    tx.update(eventRef, { registeredSeats: taken + seats });
    return { registration: { id: regRef.id, ...registration }, alreadyRegistered: false };
  });
}

export async function cancelEventRegistration(db, { user, eventId, nowMs = Date.now() }) {
  const { eventRef, regRef } = refsOf(db, cleanId(eventId), user.uid);
  return db.runTransaction(async (tx) => {
    const eventSnap = await tx.get(eventRef);
    const regSnap = await tx.get(regRef);
    if (!regSnap.exists) throw new HttpError(404, 'Pendaftaran tidak ditemukan.');
    const reg = regSnap.data();
    if (reg.status !== 'registered') return { registration: { id: regRef.id, ...reg } };
    // Pakai jadwal terbaru: petugas bisa memundurkan event setelah tamu mendaftar.
    const endIso = eventSnap.exists ? eventSnap.data().endIso : reg.endIso;
    if (endIso && Date.parse(endIso) <= nowMs) throw new HttpError(409, 'Event ini sudah selesai.');
    const changes = { status: 'cancelled', cancelledAt: new Date(nowMs).toISOString() };
    tx.update(regRef, changes);
    if (eventSnap.exists) tx.update(eventRef, { registeredSeats: Math.max(0, seatsTaken(eventSnap.data()) - reg.seats) });
    return { registration: { id: regRef.id, ...reg, ...changes } };
  });
}

// Event dihapus petugas: pendaftar melihat statusnya batal, bukan hilang begitu saja.
export async function deleteEvent(db, { eventId, nowMs = Date.now() }) {
  const id = cleanId(eventId);
  const eventRef = db.collection('mall_events').doc(id);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(eventRef);
    if (!snap.exists) throw new HttpError(404, 'Event tidak ditemukan.');
    const regs = await tx.get(db.collection('event_registrations').where('eventId', '==', id));
    for (const d of regs.docs) {
      if (d.data().status === 'registered') tx.update(d.ref, { status: 'event_cancelled', cancelledAt: new Date(nowMs).toISOString() });
    }
    tx.delete(eventRef);
    return { deleted: true, id };
  });
}
