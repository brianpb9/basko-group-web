// Tes lewat HTTP ke server demo sungguhan (proses terpisah, data di memori).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { wibDate, addDays } from '../src/lib/wib.js';

const SERVER = fileURLToPath(new URL('../server.js', import.meta.url));
const XENDIT_TOKEN = 'token-webhook-uji';
const DUITKU = { DUITKU_MERCHANT_CODE: 'MUJI', DUITKU_API_KEY: 'kunci-uji' };
const children = [];

async function startServer(env = {}) {
  const child = spawn(process.execPath, [SERVER], {
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  children.push(child);
  return new Promise((resolve, reject) => {
    let log = '';
    const read = (chunk) => {
      log += chunk;
      const port = /localhost:(\d+)/.exec(log)?.[1];
      if (port) resolve(`http://127.0.0.1:${port}`);
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('exit', (code) => reject(new Error(`server berhenti (${code}): ${log}`)));
  });
}

let base;
async function call(path, { as, body, method = body ? 'POST' : 'GET', headers = {}, at = base } = {}) {
  const res = await fetch(at + path, {
    method,
    headers: {
      ...(as ? { Authorization: `Bearer demo:${as}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...headers
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // jawaban CSV atau HTML
  }
  return { status: res.status, body: json, text };
}

const today = wibDate();
let dayCursor = 10;
const nextStay = (nights = 1) => {
  const checkIn = addDays(today, (dayCursor += 7));
  return { checkIn, checkOut: addDays(checkIn, nights) };
};
const stay = (extra = {}) => ({
  roomId: 'gbh-superior',
  ratePlan: 'room_only',
  roomsCount: 1,
  adults: 2,
  children: 0,
  guestName: 'Tamu Uji',
  guestEmail: 'tamu@example.test',
  guestPhone: '081200000000',
  paymentChannel: 'pay_at_hotel',
  ...extra
});
const setQuota = (roomId, availableUnits) => call(`/api/admin/rooms/${roomId}`, { as: 'admin', method: 'PATCH', body: { availableUnits } });
const register = (as, body = {}) => call('/api/membership/register', { as, body: { name: `Member ${as}`, ...body } });
const me = async (as) => (await call('/api/membership/me', { as })).body.member;

before(async () => {
  base = await startServer({ BASKO_DEMO: '1', XENDIT_WEBHOOK_TOKEN: XENDIT_TOKEN, ...DUITKU });
  await call('/api/catalog');
});
after(() => children.forEach((c) => c.kill()));

test('20 tamu memesan kamar terakhir bersamaan: tepat satu yang berhasil', async () => {
  await setQuota('gbh-superior', 1);
  const dates = nextStay(2);
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => call('/api/bookings', { as: `rebutan-${i}`, body: stay(dates) })));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal(results.filter((r) => r.status === 409).length, 19);

  const winner = results.findIndex((r) => r.status === 201);
  const query = `/api/availability?checkIn=${dates.checkIn}&checkOut=${dates.checkOut}`;
  const left = async () => (await call(query)).body.availability.find((r) => r.roomId === 'gbh-superior').remainingUnits;
  assert.equal(await left(), 0);

  // Dibatalkan -> kamar kembali bisa dijual.
  const cancelled = await call(`/api/bookings/${results[winner].body.booking.id}/cancel`, { as: `rebutan-${winner}`, method: 'POST' });
  assert.equal(cancelled.status, 200);
  assert.equal(await left(), 1);
  assert.equal((await call('/api/bookings', { as: 'pengganti', body: stay(dates) })).status, 201);
  await setQuota('gbh-superior', 5);
});

test('klik ganda dengan kunci yang sama hanya membuat satu reservasi', async () => {
  const headers = { 'Idempotency-Key': 'klik-ganda-1' };
  const body = stay(nextStay());
  const [a, b] = await Promise.all([call('/api/bookings', { as: 'ganda', body, headers }), call('/api/bookings', { as: 'ganda', body, headers })]);
  assert.deepEqual([a.status, b.status].sort(), [200, 201]);
  assert.equal(a.body.booking.id, b.body.booking.id);
  assert.equal((await call('/api/my-bookings', { as: 'ganda' })).body.bookings.length, 1);
});

test('harga dari browser diabaikan; server memakai tarifnya sendiri', async () => {
  const body = stay(nextStay());
  const quote = (await call('/api/bookings/quote', { body })).body;
  const booked = await call('/api/bookings', { as: 'curang', body: { ...body, totalPrice: 1, nightlyRate: 1, status: 'confirmed', paymentStatus: 'paid' } });
  assert.equal(booked.body.booking.totalPrice, quote.totalPrice);
  assert.equal(booked.body.booking.paymentStatus, 'pay_at_hotel');
});

test('masukan yang salah ditolak, bukan diproses', async () => {
  const dates = nextStay();
  const cases = [
    [stay({ checkIn: addDays(today, -1), checkOut: addDays(today, 1) }), 400],
    [stay({ ...dates, roomId: 'tidak-ada' }), 400],
    [stay({ ...dates, paymentChannel: 'kanal-palsu' }), 400],
    [stay({ ...dates, adults: 9 }), 400],
    [stay({ ...dates, ratePlan: 'member_rate' }), 403]
  ];
  for (const [body, status] of cases) assert.equal((await call('/api/bookings', { as: 'salah', body })).status, status);
  assert.equal((await call('/api/bookings', { body: stay(dates) })).status, 401);
  const broken = await fetch(`${base}/api/bookings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{rusak' });
  assert.equal(broken.status, 400);
});

test('tamu tidak bisa melihat, membatalkan, atau melunasi reservasi orang lain', async () => {
  const mine = (await call('/api/bookings', { as: 'pemilik', body: stay({ ...nextStay(), paymentChannel: 'qris' }) })).body.booking;
  assert.equal(mine.status, 'pending_payment');
  assert.equal((await call(`/api/payments/${mine.id}`, { as: 'penyusup' })).status, 404);
  assert.equal((await call(`/api/bookings/${mine.id}/cancel`, { as: 'penyusup', method: 'POST' })).status, 404);
  assert.equal((await call(`/api/payments/${mine.id}/simulate-paid`, { as: 'penyusup', method: 'POST' })).status, 404);
  assert.equal((await call(`/api/admin/bookings/${mine.id}/mark-paid`, { as: 'pemilik', method: 'POST' })).status, 403);
  assert.equal((await call('/api/admin/overview', { as: 'pemilik' })).status, 403);
  assert.equal((await call('/api/admin/overview')).status, 401);
});

test('poin masuk sekali setelah lunas, lalu ditarik penuh saat batal', async () => {
  await register('poin');
  assert.equal((await me('poin')).points, 250);
  const { booking } = (await call('/api/bookings', { as: 'poin', body: stay({ ...nextStay(), paymentChannel: 'qris' }) })).body;
  assert.equal((await me('poin')).points, 250);

  await Promise.all([1, 2, 3].map(() => call(`/api/admin/bookings/${booking.id}/mark-paid`, { as: 'admin', method: 'POST' })));
  assert.equal((await me('poin')).points, 250 + Math.floor(booking.totalPrice / 10000));

  const cancels = await Promise.all([1, 2, 3].map(() => call(`/api/bookings/${booking.id}/cancel`, { as: 'poin', method: 'POST' })));
  assert.equal(cancels.filter((r) => r.status === 200).length, 1);
  assert.equal(cancels.find((r) => r.status === 200).body.payment.status, 'refund_pending');
  const after = await me('poin');
  assert.deepEqual([after.points, after.totalNights, after.totalSpend], [250, 0, 0]);
  assert.equal((await call(`/api/admin/bookings/${booking.id}/mark-paid`, { as: 'admin', method: 'POST' })).status, 409);
  assert.equal((await call(`/api/admin/bookings/${booking.id}/mark-refunded`, { as: 'admin', method: 'POST' })).body.payment.status, 'refunded');
});

test('referral karangan ditolak; yang asli baru dihitung setelah transaksi lunas', async () => {
  assert.equal((await register('korban', { referredBy: 'BASKO-ZZZZZZ' })).status, 400);
  await register('pengajak');
  const code = (await me('pengajak')).referralCode;
  assert.equal((await register('diajak', { referredBy: code })).status, 201);
  await register('diajak', { referredBy: code });
  assert.deepEqual([(await me('pengajak')).points, (await me('diajak')).points], [250, 250]);
  const { booking } = (await call('/api/bookings', { as: 'diajak', body: stay(nextStay()) })).body;
  await call(`/api/admin/bookings/${booking.id}/mark-paid`, { as: 'admin', method: 'POST' });
  assert.equal((await me('pengajak')).points, 500);
  assert.equal((await me('diajak')).points, 500 + Math.floor(booking.totalPrice / 10000));
});

test('kartu dari petugas menyatu dengan akun berdasarkan email terverifikasi', async () => {
  const issued = await call('/api/admin/members', { as: 'admin', body: { name: 'Tamu VIP', email: 'vip@example.test', tier: 'Gold', points: 900 } });
  assert.equal(issued.status, 201);
  const joined = (await register('vip')).body.member;
  assert.deepEqual([joined.code, joined.tier, joined.points], [issued.body.member.code, 'Gold', 900]);
  await register('kode-a');
  await register('kode-b');
  assert.notEqual((await me('kode-a')).code, (await me('kode-b')).code);
});

test('struk belanja tidak memberi poin sebelum disetujui petugas', async () => {
  const receipt = { mallId: 'basko-city-mall', tenant: 'Tenant Uji', receiptNumber: 'INV-7788', amount: 500000, purchaseDate: today };
  assert.equal((await call('/api/receipts/claim', { as: 'struk', body: receipt })).status, 403);
  await register('struk');
  const sent = await call('/api/receipts/claim', { as: 'struk', body: receipt });
  assert.equal(sent.body.receipt.status, 'pending_review');
  assert.equal((await me('struk')).points, 250);
  assert.equal((await call('/api/receipts/claim', { as: 'struk', body: receipt })).status, 409);
  const url = `/api/admin/receipts/${sent.body.receipt.id}`;
  assert.equal((await call(`${url}/review`, { as: 'struk', body: { decision: 'approve' } })).status, 403);
  await call(`${url}/review`, { as: 'admin', body: { decision: 'approve' } });
  assert.equal((await me('struk')).points, 300);
  await call(`${url}/revoke`, { as: 'admin', method: 'POST' });
  assert.equal((await call(`${url}/revoke`, { as: 'admin', method: 'POST' })).status, 409);
  assert.equal((await me('struk')).points, 250);
});

test('voucher mal: satu per orang, kode unik, hanya bisa ditukar sekali', async () => {
  const { promos } = (await call('/api/mall-promos')).body;
  const promoId = promos[0].id;
  assert.equal((await call('/api/vouchers/claim', { as: 'v1', body: { promoId: 'promo-karangan' } })).status, 404);
  const first = (await call('/api/vouchers/claim', { as: 'v1', body: { promoId } })).body.voucher;
  const again = (await call('/api/vouchers/claim', { as: 'v1', body: { promoId } })).body;
  const other = (await call('/api/vouchers/claim', { as: 'v2', body: { promoId } })).body.voucher;
  assert.equal(again.alreadyClaimed, true);
  assert.equal(again.voucher.voucherCode, first.voucherCode);
  assert.notEqual(other.voucherCode, first.voucherCode);
  assert.equal((await call('/api/admin/vouchers/redeem', { as: 'v1', body: { code: first.voucherCode } })).status, 403);
  const redeem = await Promise.all([1, 2].map(() => call('/api/admin/vouchers/redeem', { as: 'admin', body: { code: first.voucherCode } })));
  assert.deepEqual(redeem.map((r) => r.status).sort(), [200, 409]);
});

test('padel: slot tidak bisa dipesan dua kali, poin setelah dibayar di lokasi', async () => {
  await register('padel');
  const date = addDays(today, 5);
  const body = { date, courtId: 'court-1', hours: [19, 20], playerName: 'Tim Uji', playerPhone: '081200000001' };
  const results = await Promise.all(['padel', 'p2', 'p3', 'p4'].map((as) => call('/api/padel/bookings', { as, body })));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  const who = ['padel', 'p2', 'p3', 'p4'][results.findIndex((r) => r.status === 201)];
  const id = results.find((r) => r.status === 201).body.booking.id;
  await call(`/api/padel/bookings/${id}/cancel`, { as: who, method: 'POST' });
  const mine = (await call('/api/padel/bookings', { as: 'padel', body })).body.booking;
  assert.equal((await me('padel')).points, 250);
  await call(`/api/admin/padel/${mine.id}/mark-paid`, { as: 'admin', method: 'POST' });
  assert.equal((await me('padel')).points, 250 + Math.floor(mine.totalPrice / 10000));
  assert.equal((await call('/api/padel/bookings', { as: 'p2', body: { ...body, date: addDays(today, -1) } })).status, 400);
});

test('ajakan main padel tidak membocorkan ID akun atau nama lengkap', async () => {
  const made = await call('/api/padel/open-matches', { as: 'host', body: { title: 'Main santai', date: addDays(today, 3), startHour: 19, hostName: 'Budi Rahasia' } });
  assert.equal(made.status, 201);
  await call(`/api/padel/open-matches/${made.body.match.id}/join`, { as: 'teman', body: { playerName: 'Sari Tersembunyi' } });
  const list = await call('/api/padel/open-matches');
  assert.equal(list.body.matches.length, 1);
  for (const secret of ['demo-host', 'demo-teman', 'Rahasia', 'Tersembunyi', 'ownerId', 'uid']) assert.ok(!list.text.includes(secret), secret);
  assert.equal((await call('/api/padel/open-matches', { as: 'teman' })).body.matches[0].joined, true);
});

test('webhook palsu ditolak dan webhook yang tidak cocok tidak melunasi tagihan', async () => {
  const { booking } = (await call('/api/bookings', { as: 'webhook', body: stay({ ...nextStay(), paymentChannel: 'va_bca' }) })).body;
  const event = { id: 'inv-1', external_id: booking.bookingCode, status: 'PAID', amount: booking.totalPrice };
  assert.equal((await call('/api/webhooks/xendit', { body: event })).status, 401);
  assert.equal((await call('/api/webhooks/xendit', { body: event, headers: { 'x-callback-token': XENDIT_TOKEN } })).status, 409);
  const signature = crypto.createHash('md5').update(`MUJI1${booking.bookingCode}kunci-uji`).digest('hex');
  const duitku = { merchantCode: 'MUJI', amount: 1, merchantOrderId: booking.bookingCode, resultCode: '00', reference: 'x', signature };
  assert.equal((await call('/api/webhooks/duitku', { body: duitku })).status, 409);
  assert.equal((await call('/api/webhooks/duitku', { body: { ...duitku, signature: 'palsu' } })).status, 401);
  assert.equal((await call(`/api/payments/${booking.id}`, { as: 'webhook' })).body.payment.status, 'pending');
});

test('cek e-voucher butuh kode dan email yang cocok', async () => {
  const { booking } = (await call('/api/bookings', { as: 'cek', body: stay(nextStay()) })).body;
  assert.equal((await call('/api/bookings/lookup', { body: { code: booking.bookingCode, email: 'salah@example.test' } })).status, 404);
  const ok = await call('/api/bookings/lookup', { body: { code: booking.bookingCode, email: 'TAMU@example.test' } });
  assert.equal(ok.body.booking.status, 'confirmed');
  assert.ok(!ok.text.includes('081200000000'));
});

test('harga dan kuota yang diubah admin tidak ditimpa katalog bawaan', async () => {
  await call('/api/admin/rooms/gbh-deluxe', { as: 'admin', method: 'PATCH', body: { basePrice: 777000, availableUnits: 3 } });
  const room = (await call('/api/catalog')).body.rooms.find((r) => r.id === 'gbh-deluxe');
  assert.deepEqual([room.basePrice, room.availableUnits], [777000, 3]);
  assert.ok((await call('/api/catalog')).body.rooms.every((r) => r.propertyId === 'grand-basko-hotel'));
});

test('ekspor CSV tidak menjalankan rumus dari nama tamu', async () => {
  await call('/api/bookings', { as: 'rumus', body: stay({ ...nextStay(), guestName: '=HYPERLINK("x")' }) });
  const csv = (await call('/api/admin/bookings-export?format=csv', { as: 'admin' })).text;
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
});

test('tahanan kamar yang tidak dibayar lepas sendiri', async () => {
  const at = await startServer({ BASKO_DEMO: '1', DEMO_HOLD_MS: '400' });
  await call('/api/catalog', { at });
  await call('/api/admin/rooms/gbh-superior', { at, as: 'admin', method: 'PATCH', body: { availableUnits: 1 } });
  const body = stay({ ...nextStay(), paymentChannel: 'qris' });
  const held = await call('/api/bookings', { at, as: 'lupa', body });
  assert.equal(held.status, 201);
  assert.equal((await call('/api/bookings', { at, as: 'lain', body })).status, 409);
  await new Promise((r) => setTimeout(r, 500));
  assert.equal((await call(`/api/payments/${held.body.booking.id}/simulate-paid`, { at, as: 'lupa', method: 'POST' })).status, 409);
  assert.equal((await call('/api/bookings', { at, as: 'lain', body })).status, 201);
  assert.equal((await call(`/api/payments/${held.body.booking.id}`, { at, as: 'lupa' })).body.booking.status, 'expired');
});

test('tanpa mode demo: tidak ada simulasi bayar, token demo, atau data bohongan', async () => {
  const at = await startServer();
  assert.equal((await call('/api/health', { at })).body.mode, 'offline');
  assert.equal((await call('/api/payments/x/simulate-paid', { at, as: 'admin', method: 'POST' })).status, 404);
  assert.equal((await call('/api/bookings', { at, as: 'admin', body: stay(nextStay()) })).status, 503);
  assert.equal((await call('/api/availability?checkIn=2027-01-10&checkOut=2027-01-11', { at })).status, 503);
  assert.deepEqual((await call('/api/mall-promos', { at })).body.promos, []);
  assert.deepEqual((await call('/api/payment-methods', { at })).body.channels.map((c) => c.id), ['pay_at_hotel']);
  await assert.rejects(startServer({ BASKO_DEMO: '1', K_SERVICE: 'produksi' }));
});

test('berkas aset lama dijawab 404, bukan halaman HTML', async () => {
  const res = await call('/assets/BookingModal-lama.js');
  assert.equal(res.status, 404);
  assert.ok(!res.text.includes('<html'));
});

test('data ngawur tidak pernah membuat server gagal', async () => {
  const posts = [
    '/api/promo/validate', '/api/bookings/quote', '/api/bookings/lookup', '/api/bookings', '/api/bookings/x%2Fy/cancel',
    '/api/bookings/__x__/checkin', '/api/webhooks/xendit', '/api/webhooks/duitku', '/api/padel/bookings',
    '/api/padel/open-matches', '/api/padel/open-matches/a%2Fb/join', '/api/shuttle/book', '/api/shuttle/x%2Fy/cancel',
    '/api/padel/waitlist', '/api/receipts/claim', '/api/vouchers/claim', '/api/inquiries'
  ];
  const junk = [[], {}, { roomId: {}, checkIn: [], checkOut: 9e99, promoId: '../x', roomsCount: 1e9, hours: [1e9, 'x'], date: '2026-99-99', seats: -5, tenantId: 'a/b', code: 'a/b' }];
  for (const path of posts) {
    for (const body of junk) {
      const res = await call(path, { as: 'ngawur', body });
      assert.ok(res.status < 500, `${path} ${JSON.stringify(body)} → ${res.status}`);
    }
  }
  assert.equal((await call('/api/payments/a%2Fb', { as: 'ngawur' })).status, 404);
  assert.ok((await call('/api/availability?checkIn=2027-01-01&checkOut=9999-01-01')).status < 500);
});

test('shuttle: satu akun satu reservasi per jadwal, tidak bisa jauh hari, batal hanya sebelum naik', async () => {
  const { routes } = (await call('/api/shuttle/availability')).body;
  const body = { date: addDays(today, 2), routeId: routes[0].id, departureTime: routes[0].departures[0], seats: 4, passengerName: 'Tamu Uji' };
  const tries = await Promise.all([1, 2, 3].map(() => call('/api/shuttle/book', { as: 'naik', body })));
  assert.deepEqual(tries.map((r) => r.status).sort(), [201, 409, 409]);
  assert.equal((await call('/api/shuttle/book', { as: 'naik', body: { ...body, date: '2099-01-01' } })).status, 400);
  const { id } = tries.find((r) => r.status === 201).body.reservation;
  assert.equal((await call(`/api/admin/shuttle/${id}/boarded`, { as: 'admin', method: 'POST' })).body.reservation.status, 'boarded');
  assert.equal((await call(`/api/shuttle/${id}/cancel`, { as: 'naik', method: 'POST' })).status, 409);
});

const eventInput = (extra = {}) => ({
  mallId: 'bpc-padel', title: 'Uji Turnamen', location: 'Lapangan uji', dateLabel: 'Sabtu · 10.00 WIB', desc: 'Deskripsi uji event.',
  startIso: `${addDays(today, 5)}T10:00:00+07:00`, endIso: `${addDays(today, 5)}T17:00:00+07:00`, ...extra
});

test('event: tanggal wajib masuk akal dan tempat harus dikenal', async () => {
  for (const bad of [{ mallId: 'mal-lain' }, { startIso: 'ngawur' }, { endIso: '' }, { endIso: `${addDays(today, 4)}T10:00:00+07:00` }, { quota: -1 }, { quota: 'banyak' }]) {
    assert.equal((await call('/api/admin/mall-events', { as: 'admin', body: eventInput(bad) })).status, 400, JSON.stringify(bad));
  }
  assert.equal((await call('/api/admin/mall-events', { as: 'tamu-a', body: eventInput() })).status, 403);
});

test('event: batal daftar mengikuti jadwal terbaru dari petugas', async () => {
  const { event } = (await call('/api/admin/mall-events', { as: 'admin', body: eventInput() })).body;
  const edit = (body) => call(`/api/admin/mall-events/${event.id}`, { as: 'admin', method: 'PATCH', body });
  const cancel = () => call(`/api/events/${event.id}/cancel`, { as: 'pendaftar-jadwal', method: 'POST' });
  assert.equal((await call(`/api/events/${event.id}/register`, { as: 'pendaftar-jadwal', body: { name: 'Jadwal', seats: 1 } })).status, 201);
  const past = { startIso: `${addDays(today, -2)}T10:00:00+07:00`, endIso: `${addDays(today, -2)}T17:00:00+07:00` };
  assert.equal((await edit(eventInput(past))).status, 200);
  assert.equal((await cancel()).status, 409);
  assert.equal((await edit(eventInput({ startIso: '', endIso: '' }))).status, 200);
  const mine = (await call('/api/my-bookings', { as: 'pendaftar-jadwal' })).body.eventRegistrations[0];
  assert.equal(mine.startIso, '');
  assert.equal((await cancel()).body.registration.status, 'cancelled');
});

test('event: kuota tidak bisa jebol saat 15 orang mendaftar bersamaan', async () => {
  const { event } = (await call('/api/admin/mall-events', { as: 'admin', body: eventInput({ quota: 5 }) })).body;
  const path = `/api/events/${event.id}/register`;
  const results = await Promise.all(Array.from({ length: 15 }, (_, i) => call(path, { as: `pendaftar${i}`, body: { name: `Orang ${i}`, seats: 1 } })));
  assert.equal(results.filter((r) => r.status === 201).length, 5);
  assert.equal(results.filter((r) => r.status === 409).length, 10);
  const winner = results.findIndex((r) => r.status === 201);
  const again = await call(path, { as: `pendaftar${winner}`, body: { name: 'Orang', seats: 1 } });
  assert.equal(again.body.alreadyRegistered, true);
  assert.equal(again.body.registration.code, results[winner].body.registration.code);

  assert.equal((await call(`/api/events/${event.id}/cancel`, { as: `pendaftar${winner}`, method: 'POST' })).body.registration.status, 'cancelled');
  await call(`/api/events/${event.id}/cancel`, { as: `pendaftar${winner}`, method: 'POST' });
  const publicEvent = (await call('/api/mall-events')).body.events.find((e) => e.id === event.id);
  assert.equal(publicEvent.registeredSeats, 4);
  assert.equal((await call(path, { as: 'pendaftar-telat', body: { name: 'Telat', seats: 2 } })).status, 409);
  assert.equal((await call(path, { as: 'pendaftar-telat', body: { name: 'Telat', seats: 1 } })).status, 201);

  await call(`/api/admin/mall-events/${event.id}`, { as: 'admin', method: 'DELETE' });
  const mine = (await call('/api/my-bookings', { as: 'pendaftar-telat' })).body.eventRegistrations;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].status, 'event_cancelled');
});

test('event: belum ada tanggal, sudah lewat, atau jumlah ngawur ditolak', async () => {
  const make = async (extra) => (await call('/api/admin/mall-events', { as: 'admin', body: eventInput(extra) })).body.event.id;
  const undated = await make({ startIso: '', endIso: '' });
  const past = await make({ startIso: `${addDays(today, -3)}T10:00:00+07:00`, endIso: `${addDays(today, -3)}T12:00:00+07:00` });
  const open = await make({});
  const hidden = await make({ active: false });
  assert.equal((await call(`/api/events/${undated}/register`, { as: 'tamu-a', body: { name: 'Tamu' } })).status, 409);
  assert.equal((await call(`/api/events/${past}/register`, { as: 'tamu-a', body: { name: 'Tamu' } })).status, 409);
  assert.equal((await call(`/api/events/${hidden}/register`, { as: 'tamu-a', body: { name: 'Tamu' } })).status, 404);
  for (const seats of [0, 7, 1.5, 'dua', -1]) assert.equal((await call(`/api/events/${open}/register`, { as: 'tamu-a', body: { name: 'Tamu', seats } })).status, 400);
  assert.equal((await call(`/api/events/${open}/register`, { body: { name: 'Tamu' } })).status, 401);
  assert.equal((await call(`/api/events/${open}/cancel`, { as: 'tamu-b', method: 'POST' })).status, 404);
});

test('ajakan main dibatasi per akun dan bisa dihapus admin', async () => {
  const make = (date) => call('/api/padel/open-matches', { as: 'ramai', body: { title: 'Main lagi', date, startHour: 19 } });
  assert.equal((await make('2099-01-01')).status, 400);
  const made = await Promise.all([1, 2, 3, 4, 5].map(() => make(addDays(today, 4))));
  assert.equal(made.filter((r) => r.status === 201).length, 3);
  const id = made.find((r) => r.status === 201).body.match.id;
  assert.equal((await call(`/api/admin/padel/open-matches/${id}`, { as: 'ramai', method: 'DELETE' })).status, 403);
  assert.equal((await call(`/api/admin/padel/open-matches/${id}`, { as: 'admin', method: 'DELETE' })).status, 200);
});

test('jawaban ke tamu tidak memuat email petugas, dan alamat palsu tidak masuk ke halaman', async () => {
  const { booking } = (await call('/api/bookings', { as: 'rahasia', body: stay(nextStay()) })).body;
  await call(`/api/admin/bookings/${booking.id}/mark-paid`, { as: 'admin', method: 'POST' });
  for (const path of ['/api/my-bookings', `/api/payments/${booking.id}`]) {
    assert.ok(!(await call(path, { as: 'rahasia' })).text.includes('admin@example.test'), path);
  }
  const page = await call('/', { headers: { 'X-Forwarded-Host': 'jahat.example' } });
  assert.ok(!page.text.includes('jahat.example'));
});
