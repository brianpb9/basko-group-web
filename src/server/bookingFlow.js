// Alur reservasi kamar: tahan kamar -> lunas -> batal / kedaluwarsa.
// Semua perubahan stok terjadi di dalam transaksi supaya kamar tidak terjual dua kali.
import crypto from 'node:crypto';
import { SEED_ROOMS } from '../data/seedData.js';
import { wibDate, wibYearMonth, addDays } from '../lib/wib.js';
import { HttpError } from './errors.js';
import {
  computeAuthoritativeQuote,
  datesOverlap,
  findRoomById,
  parseIsoDateUTC,
  validateGuestPayload
} from './bookingService.js';
import { randomCode, readLoyalty, grantLoyalty, reverseLoyalty, applyDelta } from './loyalty.js';

export const HOLD_MS = 60 * 60 * 1000;
export const MAX_ADVANCE_DAYS = 365;
export const MAX_OPEN_UNPAID_BOOKINGS = 5;
// Batas kamar yang boleh ditahan satu akun tanpa membayar, supaya tidak ada yang memborong stok gratis.
export const MAX_UNPAID_ROOMS_PER_NIGHT = 5;
export const MAX_UNPAID_ROOM_NIGHTS = 30;
const NOT_YET_BOOKABLE = new Set(['basko-city-resort']);

export const isBookableProperty = (propertyId) => !NOT_YET_BOOKABLE.has(propertyId);

export function effectiveStatus(booking, nowMs = Date.now()) {
  if (booking.status === 'pending_payment' && Date.parse(booking.holdExpiresAt) <= nowMs) return 'expired';
  return booking.status;
}

export function holdsInventory(booking, nowMs = Date.now()) {
  const status = effectiveStatus(booking, nowMs);
  return status === 'confirmed' || status === 'pending_payment';
}

// Kebutuhan kamar dihitung per malam: dua tamu yang menginap bergantian memakai kamar yang sama.
export function bookedUnitsAtPeak(bookings, checkIn, checkOut, nowMs = Date.now()) {
  const active = bookings.filter(
    (b) => holdsInventory(b, nowMs) && b.checkIn && b.checkOut && datesOverlap(checkIn, checkOut, b.checkIn, b.checkOut)
  );
  let peak = 0;
  for (let night = checkIn; night < checkOut; night = addDays(night, 1)) {
    const used = active
      .filter((b) => b.checkIn <= night && night < b.checkOut)
      .reduce((sum, b) => sum + (Number(b.roomsCount) || 1), 0);
    peak = Math.max(peak, used);
  }
  return peak;
}

// Reservasi yang masih menyentuh tanggal ini atau sesudahnya. Hanya satu kolom yang disaring di Firestore,
// jadi tidak butuh indeks gabungan dan riwayat lama tidak ikut dibaca.
export const bookingsFrom = (db, checkIn) => db.collection('bookings').where('checkOut', '>', checkIn);

// Kuota 0 yang diisi admin berarti tutup, bukan 1.
export function roomUnits(room) {
  const units = Math.trunc(Number(room?.availableUnits));
  return Number.isFinite(units) && units > 0 ? units : 0;
}

export function assertStayDates(checkIn, checkOut, nowMs = Date.now()) {
  if (!parseIsoDateUTC(checkIn) || !parseIsoDateUTC(checkOut)) {
    throw new HttpError(400, 'Tanggal check-in dan check-out wajib berformat YYYY-MM-DD.');
  }
  const today = wibDate(nowMs);
  if (checkIn < today) throw new HttpError(400, 'Tanggal check-in sudah lewat. Pilih hari ini atau sesudahnya.');
  if (checkIn > addDays(today, MAX_ADVANCE_DAYS)) {
    throw new HttpError(400, `Pemesanan online dibuka paling jauh ${MAX_ADVANCE_DAYS} hari ke depan.`);
  }
}

export async function loadRoom(reader, db, roomId) {
  const id = String(roomId || '');
  const seed = findRoomById(id, SEED_ROOMS);
  if (!id || id.includes('/')) return null;
  const snap = await reader(db.collection('rooms').doc(id));
  return snap.exists ? { ...seed, id: snap.id, ...snap.data() } : seed;
}

