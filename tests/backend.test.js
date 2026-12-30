import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jsqr from 'jsqr';
import { qrMatrix } from '../src/lib/qr.js';

import {
  SEED_ROOMS,
  SEED_TENANTS,
  SEED_MALL_PROMOS,
  TENANT_LOGO_PRESETS,
  SEED_MALL_EVENTS,
  BOOKING_ADDONS,
  BPC_PADEL
} from '../src/data/seedData.js';
import { getTenantBrandInfo, TENANT_BRAND_REGISTRY } from '../src/data/tenantBrands.js';
import {
  calcExactNights,
  datesOverlap,
  computeMemberTier,
  computeAuthoritativeQuote,
  evaluatePromoCode,
  validateGuestPayload,
  validateInquiryPayload,
  getPadelHourPrice,
  findRoomById
} from '../src/server/bookingService.js';
import {
  PAYMENT_CHANNELS,
  resolvePaymentChannel,
  createGatewayPayment,
  getGatewayConfig,
  verifyXenditWebhook,
  verifyDuitkuWebhook,
  buildPmsBookingPayload
} from '../src/server/paymentGateway.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

test('Date math & half-open hotel overlap checks', () => {
  assert.equal(calcExactNights('2027-01-10', '2027-01-12'), 2);
  assert.equal(calcExactNights('2027-01-10', '2027-01-10'), null);
  assert.equal(calcExactNights('2027-01-12', '2027-01-10'), null);
  assert.equal(calcExactNights('2027-02-30', '2027-03-02'), null);
  // Checkout on same day as next check-in does NOT overlap
  assert.equal(datesOverlap('2027-01-10', '2027-01-12', '2027-01-12', '2027-01-14'), false);
  // Overlapping stay dates DO overlap
  assert.equal(datesOverlap('2027-01-10', '2027-01-13', '2027-01-12', '2027-01-14'), true);
});

test('Basko Privilege tier progression thresholds', () => {
  assert.equal(computeMemberTier(0, 0), 'Classic');
  assert.equal(computeMemberTier(4, 0), 'Silver');
  assert.equal(computeMemberTier(0, 7500000), 'Silver');
  assert.equal(computeMemberTier(10, 0), 'Gold');
  assert.equal(computeMemberTier(20, 0), 'Platinum');
  assert.equal(computeMemberTier(1, 40000000), 'Platinum');
});

test('Authoritative quote covers rate plans, ecosystem bundles, promo codes, 11% tax, and points', () => {
  const room = findRoomById(SEED_ROOMS[0].id);
  assert.ok(room, 'First seed room must exist');

  // 1) Room Only + Stay+Play Ecosystem Bundle + PADANG10
  const q1 = computeAuthoritativeQuote({
    room,
    ratePlan: 'room_only',
    checkIn: '2027-02-10',
    checkOut: '2027-02-12',
    roomsCount: 1,
    addonIds: ['bundle_stay_play'],
    promoCode: 'PADANG10'
  });
  assert.equal(q1.error, undefined);
  assert.equal(q1.nights, 2);
  const expectedRoomSub = room.basePrice * 2;
  const expectedPromo = Math.min(Math.round(expectedRoomSub * 0.1), 250000);
  const expectedBundle = BOOKING_ADDONS.find((a) => a.id === 'bundle_stay_play').price;
  assert.equal(q1.addonsTotal, expectedBundle);
  assert.equal(q1.promoDiscount, expectedPromo);
  assert.equal(q1.subtotal, expectedRoomSub + expectedBundle - expectedPromo);
  assert.equal(q1.taxAndService, Math.round(q1.subtotal * 0.11));
  assert.equal(q1.totalPrice, q1.subtotal + q1.taxAndService);
  assert.equal(q1.pointsEarned, Math.floor(q1.totalPrice / 10000));

  // 2) Ultimate Bundle + CORPSUMBAR (-15% max 400k)
  const q2 = computeAuthoritativeQuote({
    room,
    ratePlan: 'member_rate',
    memberTier: 'Platinum',
    checkIn: '2027-02-10',
    checkOut: '2027-02-13',
    roomsCount: 2,
    addonIds: ['bundle_ultimate', 'bundle_ultimate'], // deduplicated
    promoCode: 'corpsumbar'
  });
  assert.equal(q2.error, undefined);
  assert.equal(q2.addons.length, 1);
  assert.equal(q2.promoCode, 'CORPSUMBAR');
  assert.equal(q2.promoDiscount, 400000);

  // 3) BASKOWEEKEND requires min 2 nights
  const promoFail = evaluatePromoCode('BASKOWEEKEND', { roomSubtotal: 1000000, nights: 1 });
  assert.equal(promoFail.applied, false);
  assert.ok(promoFail.error);
  const promoPass = evaluatePromoCode('BASKOWEEKEND', { roomSubtotal: 1800000, nights: 2 });
  assert.equal(promoPass.applied, true);
  assert.equal(promoPass.promoDiscount, 150000);

  // 4) Invalid inputs rejected cleanly
  assert.ok(
    computeAuthoritativeQuote({
      room,
      ratePlan: 'invalid_plan',
      checkIn: '2027-02-10',
      checkOut: '2027-02-11'
    }).error
  );
  assert.ok(
    computeAuthoritativeQuote({
      room,
      ratePlan: 'room_only',
      checkIn: '2027-02-10',
      checkOut: '2027-02-11',
      roomsCount: 9
    }).error
  );
});

