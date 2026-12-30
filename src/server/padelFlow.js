// Booking lapangan padel. Pembayaran dilakukan di lokasi; poin baru masuk setelah petugas menandai lunas.
import { PADEL_COURTS, PADEL_HOURS, computePadelQuote, generatePadelCode, getPadelHourPrice, parseIsoDateUTC } from './bookingService.js';
import { HttpError } from './errors.js';
import { readLoyalty, grantLoyalty, reverseLoyalty } from './loyalty.js';
import { addDays, wibDate, wibHour } from '../lib/wib.js';

const MAX_ADVANCE_DAYS = 60;
const MAX_UPCOMING_BOOKINGS = 4;
const hh = (h) => String(h).padStart(2, '0');
const slotKey = (date, courtId, hour) => `${date}_${courtId}_${hh(hour)}`;

export function isPastSlot(date, hour, nowMs = Date.now()) {
  const today = wibDate(nowMs);
  return date < today || (date === today && hour <= wibHour(nowMs));
}

export async function bookPadel(db, { user, input, nowMs = Date.now() }) {
  const { date, courtId } = input;
  const court = PADEL_COURTS.find((c) => c.id === courtId);
  const raw = Array.isArray(input.hours) && input.hours.length ? input.hours : [input.hour];
  const hours = [...new Set(raw.map((h) => Math.trunc(Number(h))))].sort((a, b) => a - b);
  const playerName = String(input.playerName || user.name || '').trim().slice(0, 120);
  const playerPhone = String(input.playerPhone || '').trim().slice(0, 32);

  if (!parseIsoDateUTC(date)) throw new HttpError(400, 'Tanggal main tidak valid (YYYY-MM-DD).');
  if (!court) throw new HttpError(400, 'Lapangan BPC Padel tidak valid.');
  if (hours.length < 1 || hours.length > 4 || hours.some((h) => !PADEL_HOURS.includes(h))) {
    throw new HttpError(400, 'Pilih 1 hingga 4 jam bermain antara 06:00 hingga 22:00 WIB.');
  }
  if (hours.some((h) => isPastSlot(date, h, nowMs))) throw new HttpError(400, 'Jam main sudah lewat. Pilih jadwal lain.');
  if (date > addDays(wibDate(nowMs), MAX_ADVANCE_DAYS)) throw new HttpError(400, `Booking dibuka paling jauh ${MAX_ADVANCE_DAYS} hari ke depan.`);
  if (playerName.length < 2) throw new HttpError(400, 'Nama pemain wajib diisi.');
  if (playerPhone.length < 6) throw new HttpError(400, 'Nomor WhatsApp aktif wajib diisi.');

  const col = db.collection('padel_bookings');
  const slots = hours.map((hour) => ({ hour, ref: col.doc(slotKey(date, court.id, hour)) }));

  return db.runTransaction(async (tx) => {
    const previous = [];
    for (const slot of slots) {
      const snap = await tx.get(slot.ref);
      if (snap.exists) previous.push(snap);
      if (snap.exists && snap.data().status === 'confirmed') {
        throw new HttpError(409, `Slot ${court.name} pukul ${hh(slot.hour)}:00 sudah terpesan. Pilih jam atau court lain.`);
      }
    }
    const mine = await tx.get(col.where('ownerId', '==', user.uid));
    const upcoming = mine.docs
      .map((d) => d.data())
      .filter((b) => !b.parentSlotId && b.status === 'confirmed' && b.paymentStatus !== 'paid' && b.date >= wibDate(nowMs));
    if (upcoming.length >= MAX_UPCOMING_BOOKINGS) {
      throw new HttpError(429, `Ada ${upcoming.length} booking padel yang belum dimainkan. Batalkan salah satu sebelum memesan lagi.`);
    }
    const memberSnap = await tx.get(db.collection('members').doc(user.uid));
    const isMember = Boolean(memberSnap.exists && memberSnap.data().active);
    const quote = computePadelQuote({ hours, isMember, addons: input.addons || {} });
    if (quote.error) throw new HttpError(400, quote.error);

    const nowIso = new Date(nowMs).toISOString();
    const shared = {
      bookingCode: generatePadelCode(nowMs),
      ownerId: user.uid,
      date,
      courtId: court.id,
      courtName: court.name,
      hours: quote.hours,
      durationHours: quote.durationHours,
      playerName,
      playerEmail: user.email || '',
      playerPhone,
      paymentChannel: 'pay_at_hotel',
      paymentChannelLabel: 'Bayar di BPC Padel',
      paymentStatus: 'pay_at_venue',
      status: 'confirmed',
      createdAt: nowIso
    };
    const primary = {
      ...shared,
      hour: quote.hours[0],
      timeLabel: quote.timeLabel,
      sessionTier: quote.sessionTier,
      basePrice: quote.courtSubtotal,
      memberDiscount: quote.memberDiscount,
      addons: quote.addons,
      addonsTotal: quote.addonsTotal,
      totalPrice: quote.totalPrice,
      perPlayer4: quote.perPlayer4,
      notes: String(input.notes || '').trim().slice(0, 300),
      loyaltyVersion: 2
    };
    const linked = (slot) => ({
      ...shared,
      parentSlotId: slots[0].ref.id,
      hour: slot.hour,
      timeLabel: `${hh(slot.hour)}:00–${hh(slot.hour + 1)}:00`,
      sessionTier: getPadelHourPrice(slot.hour).tier,
      basePrice: 0,
      memberDiscount: 0,
      addons: [],
      addonsTotal: 0,
      totalPrice: 0,
      notes: ''
    });
    // Catatan lama di slot ini (batal, mungkin masih menunggu refund) dipindah, bukan ditimpa.
    previous.forEach((snap) => tx.set(col.doc(`${snap.id}_${snap.data().bookingCode || 'lama'}`), snap.data()));
    slots.forEach((slot, idx) => tx.set(slot.ref, idx === 0 ? primary : linked(slot)));
    return { booking: { id: slots[0].ref.id, ...primary }, pointsPending: isMember ? quote.pointsEarned : 0 };
  });
}