export function quoteStay(room, input, member, nowMs = Date.now()) {
  if (!room) throw new HttpError(400, 'Tipe kamar tidak ditemukan.');
  if (!isBookableProperty(room.propertyId)) {
    throw new HttpError(409, 'Basko Resort belum menerima pemesanan. Kamar dibuka setelah peresmian.', 'not_open_yet');
  }
  assertStayDates(input.checkIn, input.checkOut, nowMs);
  if (input.ratePlan === 'member_rate' && !member?.active) {
    throw new HttpError(403, 'Tarif member khusus anggota aktif Basko Privilege. Daftar gratis dulu, lalu pilih tarif ini.', 'member_required');
  }
  const quote = computeAuthoritativeQuote({
    room,
    ratePlan: input.ratePlan,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    roomsCount: input.roomsCount,
    addonIds: input.addons,
    promoCode: input.promoCode,
    memberTier: member?.active ? member.tier : null
  });
  if (quote.error) throw new HttpError(400, quote.error);
  return quote;
}

export function assertCapacity(room, quote, adults, children) {
  const extraBed = quote.addonIds.includes('extra_bed') ? 1 : 0;
  const capacity = (Number(room.maxGuests) || 2) * quote.roomsCount + extraBed;
  if (adults + children > capacity) {
    throw new HttpError(400, `${quote.roomsCount} ${room.name} memuat paling banyak ${capacity} tamu. Tambah kamar atau pilih tipe yang lebih besar.`);
  }
}

const fingerprint = (value) => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');

