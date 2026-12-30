// Menguji alur booking, bayar, batal, dan poin langsung di atas database tiruan yang transaksional.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryFirestore } from '../src/server/memoryFirestore.js';
import { createBackend } from '../src/server/backend.js';
import {
  HOLD_MS, applyProviderEvent, bookedUnitsAtPeak, cancelBooking, createBooking, expireIfDue, openPayment, settlePayment
} from '../src/server/bookingFlow.js';
import { createGatewayPayment, getGatewayConfig, resolvePaymentChannel } from '../src/server/paymentGateway.js';
import { bookPadel, cancelPadel, markPadelRefunded, settlePadel } from '../src/server/padelFlow.js';
import { reviewReceipt, submitReceipt } from '../src/server/receiptFlow.js';

const NOW = Date.parse('2027-01-05T03:00:00Z'); // 10.00 WIB
const HOTEL = resolvePaymentChannel('pay_at_hotel');
const ONLINE = resolvePaymentChannel('qris');
const user = (id) => ({ uid: id, name: `Tamu ${id}`, email: `${id}@example.test` });
const stay = (over = {}) => ({
  roomId: 'gbh-presidential', ratePlan: 'room_only', checkIn: '2027-01-10', checkOut: '2027-01-12', roomsCount: 1,
  addons: [], promoCode: '', guestName: 'Tamu Uji', guestEmail: 'tamu@example.test', guestPhone: '081200000000',
  adults: 2, children: 0, ...over
});
const book = (db, id, over, channel = HOTEL, extra = {}) =>
  createBooking(db, { user: user(id), input: stay(over), channel, nowMs: NOW, ...extra });
const status = (code) => (err) => err.httpStatus === code;
const read = async (db, col, id) => (await db.collection(col).doc(id).get()).data();

async function addMember(db, uid, over = {}) {
  await db.collection('members').doc(uid).set({ uid, active: true, tier: 'Classic', points: 250, totalNights: 0, totalSpend: 0, bookingsCount: 0, ...over });
}
async function onlineBooking(db, id, over) {
  const { booking } = await book(db, id, over, ONLINE);
  const payment = { bookingId: booking.id, bookingCode: booking.bookingCode, ownerId: booking.ownerId, provider: 'xendit', reference: `inv-${booking.id}`, amount: booking.totalPrice, currency: 'IDR', status: 'pending' };
  await db.collection('payments').doc(booking.id).set(payment);
  return { booking, payment };
}
const paidEvent = (p, over = {}) => ({ provider: 'xendit', bookingCode: p.bookingCode, amount: p.amount, outcome: 'paid', reference: p.reference, nowMs: NOW, ...over });

test('20 pemesan bersamaan untuk 1 kamar: tepat satu yang dapat', async () => {
  const db = new MemoryFirestore();
  const results = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => book(db, `u${i}`)));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.ok(results.filter((r) => r.status === 'rejected').every((r) => r.reason.httpStatus === 409));
  assert.equal((await db.collection('bookings').get()).size, 1);
});

test('kamar yang dipakai bergantian dihitung per malam', () => {
  const b = (checkIn, checkOut) => ({ status: 'confirmed', checkIn, checkOut, roomsCount: 1 });
  assert.equal(bookedUnitsAtPeak([b('2027-01-10', '2027-01-12'), b('2027-01-12', '2027-01-14')], '2027-01-10', '2027-01-14', NOW), 1);
});

test('kirim ulang dengan kunci yang sama tidak membuat pesanan kedua', async () => {
  const db = new MemoryFirestore();
  const key = { idempotencyKey: 'abc-123' };
  const [a, b] = await Promise.all([book(db, 'u1', {}, HOTEL, key), book(db, 'u1', {}, HOTEL, key)]);
  assert.equal(a.booking.id, b.booking.id);
  await assert.rejects(book(db, 'u1', { roomId: 'gbh-superior' }, HOTEL, key), status(409));
});