// Slot yang sama bisa dipakai ulang setelah batal, jadi slot lanjutan dicek lewat kode booking.
async function readSession(tx, col, id) {
  const snap = await tx.get(col.doc(id));
  if (!snap.exists || snap.data().parentSlotId) throw new HttpError(404, 'Booking BPC Padel tidak ditemukan.');
  const booking = { id, ...snap.data() };
  const refs = [snap.ref];
  for (const hour of (booking.hours || []).filter((h) => h !== booking.hour)) {
    const child = await tx.get(col.doc(slotKey(booking.date, booking.courtId, hour)));
    if (child.exists && child.data().bookingCode === booking.bookingCode) refs.push(child.ref);
  }
  return { booking, refs };
}

export async function cancelPadel(db, { id, uid = null, adminLabel = null, nowMs = Date.now() }) {
  const col = db.collection('padel_bookings');
  return db.runTransaction(async (tx) => {
    const { booking, refs } = await readSession(tx, col, id);
    if (!adminLabel && booking.ownerId !== uid) throw new HttpError(404, 'Booking BPC Padel tidak ditemukan.');
    if (booking.status === 'cancelled') throw new HttpError(409, 'Booking ini sudah dibatalkan.');
    if (!adminLabel && isPastSlot(booking.date, booking.hour, nowMs)) {
      throw new HttpError(409, 'Jam main sudah dimulai atau lewat, jadi tidak bisa dibatalkan online.');
    }
    const loyalty = await readLoyalty(tx, db, booking.ownerId, `padel_${booking.bookingCode}`);
    const nowIso = new Date(nowMs).toISOString();
    const paymentStatus = booking.paymentStatus === 'paid' ? 'refund_pending' : 'cancelled';
    const changes = { status: 'cancelled', paymentStatus, cancelledBy: adminLabel || 'guest', updatedAt: nowIso };
    const member = reverseLoyalty(tx, db, loyalty, nowIso);
    refs.forEach((ref) => tx.update(ref, changes));
    return { booking: { ...booking, ...changes }, releasedSlots: refs.length, member };
  });
}

export async function settlePadel(db, { id, adminLabel, nowMs = Date.now() }) {
  const col = db.collection('padel_bookings');
  return db.runTransaction(async (tx) => {
    const { booking, refs } = await readSession(tx, col, id);
    if (booking.status === 'cancelled') throw new HttpError(409, 'Booking ini sudah dibatalkan, tidak bisa ditandai lunas.');
    if (booking.paymentStatus === 'paid') return { changed: false, booking, pointsEarned: 0 };
    const loyalty = await readLoyalty(tx, db, booking.ownerId, `padel_${booking.bookingCode}`);
    const nowIso = new Date(nowMs).toISOString();
    const changes = { paymentStatus: 'paid', paidAt: nowIso, verifiedBy: adminLabel, updatedAt: nowIso };
    // Booking versi lama sudah memberi poin saat dibuat.
    const reward =
      booking.loyaltyVersion === 2 ? grantLoyalty(tx, db, loyalty, { amount: booking.totalPrice }, nowIso) : { pointsEarned: 0 };
    refs.forEach((ref) => tx.update(ref, changes));
    return { changed: true, booking: { ...booking, ...changes }, pointsEarned: reward.pointsEarned };
  });
}

// Hanya mencatat bahwa petugas sudah mengembalikan uang.
export async function markPadelRefunded(db, { id, adminLabel, nowMs = Date.now() }) {
  const ref = db.collection('padel_bookings').doc(id);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().paymentStatus !== 'refund_pending') throw new HttpError(409, 'Tidak ada pengembalian dana yang menunggu.');
    const nowIso = new Date(nowMs).toISOString();
    const changes = { paymentStatus: 'refunded', refundedAt: nowIso, refundedBy: adminLabel, updatedAt: nowIso };
    tx.update(ref, changes);
    return { booking: { id, ...snap.data(), ...changes } };
  });
}