export async function createBooking(db, { user, input, channel, idempotencyKey = '', nowMs = Date.now(), holdMs = HOLD_MS }) {
  const guest = validateGuestPayload({ ...input, paymentMethod: channel.bookingMethod });
  if (guest.error) throw new HttpError(400, guest.error);

  const cleanKey = String(idempotencyKey || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 64);
  const requestRef = cleanKey ? db.collection('booking_requests').doc(`${user.uid}_${cleanKey}`) : null;
  const requestPrint = fingerprint([input, channel.id]);
  const bookings = db.collection('bookings');
  const nowIso = new Date(nowMs).toISOString();

  return db.runTransaction(async (tx) => {
    if (requestRef) {
      const seen = await tx.get(requestRef);
      if (seen.exists) {
        if (seen.data().fingerprint !== requestPrint) {
          throw new HttpError(409, 'Permintaan ini sudah dipakai untuk pesanan lain. Muat ulang halaman lalu coba lagi.');
        }
        const previous = await tx.get(bookings.doc(seen.data().bookingId));
        return { replayed: true, booking: { id: previous.id, ...previous.data() } };
      }
    }

    const room = await loadRoom((ref) => tx.get(ref), db, input.roomId);
    const memberSnap = await tx.get(db.collection('members').doc(user.uid));
    const member = memberSnap.exists ? memberSnap.data() : null;
    const quote = quoteStay(room, input, member, nowMs);
    assertCapacity(room, quote, guest.adults, guest.children);

    const mine = await tx.get(bookings.where('ownerId', '==', user.uid));
    const today = wibDate(nowMs);
    const openUnpaid = mine.docs
      .map((d) => d.data())
      .filter((b) => holdsInventory(b, nowMs) && b.checkOut >= today && b.paymentStatus !== 'paid');
    if (openUnpaid.length >= MAX_OPEN_UNPAID_BOOKINGS) {
      throw new HttpError(429, `Ada ${openUnpaid.length} reservasi yang belum dibayar. Selesaikan atau batalkan dulu sebelum memesan lagi.`);
    }

    const roomNights = openUnpaid.reduce((sum, b) => sum + (Number(b.roomsCount) || 1) * (Number(b.nights) || 1), 0);
    if (
      bookedUnitsAtPeak(openUnpaid, input.checkIn, input.checkOut, nowMs) + quote.roomsCount > MAX_UNPAID_ROOMS_PER_NIGHT ||
      roomNights + quote.roomsCount * quote.nights > MAX_UNPAID_ROOM_NIGHTS
    ) {
      throw new HttpError(
        429,
        `Tanpa pembayaran, satu akun bisa menahan paling banyak ${MAX_UNPAID_ROOMS_PER_NIGHT} kamar per malam dan total ${MAX_UNPAID_ROOM_NIGHTS} malam kamar. Untuk rombongan atau menginap lama, hubungi hotel.`,
        'unpaid_limit'
      );
    }

    const nearby = await tx.get(bookingsFrom(db, input.checkIn));
    const sameRoom = nearby.docs.map((d) => d.data()).filter((b) => b.roomId === room.id);
    const used = bookedUnitsAtPeak(sameRoom, input.checkIn, input.checkOut, nowMs);
    const remaining = Math.max(0, roomUnits(room) - used);
    if (remaining < quote.roomsCount) {
      throw new HttpError(
        409,
        remaining === 0
          ? `Maaf, ${room.name} sudah penuh pada tanggal tersebut. Pilih tanggal atau tipe kamar lain.`
          : `Maaf, ${room.name} tersisa ${remaining} kamar pada tanggal tersebut.`,
        'sold_out'
      );
    }

    let bookingCode = '';
    let codeRef = null;
    for (let i = 0; i < 5 && !codeRef; i += 1) {
      bookingCode = `BSK-${wibYearMonth(nowMs)}-${randomCode(6)}`;
      const candidate = db.collection('booking_codes').doc(bookingCode);
      if (!(await tx.get(candidate)).exists) codeRef = candidate;
    }
    if (!codeRef) throw new Error('Gagal membuat kode booking unik');

    const payAtHotel = channel.id === 'pay_at_hotel';
    const bookingRef = bookings.doc();
    const booking = {
      bookingCode,
      ownerId: user.uid,
      propertyId: room.propertyId,
      propertyName: room.propertyName,
      roomId: room.id,
      roomName: room.name,
      ratePlan: quote.plan.id,
      ratePlanLabel: quote.plan.label,
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      nights: quote.nights,
      roomsCount: quote.roomsCount,
      adults: guest.adults,
      children: guest.children,
      addons: quote.addons,
      guestName: guest.guestName,
      guestEmail: guest.guestEmail,
      guestPhone: guest.guestPhone,
      specialRequest: guest.specialRequest,
      paymentMethod: channel.bookingMethod,
      promoCode: quote.promoCode,
      subtotal: quote.subtotal,
      taxAndService: quote.taxAndService,
      discount: quote.discount,
      totalPrice: quote.totalPrice,
      status: payAtHotel ? 'confirmed' : 'pending_payment',
      paymentStatus: payAtHotel ? 'pay_at_hotel' : 'pending',
      holdExpiresAt: payAtHotel ? null : new Date(nowMs + holdMs).toISOString(),
      loyaltyVersion: 2,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    tx.create(codeRef, { bookingId: bookingRef.id, createdAt: nowIso });
    tx.create(bookingRef, booking);
    if (requestRef) tx.create(requestRef, { bookingId: bookingRef.id, fingerprint: requestPrint, createdAt: nowIso });
    return {
      replayed: false,
      booking: { id: bookingRef.id, ...booking },
      pointsPending: member?.active ? quote.pointsEarned : 0,
      remainingAfterBooking: remaining - quote.roomsCount
    };
  });
}

// Satu reservasi = satu tagihan. Yang pertama menandai "creating" lalu memanggil penyedia; permintaan kembar
// menunggu hasilnya dan tidak pernah membuat tagihan kedua atau melepas kamar.
export async function openPayment(db, booking, createInvoice, { waitMs = 12000, stepMs = 300 } = {}) {
  const ref = db.collection('payments').doc(booking.id);
  const nowIso = new Date().toISOString();
  try {
    await ref.create({
      paymentId: booking.id,
      bookingId: booking.id,
      bookingCode: booking.bookingCode,
      ownerId: booking.ownerId,
      amount: booking.totalPrice,
      currency: 'IDR',
      status: 'creating',
      createdAt: nowIso,
      updatedAt: nowIso
    });
  } catch (err) {
    if (err?.code !== 6) throw err;
    for (let waited = 0; ; waited += stepMs) {
      const current = (await ref.get()).data();
      if (current.status === 'failed') throw new HttpError(502, 'Tagihan belum bisa dibuat. Silakan pesan ulang.', 'invoice_failed');
      if (current.status !== 'creating') return current;
      if (waited >= waitMs) throw new HttpError(409, 'Tagihan masih disiapkan. Buka Pesanan Saya sebentar lagi.', 'invoice_in_progress');
      await new Promise((resolve) => setTimeout(resolve, stepMs));
    }
  }

  let invoice;
  try {
    invoice = await createInvoice();
  } catch (err) {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.data()?.status === 'creating') tx.update(ref, { status: 'failed', updatedAt: new Date().toISOString() });
    });
    await releaseUnpaidBooking(db, booking.id, 'invoice_failed');
    console.error('Tagihan gagal dibuat:', err);
    throw new HttpError(502, 'Tagihan belum bisa dibuat, jadi kamar tidak kami tahan. Coba lagi atau pilih bayar di hotel.', 'invoice_failed');
  }
  return db.runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data();
    // Bila sementara itu dibatalkan atau dilunasi petugas, status itu menang; nomor tagihan tetap dicatat.
    const merged = { ...current, ...invoice, ...(current.status === 'creating' ? {} : { status: current.status, paidAt: current.paidAt || null }) };
    tx.set(ref, merged);
    return merged;
  });
}