test('tanggal lewat, terlalu jauh, kelebihan tamu, dan resort ditolak', async () => {
  const db = new MemoryFirestore();
  await assert.rejects(book(db, 'u', { checkIn: '2027-01-04' }), status(400));
  await assert.rejects(book(db, 'u', { checkIn: '2028-06-01', checkOut: '2028-06-02' }), status(400));
  await assert.rejects(book(db, 'u', { roomId: 'gbh-superior', adults: 3 }), status(400));
  await db.collection('rooms').doc('bcr-x').set({ propertyId: 'basko-city-resort', name: 'Resort', basePrice: 1, availableUnits: 5 });
  await assert.rejects(book(db, 'u', { roomId: 'bcr-x' }), (e) => e.code === 'not_open_yet');
});

test('kuota 0 dari admin berarti tutup', async () => {
  const db = new MemoryFirestore();
  await db.collection('rooms').doc('gbh-superior').set({ availableUnits: 0 });
  await assert.rejects(book(db, 'u', { roomId: 'gbh-superior' }), status(409));
});

test('tarif member hanya untuk anggota aktif, sesuai level', async () => {
  const db = new MemoryFirestore();
  await assert.rejects(book(db, 'u', { ratePlan: 'member_rate' }), (e) => e.code === 'member_required');
  await addMember(db, 'g', { tier: 'Gold' });
  const { booking } = await book(db, 'g', { ratePlan: 'member_rate' });
  assert.equal(booking.subtotal, 4250000 * 0.9 * 2);
});

test('pesanan belum bayar melepas kamar setelah batas waktu', async () => {
  const db = new MemoryFirestore();
  const { booking } = await onlineBooking(db, 'a');
  assert.equal(booking.status, 'pending_payment');
  await assert.rejects(book(db, 'b'), status(409));
  const later = NOW + HOLD_MS + 1;
  assert.equal((await expireIfDue(db, booking.id, later)).status, 'expired');
  assert.equal((await createBooking(db, { user: user('b'), input: stay(), channel: HOTEL, nowMs: later })).booking.status, 'confirmed');
});

test('uang yang masuk setelah kamar terjual ke orang lain ditandai perlu dikembalikan', async () => {
  const db = new MemoryFirestore();
  const { booking, payment } = await onlineBooking(db, 'a');
  const later = NOW + HOLD_MS + 1;
  await createBooking(db, { user: user('b'), input: stay(), channel: HOTEL, nowMs: later });
  const res = await applyProviderEvent(db, paidEvent(payment, { nowMs: later }));
  assert.equal(res.payment.status, 'refund_pending');
  assert.equal((await read(db, 'bookings', booking.id)).status, 'expired');
});

test('pemberitahuan bayar: nominal, penyedia, dan referensi harus cocok', async () => {
  const db = new MemoryFirestore();
  const { booking, payment } = await onlineBooking(db, 'a');
  await assert.rejects(applyProviderEvent(db, paidEvent(payment, { amount: 1000 })), (e) => e.code === 'amount_mismatch');
  await assert.rejects(applyProviderEvent(db, paidEvent(payment, { reference: 'lain' })), (e) => e.code === 'reference_mismatch');
  await assert.rejects(applyProviderEvent(db, paidEvent(payment, { provider: 'duitku' })), (e) => e.code === 'reference_mismatch');
  assert.equal((await read(db, 'bookings', booking.id)).status, 'pending_payment');
  assert.equal((await db.collection('payment_incidents').get()).size, 3);
});

test('lunas dikirim berkali-kali hanya memberi poin sekali dan tidak pernah mundur', async () => {
  const db = new MemoryFirestore();
  await addMember(db, 'a');
  const { booking, payment } = await onlineBooking(db, 'a');
  assert.equal((await read(db, 'members', 'a')).points, 250);
  await Promise.all([1, 2, 3].map(() => applyProviderEvent(db, paidEvent(payment))));
  await applyProviderEvent(db, paidEvent(payment, { outcome: 'expired' }));
  assert.equal((await read(db, 'payments', booking.id)).status, 'paid');
  assert.equal((await read(db, 'bookings', booking.id)).status, 'confirmed');
  assert.equal((await read(db, 'members', 'a')).points, 250 + Math.floor(booking.totalPrice / 10000));
});