test('Guest, Inquiry, and BPC Padel validators & pricing', () => {
  const badGuest = validateGuestPayload({ guestName: 'A', guestEmail: 'not-email', guestPhone: '123' });
  assert.ok(badGuest.error);

  const okGuest = validateGuestPayload({
    guestName: 'Budi Santoso',
    guestEmail: 'budi@example.com',
    guestPhone: '08123456789',
    paymentMethod: 'virtual_account',
    adults: 2,
    children: 1
  });
  assert.equal(okGuest.error, undefined);
  assert.equal(okGuest.guestName, 'Budi Santoso');

  const okInq = validateInquiryPayload({
    inquiryType: 'corporate_mice',
    propertyName: 'Grand Basko Hotel — Grand Ballroom',
    contactName: 'Rina',
    contactEmail: 'rina@bumn.go.id',
    contactPhone: '0811667788',
    eventDate: '2027-04-15',
    estimatedGuests: 250,
    notes: 'Rapat kerja regional Sumatera Barat 2 hari.'
  });
  assert.equal(okInq.error, undefined);

  assert.equal(getPadelHourPrice(8).price, 280000);
  assert.equal(getPadelHourPrice(14).price, 290000);
  assert.equal(getPadelHourPrice(19).price, 350000);
});

test('Payment gateway channel resolution, demo creation, webhook verification & PMS payload', async () => {
  assert.ok(PAYMENT_CHANNELS.length >= 8);
  assert.equal(resolvePaymentChannel('qris').id, 'qris');
  assert.equal(resolvePaymentChannel('', 'credit_card').id, 'credit_card');
  assert.equal(resolvePaymentChannel('unknown', 'pay_at_hotel'), null);

  const mockBooking = {
    id: 'bk_test_1',
    bookingCode: 'BSK-2612-9001',
    ownerId: 'uid_test',
    propertyId: 'grand-basko-hotel',
    propertyName: 'Grand Basko Hotel Padang',
    roomId: SEED_ROOMS[0].id,
    roomName: SEED_ROOMS[0].name,
    ratePlan: 'room_only',
    ratePlanLabel: 'Room Only',
    checkIn: '2027-03-01',
    checkOut: '2027-03-03',
    nights: 2,
    roomsCount: 1,
    adults: 2,
    children: 0,
    guestName: 'Test Guest',
    guestEmail: 'guest@example.com',
    guestPhone: '081270001122',
    subtotal: 1500000,
    discount: 0,
    taxAndService: 165000,
    totalPrice: 1665000,
    status: 'confirmed',
    paymentMethod: 'virtual_account'
  };

  const cfg = getGatewayConfig({ BASKO_DEMO: '1' });
  const demoPay = await createGatewayPayment({ booking: mockBooking, channel: resolvePaymentChannel('va_bca'), baseUrl: '', cfg });
  assert.equal(demoPay.status, 'pending');
  // Demo tidak boleh memunculkan nomor VA atau QRIS yang bisa dikira tujuan transfer.
  assert.equal(demoPay.vaNumber, null);
  assert.equal(demoPay.qrString, null);

  const pmsPayload = buildPmsBookingPayload(mockBooking, demoPay, 'reservation.created');
  assert.equal(pmsPayload.property.code, 'GBH-PDG');
  assert.equal(pmsPayload.pricing.totalPrice, 1665000);

  // Webhook verification tests (with temporary env vars restored cleanly)
  const prevXendit = process.env.XENDIT_WEBHOOK_TOKEN;
  const prevDuitkuCode = process.env.DUITKU_MERCHANT_CODE;
  const prevDuitkuKey = process.env.DUITKU_API_KEY;
  try {
    process.env.XENDIT_WEBHOOK_TOKEN = 'test_xnd_token_123';
    assert.equal(verifyXenditWebhook('test_xnd_token_123').ok, true);
    assert.equal(verifyXenditWebhook('wrong_token').ok, false);

    process.env.DUITKU_MERCHANT_CODE = 'DS99999';
    process.env.DUITKU_API_KEY = 'secret_key_abc';
    const sig = crypto
      .createHash('md5')
      .update('DS999991665000BSK-2612-9001secret_key_abc')
      .digest('hex');
    assert.equal(
      verifyDuitkuWebhook({
        merchantCode: 'DS99999',
        amount: '1665000',
        merchantOrderId: 'BSK-2612-9001',
        signature: sig
      }).ok,
      true
    );
    assert.equal(
      verifyDuitkuWebhook({
        merchantCode: 'DS99999',
        amount: '1665000',
        merchantOrderId: 'BSK-2612-9001',
        signature: 'deadbeef'
      }).ok,
      false
    );
  } finally {
    if (prevXendit === undefined) delete process.env.XENDIT_WEBHOOK_TOKEN;
    else process.env.XENDIT_WEBHOOK_TOKEN = prevXendit;
    if (prevDuitkuCode === undefined) delete process.env.DUITKU_MERCHANT_CODE;
    else process.env.DUITKU_MERCHANT_CODE = prevDuitkuCode;
    if (prevDuitkuKey === undefined) delete process.env.DUITKU_API_KEY;
    else process.env.DUITKU_API_KEY = prevDuitkuKey;
  }
});