// Dipanggil saat tagihan gagal dibuat: kamar langsung dilepas, tamu diminta mencoba lagi.
export async function releaseUnpaidBooking(db, bookingId, reason, nowMs = Date.now()) {
  const ref = db.collection('bookings').doc(bookingId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().status !== 'pending_payment') return;
    tx.update(ref, { status: 'expired', paymentStatus: 'failed', releaseReason: reason, updatedAt: new Date(nowMs).toISOString() });
  });
}

// Simpan status kedaluwarsa. Stok sudah dihitung bebas sejak waktunya lewat, ini hanya merapikan catatan.
export async function expireIfDue(db, bookingId, nowMs = Date.now()) {
  const ref = db.collection('bookings').doc(bookingId);
  const payRef = db.collection('payments').doc(bookingId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const pay = await tx.get(payRef);
    if (!snap.exists) return null;
    const booking = snap.data();
    if (booking.status !== 'pending_payment' || effectiveStatus(booking, nowMs) !== 'expired') {
      return { id: snap.id, ...booking };
    }
    const nowIso = new Date(nowMs).toISOString();
    tx.update(ref, { status: 'expired', paymentStatus: 'expired', updatedAt: nowIso });
    if (pay.exists && ['pending', 'creating'].includes(pay.data().status)) tx.update(payRef, { status: 'expired', updatedAt: nowIso });
    return { id: snap.id, ...booking, status: 'expired', paymentStatus: 'expired' };
  });
}