test('batal: poin dan hadiah referral ditarik, kamar kembali, uang ditandai refund', async () => {
  const db = new MemoryFirestore();
  await addMember(db, 'teman');
  await addMember(db, 'a', { points: 0, referredByUid: 'teman', referralStatus: 'pending' });
  const { booking } = await book(db, 'a');
  await settlePayment(db, { bookingId: booking.id, nowMs: NOW });
  assert.equal((await read(db, 'members', 'teman')).points, 500);
  await assert.rejects(cancelBooking(db, { bookingId: booking.id, uid: 'orang-lain', nowMs: NOW }), status(404));
  const tries = await Promise.allSettled([1, 2].map(() => cancelBooking(db, { bookingId: booking.id, uid: 'a', nowMs: NOW })));
  assert.equal(tries.filter((r) => r.status === 'fulfilled').length, 1);
  const member = await read(db, 'members', 'a');
  assert.deepEqual([member.points, member.totalNights, member.totalSpend, member.bookingsCount], [0, 0, 0, 0]);
  assert.equal((await read(db, 'members', 'teman')).points, 250);
  assert.equal((await read(db, 'payments', booking.id)).status, 'refund_pending');
  await book(db, 'b');
});

test('tamu tidak bisa batal online pada hari check-in, admin bisa', async () => {
  const db = new MemoryFirestore();
  const { booking } = await book(db, 'a');
  const day = Date.parse('2027-01-10T01:00:00Z');
  await assert.rejects(cancelBooking(db, { bookingId: booking.id, uid: 'a', nowMs: day }), status(409));
  assert.equal((await cancelBooking(db, { bookingId: booking.id, adminLabel: 'admin', nowMs: day })).booking.status, 'cancelled');
});

test('reservasi lama yang poinnya sudah terlanjur masuk ditarik saat batal', async () => {
  const db = new MemoryFirestore();
  await addMember(db, 'a', { points: 350, totalNights: 1, totalSpend: 1000000, bookingsCount: 1 });
  await db.collection('bookings').doc('lama').set({ ownerId: 'a', status: 'confirmed', checkIn: '2027-02-01', checkOut: '2027-02-02', nights: 1, totalPrice: 1000000, roomId: 'gbh-superior' });
  await cancelBooking(db, { bookingId: 'lama', uid: 'a', nowMs: NOW });
  assert.equal((await read(db, 'members', 'a')).points, 250);
});

test('padel: rebutan slot, poin setelah lunas, batal melepas semua jam', async () => {
  const db = new MemoryFirestore();
  await addMember(db, 'p0'); await addMember(db, 'p1');
  const input = { date: '2027-01-06', courtId: 'court-1', hours: [18, 19], playerPhone: '081200000000' };
  const res = await Promise.allSettled(['p0', 'p1'].map((id) => bookPadel(db, { user: user(id), input, nowMs: NOW })));
  const won = res.filter((r) => r.status === 'fulfilled');
  assert.equal(won.length, 1);
  const { booking } = won[0].value;
  assert.equal((await read(db, 'members', booking.ownerId)).points, 250);
  await settlePadel(db, { id: booking.id, adminLabel: 'admin', nowMs: NOW });
  await settlePadel(db, { id: booking.id, adminLabel: 'admin', nowMs: NOW });
  assert.equal((await read(db, 'members', booking.ownerId)).points, 250 + Math.floor(booking.totalPrice / 10000));
  const cancelled = await cancelPadel(db, { id: booking.id, uid: booking.ownerId, nowMs: NOW });
  assert.equal(cancelled.releasedSlots, 2);
  assert.equal((await read(db, 'members', booking.ownerId)).points, 250);
  await assert.rejects(bookPadel(db, { user: user('p0'), input: { ...input, date: '2027-01-05', hours: [9] }, nowMs: NOW }), status(400));
});