test('Catalog, tenant promos, events, brand URLs & disk visual assets integrity', () => {
  const tenantIds = new Set(SEED_TENANTS.map((t) => t.id));
  assert.ok(SEED_TENANTS.length >= 110, `Expected >=110 tenants, got ${SEED_TENANTS.length}`);
  assert.equal(tenantIds.has('bgm-15'), false, 'Tenant yang tidak diperpanjang tidak boleh tampil');
  assert.ok(SEED_ROOMS.every((r) => r.propertyId === 'grand-basko-hotel'), 'Resort belum boleh dijual');
  // Isi contoh wajib bertanda contoh dan tidak memakai merek sungguhan.
  for (const item of [...SEED_MALL_PROMOS, ...SEED_MALL_EVENTS]) assert.equal(item.sample, true);
  for (const s of BPC_PADEL.sessions) assert.equal(getPadelHourPrice(Number(s.time.slice(0, 2))).price, s.price);

  // Every logo preset SVG must exist on disk and be valid SVG
  assert.ok(TENANT_LOGO_PRESETS.length >= 28, `Expected >=28 SVG presets, got ${TENANT_LOGO_PRESETS.length}`);
  for (const preset of TENANT_LOGO_PRESETS) {
    const diskPath = path.join(ROOT_DIR, 'public', preset.logoUrl);
    assert.ok(fs.existsSync(diskPath), `Missing SVG logo preset: ${preset.logoUrl}`);
    const content = fs.readFileSync(diskPath, 'utf8');
    assert.ok(content.includes('<svg'), `Invalid SVG content in ${preset.logoUrl}`);
  }

  // Physical Nano Banana metal VIP card & Executive Free Shuttle photo must exist on disk
  const vipCardPath = path.join(ROOT_DIR, 'public', 'images', 'basko-privilege-card-v20.jpg');
  assert.ok(fs.existsSync(vipCardPath), 'Nano Banana physical metal VIP card missing');
  assert.ok(fs.statSync(vipCardPath).size > 20000, 'VIP card image unexpectedly tiny');

  const shuttleImgPath = path.join(ROOT_DIR, 'public', 'images', 'basko-free-shuttle.jpg');
  assert.ok(fs.existsSync(shuttleImgPath), 'Executive Free Shuttle photo missing');
  assert.ok(fs.statSync(shuttleImgPath).size > 20000, 'Executive Free Shuttle photo unexpectedly tiny');

  // Official brand URLs resolve cleanly to https://
  assert.ok(TENANT_BRAND_REGISTRY.length >= 50);
  const uniqlo = getTenantBrandInfo('UNIQLO');
  assert.equal(uniqlo.logoUrl, '/images/logos/uniqlo.svg');
  assert.ok(uniqlo.websiteUrl.startsWith('https://'));

  // Zero Haluan / Media references in catalog
  const dump = JSON.stringify({ SEED_ROOMS, SEED_MALL_PROMOS, SEED_MALL_EVENTS }).toLowerCase();
  assert.equal(dump.includes('haluan'), false, 'Catalog must not contain Haluan/Media');
});