// Tandai lunas. Aman dipanggil berulang. Uang yang masuk untuk kamar yang sudah dilepas
// ditandai perlu dikembalikan, bukan diam-diam dianggap reservasi sah.
export async function settlePayment(db, { bookingId, details = {}, nowMs = Date.now() }) {
  const bookings = db.collection('bookings');
  const bookingRef = bookings.doc(bookingId);
  const payRef = db.collection('payments').doc(bookingId);

  return db.runTransaction(async (tx) => {
    const bookingSnap = await tx.get(bookingRef);
    if (!bookingSnap.exists) throw new HttpError(404, 'Reservasi tidak ditemukan.');
    const paySnap = await tx.get(payRef);
    const booking = { id: bookingSnap.id, ...bookingSnap.data() };
    const current = paySnap.exists ? paySnap.data() : null;
    if (current && ['paid', 'refund_pending', 'refunded'].includes(current.status)) {
      return { changed: false, booking, payment: current, member: null, pointsEarned: 0 };
    }

    const nowIso = new Date(nowMs).toISOString();
    const loyalty = booking.loyaltyVersion === 2 ? await readLoyalty(tx, db, booking.ownerId, `booking_${bookingId}`) : null;

    let status = effectiveStatus(booking, nowMs);
    let refundReason = '';
    if (status === 'pending_payment') status = 'confirmed';
    else if (status === 'cancelled') refundReason = 'paid_after_cancel';
    else if (status === 'expired') {
      const room = await loadRoom((ref) => tx.get(ref), db, booking.roomId);
      const nearby = await tx.get(bookingsFrom(db, booking.checkIn));
      const others = nearby.docs.filter((d) => d.id !== bookingId && d.data().roomId === booking.roomId).map((d) => d.data());
      const used = bookedUnitsAtPeak(others, booking.checkIn, booking.checkOut, nowMs);
      const stillFits = booking.checkIn >= wibDate(nowMs) && roomUnits(room) - used >= booking.roomsCount;
      if (stillFits) status = 'confirmed';
      else refundReason = 'paid_after_room_released';
    }

    const payment = {
      paymentId: bookingId,
      bookingId,
      bookingCode: booking.bookingCode,
      ownerId: booking.ownerId,
      provider: 'front_office_manual',
      sandboxMode: false,
      channelId: booking.paymentMethod || 'pay_at_hotel',
      channelLabel: 'Lunas di Front Office',
      amount: booking.totalPrice,
      currency: 'IDR',
      reference: `FO-${booking.bookingCode}`,
      createdAt: nowIso,
      ...current,
      ...details,
      status: refundReason ? 'refund_pending' : 'paid',
      ...(refundReason ? { refundReason } : {}),
      paidAt: details.paidAt || nowIso,
      updatedAt: nowIso
    };
    tx.set(payRef, payment, { merge: true });
    tx.update(bookingRef, { status, paymentStatus: payment.status, updatedAt: nowIso });

    const reward =
      loyalty && !refundReason
        ? grantLoyalty(tx, db, loyalty, { amount: booking.totalPrice, nights: booking.nights, bookings: 1 }, nowIso)
        : { member: null, pointsEarned: 0 };
    return {
      changed: true,
      booking: { ...booking, status, paymentStatus: payment.status },
      payment,
      member: reward.member,
      pointsEarned: reward.pointsEarned
    };
  });
}

export function canGuestCancel(booking, nowMs = Date.now()) {
  if (effectiveStatus(booking, nowMs) === 'pending_payment') return true;
  return booking.status === 'confirmed' && wibDate(nowMs) < booking.checkIn;
}

export async function cancelBooking(db, { bookingId, uid = null, adminLabel = null, nowMs = Date.now() }) {
  const bookingRef = db.collection('bookings').doc(bookingId);
  const payRef = db.collection('payments').doc(bookingId);

  return db.runTransaction(async (tx) => {
    const bookingSnap = await tx.get(bookingRef);
    if (!bookingSnap.exists) throw new HttpError(404, 'Reservasi tidak ditemukan.');
    const booking = { id: bookingSnap.id, ...bookingSnap.data() };
    // Jawaban sama dengan "tidak ada" supaya ID milik orang lain tidak bisa ditebak-tebak.
    if (!adminLabel && booking.ownerId !== uid) throw new HttpError(404, 'Reservasi tidak ditemukan.');
    if (booking.status === 'cancelled') throw new HttpError(409, 'Reservasi ini sudah dibatalkan sebelumnya.');
    if (effectiveStatus(booking, nowMs) === 'expired') throw new HttpError(409, 'Batas waktu bayar reservasi ini sudah lewat.');
    if (!adminLabel && !canGuestCancel(booking, nowMs)) {
      throw new HttpError(409, 'Pembatalan online ditutup sejak hari check-in. Hubungi hotel untuk bantuan.');
    }

    const paySnap = await tx.get(payRef);
    const loyalty = await readLoyalty(tx, db, booking.ownerId, `booking_${bookingId}`);
    const nowIso = new Date(nowMs).toISOString();

    let member = null;
    if (loyalty.earned) member = reverseLoyalty(tx, db, loyalty, nowIso);
    else if (booking.loyaltyVersion !== 2 && loyalty.member) {
      // Reservasi lama memberi poin saat dibuat, jadi ditarik dengan rumus yang sama.
      member = applyDelta(
        loyalty.member,
        { points: -Math.floor((Number(booking.totalPrice) || 0) / 10000), nights: -(Number(booking.nights) || 0), spend: -(Number(booking.totalPrice) || 0), bookings: -1 },
        nowIso
      );
      tx.set(loyalty.memberRef, member, { merge: true });
    }

    let payment = paySnap.exists ? paySnap.data() : null;
    if (payment) {
      const wasPaid = payment.status === 'paid';
      payment = {
        ...payment,
        status: wasPaid ? 'refund_pending' : payment.status === 'refund_pending' ? 'refund_pending' : 'cancelled',
        ...(wasPaid ? { refundReason: 'booking_cancelled' } : {}),
        updatedAt: nowIso
      };
      tx.set(payRef, payment, { merge: true });
    }
    const paymentStatus = payment?.status || 'cancelled';
    tx.update(bookingRef, {
      status: 'cancelled',
      paymentStatus,
      cancelledAt: nowIso,
      cancelledBy: adminLabel || 'guest',
      updatedAt: nowIso
    });
    return { booking: { ...booking, status: 'cancelled', paymentStatus }, payment, member };
  });
}