test('struk: poin baru masuk setelah petugas menyetujui, sekali saja', async () => {
  const db = new MemoryFirestore();
  const input = { mallId: 'basko-city-mall', tenant: 'Tenant Uji', receiptNumber: 'INV-0001', amount: 500000, purchaseDate: '2027-01-04' };
  await assert.rejects(submitReceipt(db, { user: user('a'), input, nowMs: NOW }), (e) => e.code === 'member_required');
  await addMember(db, 'a');
  const { receipt } = await submitReceipt(db, { user: user('a'), input, nowMs: NOW });
  assert.equal((await read(db, 'members', 'a')).points, 250);
  await assert.rejects(submitReceipt(db, { user: user('a'), input, nowMs: NOW }), status(409));
  const again = await submitReceipt(db, { user: user('a'), input: { ...input, tenant: 'Tenant Uji 2' }, nowMs: NOW });
  assert.equal(again.receipt.possibleDuplicate, true);
  await reviewReceipt(db, { id: receipt.id, decision: 'approve', adminLabel: 'admin', nowMs: NOW });
  await assert.rejects(reviewReceipt(db, { id: receipt.id, decision: 'approve', adminLabel: 'admin', nowMs: NOW }), status(409));
  assert.equal((await read(db, 'members', 'a')).points, 300);
});

test('pembayaran online mati kecuali dipilih sengaja dengan kunci lengkap', async () => {
  assert.equal(getGatewayConfig({ XENDIT_SECRET_KEY: 'x', XENDIT_WEBHOOK_TOKEN: 'y' }).activeProvider, 'none');
  assert.equal(getGatewayConfig({ PAYMENT_PROVIDER: 'xendit', XENDIT_SECRET_KEY: 'x' }).activeProvider, 'none');
  assert.equal(getGatewayConfig({ PAYMENT_PROVIDER: 'xendit', XENDIT_SECRET_KEY: 'x', XENDIT_WEBHOOK_TOKEN: 'y' }).activeProvider, 'xendit');
  assert.equal(resolvePaymentChannel('kanal-asal'), null);
  await assert.rejects(createGatewayPayment({ booking: { bookingCode: 'X' }, channel: ONLINE, baseUrl: '', cfg: getGatewayConfig({}) }));
});

test('mode demo ditolak di produksi, dan laptop tidak menyentuh data asli tanpa izin eksplisit', () => {
  assert.throws(() => createBackend({}, { BASKO_DEMO: '1', K_SERVICE: 'web' }));
  assert.throws(() => createBackend({}, { BASKO_DEMO: '1', NODE_ENV: 'production' }));
  assert.equal(createBackend({}, {}).mode, 'offline');
});

test('dua permintaan tagihan bersamaan: penyedia hanya dipanggil sekali dan kamar tetap ditahan', async () => {
  const db = new MemoryFirestore();
  const { booking } = await book(db, 'u1', {}, ONLINE);
  let calls = 0;
  const createInvoice = async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 30));
    return { provider: 'xendit', reference: `inv-${calls}`, status: 'pending', amount: booking.totalPrice, currency: 'IDR' };
  };
  const opened = await Promise.all([1, 2, 3].map(() => openPayment(db, booking, createInvoice, { stepMs: 5 })));
  assert.equal(calls, 1);
  assert.deepEqual(opened.map((p) => p.reference), ['inv-1', 'inv-1', 'inv-1']);
  assert.equal((await read(db, 'bookings', booking.id)).status, 'pending_payment');
});