test('Courtside multi-slot padel quote, equipment add-ons, member -10% & split-bill-4 math', async () => {
  const { computePadelQuote, PADEL_ADDONS } = await import('../src/server/bookingService.js');
  assert.equal(PADEL_ADDONS.length, 3);

  // 2 contiguous Prime Night hours (19:00-21:00) + 2 rackets + 1 tube of balls as Member
  const q = computePadelQuote({
    hours: [20, 19],
    isMember: true,
    addons: { racket: 2, balls: 1, coach: 0 }
  });
  assert.equal(q.error, undefined);
  assert.equal(q.durationHours, 2);
  assert.equal(q.timeLabel, '19:00–21:00');
  assert.equal(q.courtSubtotal, 700000);
  assert.equal(q.memberDiscount, 70000);
  assert.equal(q.addonsTotal, 2 * 45000 + 85000);
  assert.equal(q.totalPrice, 700000 - 70000 + 175000);
  assert.equal(q.perPlayer4, Math.ceil(q.totalPrice / 4));
  assert.equal(q.pointsEarned, Math.floor(q.totalPrice / 10000));

  // Rejects >4 hours
  assert.ok(computePadelQuote({ hours: [16, 17, 18, 19, 20] }).error);
});

test('Basko Free Shuttle schedule & live WIB next-departure calculation', async () => {
  const { FREE_SHUTTLE_INFO, getNextShuttleDeparture } = await import('../src/data/shuttleSchedule.js');
  assert.equal(FREE_SHUTTLE_INFO.routes.length, 2);
  assert.equal(FREE_SHUTTLE_INFO.fareLabel.includes('GRATIS'), true);

  // At 05:15 UTC = 12:15 WIB -> next departure from Hotel/BGM (10:00, 11:30, 13:00...) must be 13:00
  const middayUtc = new Date('2027-01-15T05:15:00Z');
  const next1 = getNextShuttleDeparture(FREE_SHUTTLE_INFO.routes[0].departures, middayUtc);
  assert.equal(next1.time, '13:00');
  assert.equal(next1.isTomorrow, false);

  // At 15:00 UTC = 22:00 WIB -> past last bus, wraps to tomorrow's 10:00
  const lateUtc = new Date('2027-01-15T15:00:00Z');
  const next2 = getNextShuttleDeparture(FREE_SHUTTLE_INFO.routes[0].departures, lateUtc);
  assert.equal(next2.time, '10:00');
  assert.equal(next2.isTomorrow, true);
});

test('Kode QR bisa dipindai dan berisi kode yang benar', () => {
  for (const code of ['BSK-2701-K7M2QX', 'https://example.test/v?c=BPC-2701-ABCDEF']) {
    const { size, isDark } = qrMatrix(code);
    const scale = 4, quiet = 4, side = (size + quiet * 2) * scale;
    const px = new Uint8ClampedArray(side * side * 4).fill(255);
    for (let y = 0; y < side; y += 1) for (let x = 0; x < side; x += 1) {
      const r = Math.floor(y / scale) - quiet, c = Math.floor(x / scale) - quiet;
      if (r >= 0 && c >= 0 && r < size && c < size && isDark(r, c)) px.fill(0, (y * side + x) * 4, (y * side + x) * 4 + 3);
    }
    assert.equal((jsqr.default || jsqr)(px, side, side)?.data, code);
  }
});

test('Aturan Firestore menutup semua tulisan dari browser', () => {
  const rules = fs.readFileSync(path.join(ROOT_DIR, 'firestore.rules'), 'utf8');
  const grants = rules.match(/allow [^;]+;/g);
  assert.ok(grants.length >= 8);
  for (const g of grants) if (/write|create|update|delete/.test(g)) assert.match(g, /: if false;$/);
});

test('Every MEDIA.<key> referenced across src/ exists in seedData.MEDIA and on disk', async () => {
  const { MEDIA } = await import('../src/data/seedData.js');
  const srcFiles = [
    path.join(ROOT_DIR, 'src', 'App.jsx'),
    ...fs
      .readdirSync(path.join(ROOT_DIR, 'src', 'components'))
      .filter((f) => f.endsWith('.jsx') || f.endsWith('.js'))
      .map((f) => path.join(ROOT_DIR, 'src', 'components', f))
  ];
  const refRegex = /\bMEDIA\.([A-Za-z0-9_]+)/g;
  for (const file of srcFiles) {
    const code = fs.readFileSync(file, 'utf8');
    let m;
    while ((m = refRegex.exec(code)) !== null) {
      const key = m[1];
      assert.ok(MEDIA[key], `Undefined MEDIA.${key} referenced in ${path.basename(file)}`);
      if (MEDIA[key].primary?.startsWith('/')) {
        const diskPath = path.join(ROOT_DIR, 'public', MEDIA[key].primary);
        assert.ok(fs.existsSync(diskPath), `Missing MEDIA.${key}.primary on disk: ${MEDIA[key].primary}`);
      }
    }
  }
});