// Pemberitahuan dari penyedia pembayaran. Tanda tangan sudah diperiksa pemanggil.
export async function applyProviderEvent(db, { provider, bookingCode, amount, currency = 'IDR', outcome, reference = '', eventId = '', paidAt = null, nowMs = Date.now() }) {
  const found = await db.collection('payments').where('bookingCode', '==', bookingCode).get();
  const candidates = found.docs.filter((d) => d.data().provider === provider);
  const doc = candidates.find((d) => reference && d.data().reference === reference) || null;
  const nowIso = new Date(nowMs).toISOString();

  const recordIncident = async (reason) => {
    const id = fingerprint([provider, bookingCode, amount, outcome, reference, reason]).slice(0, 32);
    await db.collection('payment_incidents').doc(id).set({
      provider, bookingCode, amount: String(amount ?? ''), currency: String(currency), outcome, reference, eventId, reason, createdAt: nowIso
    });
  };
  const reject = async (reason, status) => {
    await recordIncident(reason);
    throw new HttpError(status, `Pembayaran tidak cocok: ${reason}`, reason);
  };

  if (!found.docs.length) return reject('payment_not_found', 404);
  if (!doc) return reject('reference_mismatch', 409);
  const payment = doc.data();
  if (currency !== payment.currency) return reject('currency_mismatch', 409);
  if (Number(amount) !== Number(payment.amount)) return reject('amount_mismatch', 409);

  if (outcome === 'paid') {
    // Petugas sudah menerima uangnya di hotel, lalu tamu juga membayar tagihan online.
    if (payment.verifiedBy && ['paid', 'refund_pending', 'refunded'].includes(payment.status)) await recordIncident('paid_twice');
    return settlePayment(db, {
      bookingId: doc.id,
      details: { webhookEventId: eventId || reference, ...(paidAt ? { paidAt } : {}) },
      nowMs
    });
  }
  if (outcome === 'expired' || outcome === 'failed') {
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(doc.ref);
      const bookingRef = db.collection('bookings').doc(doc.id);
      const bookingSnap = await tx.get(bookingRef);
      const current = snap.data();
      const booking = bookingSnap.exists ? { id: bookingSnap.id, ...bookingSnap.data() } : null;
      // Status lunas tidak pernah mundur, walau pemberitahuan datang tidak berurutan.
      if (current.status !== 'pending') return { changed: false, booking, payment: current };
      tx.update(doc.ref, { status: outcome, updatedAt: nowIso });
      if (booking?.status === 'pending_payment') {
        tx.update(bookingRef, { status: 'expired', paymentStatus: outcome, updatedAt: nowIso });
        booking.status = 'expired';
        booking.paymentStatus = outcome;
      }
      return { changed: true, booking, payment: { ...current, status: outcome } };
    });
  }
  return { changed: false, booking: null, payment };
}