test('tagihan gagal melepas kamar; yang menunggu terlalu lama tidak melepasnya', async () => {
  const db = new MemoryFirestore();
  const { booking } = await book(db, 'u1', {}, ONLINE);
  let fail;
  const first = openPayment(db, booking, () => new Promise((_, reject) => { fail = reject; }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  await assert.rejects(openPayment(db, booking, assert.fail, { waitMs: 10, stepMs: 5 }), status(409));
  assert.equal((await read(db, 'bookings', booking.id)).status, 'pending_payment');
  const quiet = console.error;
  console.error = () => {};
  fail(new Error('gangguan penyedia'));
  await assert.rejects(first, status(502));
  console.error = quiet;
  assert.equal((await read(db, 'bookings', booking.id)).status, 'expired');
});

test('batal saat tagihan sedang dibuat: tagihan tidak hidup lagi', async () => {
  const db = new MemoryFirestore();
  const { booking } = await book(db, 'u1', {}, ONLINE);
  const payment = await openPayment(db, booking, async () => {
    await cancelBooking(db, { bookingId: booking.id, uid: 'u1', nowMs: NOW });
    return { provider: 'xendit', reference: 'inv-x', status: 'pending', paidAt: null };
  });
  assert.equal(payment.status, 'cancelled');
  const late = await applyProviderEvent(db, { provider: 'xendit', bookingCode: booking.bookingCode, amount: booking.totalPrice, outcome: 'paid', reference: 'inv-x', nowMs: NOW });
  assert.equal(late.payment.status, 'refund_pending');
});

test('satu akun tidak bisa memborong kamar tanpa membayar', async () => {
  const db = new MemoryFirestore();
  await book(db, 'u1', { roomId: 'gbh-superior', roomsCount: 5 });
  await assert.rejects(book(db, 'u1', { roomId: 'gbh-deluxe' }), status(429));
  await assert.rejects(book(db, 'u2', { roomId: 'gbh-superior', checkIn: '2027-02-01', checkOut: '2027-03-31' }), status(429));
  const race = await Promise.allSettled([1, 2, 3].map(() => book(db, 'u3', { roomId: 'gbh-superior', roomsCount: 3 })));
  assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
});

test('petugas sudah mencatat lunas lalu tamu juga membayar online: tercatat sebagai pembayaran janggal', async () => {
  const db = new MemoryFirestore();
  const { booking, payment } = await onlineBooking(db, 'u1');
  await settlePayment(db, { bookingId: booking.id, details: { verifiedBy: 'petugas' }, nowMs: NOW });
  await applyProviderEvent(db, paidEvent(payment));
  await applyProviderEvent(db, paidEvent(payment));
  const incidents = (await db.collection('payment_incidents').get()).docs.map((d) => d.data().reason);
  assert.deepEqual(incidents, ['paid_twice']);
});

test('padel: slot yang dipesan ulang tidak menghapus catatan refund tamu sebelumnya', async () => {
  const db = new MemoryFirestore();
  const input = { date: '2027-01-10', courtId: 'court-1', hours: [19, 20], playerName: 'Tim A', playerPhone: '081200000001' };
  const { booking } = await bookPadel(db, { user: user('a'), input, nowMs: NOW });
  await settlePadel(db, { id: booking.id, adminLabel: 'petugas', nowMs: NOW });
  await cancelPadel(db, { id: booking.id, uid: 'a', nowMs: NOW });
  await bookPadel(db, { user: user('b'), input, nowMs: NOW });
  const owed = (await db.collection('padel_bookings').where('ownerId', '==', 'a').get()).docs.filter((d) => !d.data().parentSlotId);
  assert.equal(owed.length, 1);
  assert.equal(owed[0].data().paymentStatus, 'refund_pending');
  assert.equal((await markPadelRefunded(db, { id: owed[0].id, adminLabel: 'petugas', nowMs: NOW })).booking.paymentStatus, 'refunded');
  assert.equal((await read(db, 'padel_bookings', booking.id)).ownerId, 'b');
});

test('nomor struk yang ditolak bisa diajukan pemilik aslinya', async () => {
  const db = new MemoryFirestore();
  await addMember(db, 'usil');
  await addMember(db, 'asli');
  const input = { mallId: 'basko-city-mall', tenant: 'Tenant Uji', receiptNumber: 'INV-1', amount: 100000, purchaseDate: '2027-01-04' };
  const { receipt } = await submitReceipt(db, { user: user('usil'), input, nowMs: NOW });
  await assert.rejects(submitReceipt(db, { user: user('asli'), input, nowMs: NOW }), status(409));
  await reviewReceipt(db, { id: receipt.id, decision: 'reject', adminLabel: 'petugas', nowMs: NOW });
  assert.equal((await submitReceipt(db, { user: user('asli'), input, nowMs: NOW })).receipt.ownerId, 'asli');
});
