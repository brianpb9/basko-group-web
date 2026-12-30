import crypto from 'node:crypto';
import { SEED_ROOMS, BOOKING_ADDONS } from '../data/seedData.js';

export const RATE_PLANS = {
  room_only: { id: 'room_only', label: 'Room Only · Tarif Fleksibel', priceKey: 'basePrice' },
  member_rate: { id: 'member_rate', label: 'Basko Privilege Member (-12%)', priceKey: 'memberPrice' },
  breakfast: { id: 'breakfast', label: 'Termasuk Sarapan Bajamba', priceKey: 'breakfastPrice' },
  stay_shop: { id: 'stay_shop', label: 'Paket Stay & Shop Basko Mall', priceKey: 'stayShopPrice' }
};

export const ALLOWED_PAYMENT_METHODS = new Set(['pay_at_hotel', 'virtual_account', 'credit_card']);

export const ALLOWED_INQUIRY_TYPES = new Set(['ballroom_wedding', 'corporate_mice', 'mall_leasing']);

export const ALLOWED_INQUIRY_VENUES = new Set([
  'Grand Basko Hotel — Grand Ballroom',
  'Grand Basko Hotel — Bajamba Restaurant & Wellness',
  'Basko City Resort — Event & Sky Lounge',
  'Basko City Mall — Leasing & Atrium Event',
  'Basko Grand Mall — Leasing & Atrium Event'
]);

const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const ISO_DATE_RE = /^20[2-9][0-9]-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;

export function parseIsoDateUTC(val) {
  if (typeof val !== 'string' || !ISO_DATE_RE.test(val)) return null;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt;
}

export function calcExactNights(checkIn, checkOut) {
  const start = parseIsoDateUTC(checkIn);
  const end = parseIsoDateUTC(checkOut);
  if (!start || !end) return null;
  const diffMs = end.getTime() - start.getTime();
  if (diffMs <= 0) return null;
  const nights = Math.round(diffMs / 86400000);
  if (nights < 1 || nights > 90) return null;
  return nights;
}

export function datesOverlap(startA, endA, startB, endB) {
  // Standard hotel half-open interval [checkIn, checkOut): overlap iff startA < endB && startB < endA
  return startA < endB && startB < endA;
}

export function generateBookingCode() {
  const d = new Date();
  const yy = String(d.getUTCFullYear()).slice(-2);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const rand = crypto.randomInt(1000, 9999);
  return `BSK-${yy}${mm}-${rand}`;
}

export function computeMemberTier(totalNights = 0, totalSpend = 0) {
  if (totalNights >= 20 || totalSpend >= 40000000) return 'Platinum';
  if (totalNights >= 10 || totalSpend >= 20000000) return 'Gold';
  if (totalNights >= 4 || totalSpend >= 7500000) return 'Silver';
  return 'Classic';
}

export function makeMemberCode(uid, seedFallback = '') {
  const clean = String(uid || seedFallback || 'BASKO').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const tail = (clean.slice(-4) || '8824').padStart(4, '0');
  return `BSK-CL-${tail}`;
}

export const PROMO_CODES = [
  {
    code: 'PADANG10',
    label: 'Staycation Padang -10%',
    type: 'percent',
    value: 10,
    maxDiscount: 250000,
    minNights: 1,
    desc: 'Diskon 10% (maks. Rp 250 rb) semua kamar'
  },
  {
    code: 'BASKOWEEKEND',
    label: 'Promo Akhir Pekan -Rp 150 rb',
    type: 'fixed',
    value: 150000,
    maxDiscount: 150000,
    minNights: 2,
    desc: 'Potongan Rp 150 rb untuk menginap min. 2 malam'
  },
  {
    code: 'CORPSUMBAR',
    label: 'Tarif Instansi / BUMN Sumbar -15%',
    type: 'percent',
    value: 15,
    maxDiscount: 400000,
    minNights: 1,
    desc: 'Diskon 15% (maks. Rp 400 rb) untuk perjalanan dinas'
  },
  {
    code: 'PADELSTAY',
    label: 'Sinergi Hotel × BPC Padel -8%',
    type: 'percent',
    value: 8,
    maxDiscount: 200000,
    minNights: 1,
    desc: 'Hemat 8% kamar + prioritas slot BPC Padel Lt. 4'
  }
];

export function evaluatePromoCode(rawCode, { roomSubtotal = 0, nights = 1 } = {}) {
  const clean = String(rawCode || '').trim().toUpperCase();
  if (!clean) return { applied: false, promo: null, promoDiscount: 0 };
  const found = PROMO_CODES.find((p) => p.code === clean);
  if (!found) {
    return { applied: false, error: `Kode promo "${clean}" tidak ditemukan atau sudah berakhir.` };
  }
  if (nights < found.minNights) {
    return { applied: false, error: `Kode ${found.code} membutuhkan minimal menginap ${found.minNights} malam.` };
  }
  let promoDiscount =
    found.type === 'percent'
      ? Math.round((roomSubtotal * found.value) / 100)
      : Math.trunc(found.value);
  promoDiscount = Math.min(promoDiscount, found.maxDiscount, Math.max(0, roomSubtotal - 50000));
  return {
    applied: true,
    promo: found,
    promoDiscount: Math.max(0, promoDiscount)
  };
}

export function computeAuthoritativeQuote({ room, ratePlan, checkIn, checkOut, roomsCount = 1, addonIds = [], promoCode = '' }) {
  if (!room) {
    return { error: 'Tipe kamar tidak ditemukan.' };
  }
  const plan = RATE_PLANS[ratePlan];
  if (!plan) {
    return { error: 'Paket tarif tidak valid.' };
  }
  const nights = calcExactNights(checkIn, checkOut);
  if (!nights) {
    return { error: 'Tanggal check-in / check-out tidak valid (minimal 1 malam, maksimal 90 malam).' };
  }
  const roomsNum = Math.trunc(Number(roomsCount));
  if (!Number.isInteger(roomsNum) || roomsNum < 1 || roomsNum > 5) {
    return { error: 'Jumlah kamar harus antara 1 hingga 5.' };
  }

  // Resolve addons cleanly (supports either addon IDs or exact addon labels, deduplicated)
  const uniqueAddons = [];
  const seenIds = new Set();
  for (const item of Array.isArray(addonIds) ? addonIds : []) {
    const found = BOOKING_ADDONS.find((a) => a.id === item || a.label === item);
    if (found && !seenIds.has(found.id)) {
      seenIds.add(found.id);
      uniqueAddons.push(found);
    }
  }

  const nightlyRate = Math.trunc(Number(room[plan.priceKey] || room.basePrice));
  const basePrice = Math.trunc(Number(room.basePrice));
  const roomSubtotal = nightlyRate * nights * roomsNum;
  const addonsTotal = uniqueAddons.reduce((sum, a) => sum + Math.trunc(a.price), 0);

  const promoResult = evaluatePromoCode(promoCode, { roomSubtotal, nights });
  if (promoResult.error) {
    return { error: promoResult.error };
  }
  const promoDiscount = promoResult.promoDiscount || 0;

  const subtotal = Math.max(50000, roomSubtotal + addonsTotal - promoDiscount);
  const memberSavings = ratePlan === 'member_rate' ? Math.round(basePrice * nights * roomsNum * 0.12) : 0;
  const discount = memberSavings + promoDiscount;
  const taxAndService = Math.round(subtotal * 0.11);
  const totalPrice = subtotal + taxAndService;
  // Basko Privilege Board PDF rule: Rp 10.000 = 1 poin (worth Rp 200)
  const pointsEarned = Math.floor(totalPrice / 10000);

  return {
    room,
    plan,
    nights,
    roomsCount: roomsNum,
    nightlyRate,
    roomSubtotal,
    addons: uniqueAddons.map((a) => a.label),
    addonsTotal,
    promoCode: promoResult.promo?.code || '',
    promoLabel: promoResult.promo?.label || '',
    promoDiscount,
    subtotal,
    discount,
    taxAndService,
    totalPrice,
    pointsEarned
  };
}

export function validateGuestPayload({ guestName, guestEmail, guestPhone, specialRequest = '', paymentMethod = 'pay_at_hotel', adults = 2, children = 0 }) {
  const name = String(guestName || '').trim().slice(0, 120);
  const email = String(guestEmail || '').trim().slice(0, 160);
  const phone = String(guestPhone || '').trim().slice(0, 32);
  const request = String(specialRequest || '').trim().slice(0, 500);
  const adultsNum = Math.trunc(Number(adults));
  const childrenNum = Math.trunc(Number(children));

  if (name.length < 2) return { error: 'Nama lengkap tamu minimal 2 karakter.' };
  if (!EMAIL_RE.test(email)) return { error: 'Format alamat email tamu tidak valid.' };
  if (phone.length < 6) return { error: 'Nomor WhatsApp tamu minimal 6 digit.' };
  if (!ALLOWED_PAYMENT_METHODS.has(paymentMethod)) return { error: 'Metode pembayaran tidak didukung.' };
  if (!Number.isInteger(adultsNum) || adultsNum < 1 || adultsNum > 10) return { error: 'Jumlah tamu dewasa harus 1–10.' };
  if (!Number.isInteger(childrenNum) || childrenNum < 0 || childrenNum > 6) return { error: 'Jumlah anak harus 0–6.' };

  return {
    guestName: name,
    guestEmail: email,
    guestPhone: phone,
    specialRequest: request,
    paymentMethod,
    adults: adultsNum,
    children: childrenNum
  };
}

export function validateInquiryPayload(body) {
  const inquiryType = String(body?.inquiryType || '');
  const propertyName = String(body?.propertyName || '');
  const contactName = String(body?.contactName || '').trim().slice(0, 120);
  const contactEmail = String(body?.contactEmail || '').trim().slice(0, 160);
  const contactPhone = String(body?.contactPhone || '').trim().slice(0, 32);
  const eventDate = String(body?.eventDate || '').trim();
  const estimatedGuests = Math.max(0, Math.min(5000, Math.trunc(Number(body?.estimatedGuests) || 0)));
  const notes = String(body?.notes || '').trim().slice(0, 800);

  if (!ALLOWED_INQUIRY_TYPES.has(inquiryType)) return { error: 'Jenis kebutuhan tidak valid.' };
  if (!ALLOWED_INQUIRY_VENUES.has(propertyName)) return { error: 'Properti tujuan tidak valid.' };
  if (contactName.length < 2) return { error: 'Nama lengkap / PIC wajib diisi.' };
  if (!EMAIL_RE.test(contactEmail)) return { error: 'Format email kontak tidak valid.' };
  if (contactPhone.length < 6) return { error: 'Nomor WhatsApp kontak minimal 6 digit.' };
  if (eventDate && !parseIsoDateUTC(eventDate)) return { error: 'Format tanggal acara tidak valid (YYYY-MM-DD).' };
  if (notes.length < 3) return { error: 'Detail kebutuhan acara atau tenant wajib diisi.' };

  return {
    inquiryType,
    propertyName,
    contactName,
    contactEmail,
    contactPhone,
    eventDate,
    estimatedGuests,
    notes
  };
}

// BPC Padel Padang (Lt. 4 Indoor Full AC) Slot Engine
export const PADEL_COURTS = [
  { id: 'court-1', name: 'Court 1 · Panoramic Indoor Full AC', surface: 'Karpet Sintetis Pro WPT' },
  { id: 'court-2', name: 'Court 2 · Panoramic Indoor Full AC', surface: 'Karpet Sintetis Pro WPT' }
];

export const PADEL_HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];

export function getPadelHourPrice(hour) {
  const h = Number(hour);
  if (h >= 6 && h < 12) return { tier: 'Morning', price: 280000 };
  if (h >= 12 && h < 16) return { tier: 'Midday', price: 290000 };
  return { tier: 'Prime Night', price: 350000 };
}

export const PADEL_ADDONS = [
  { id: 'racket', label: 'Sewa Raket Padel Pro', unitLabel: 'raket', price: 45000, maxQty: 4 },
  { id: 'balls', label: 'Tabung Bola Padel Baru (3 Bola)', unitLabel: 'tabung', price: 85000, maxQty: 3 },
  { id: 'coach', label: 'Coach / Sparring Partner (1 Jam)', unitLabel: 'sesi', price: 180000, maxQty: 1 }
];

export function computePadelQuote({ hours = [], isMember = false, addons = {} }) {
  const cleanHours = [...new Set((Array.isArray(hours) ? hours : [hours]).map((h) => Math.trunc(Number(h))))]
    .filter((h) => PADEL_HOURS.includes(h))
    .sort((a, b) => a - b);

  if (cleanHours.length < 1 || cleanHours.length > 4) {
    return { error: 'Pilih 1 hingga 4 jam bermain (antara 06:00–22:00 WIB).' };
  }

  let courtSubtotal = 0;
  const tiers = new Set();
  for (const h of cleanHours) {
    const info = getPadelHourPrice(h);
    courtSubtotal += info.price;
    tiers.add(info.tier);
  }

  const memberDiscount = isMember ? Math.round(courtSubtotal * 0.1) : 0;

  let addonsTotal = 0;
  const normalizedAddons = [];
  if (addons && typeof addons === 'object') {
    for (const item of PADEL_ADDONS) {
      const rawQty = Math.trunc(Number(addons[item.id] || 0));
      const qty = Math.max(0, Math.min(item.maxQty, Number.isFinite(rawQty) ? rawQty : 0));
      if (qty > 0) {
        const sub = qty * item.price;
        addonsTotal += sub;
        normalizedAddons.push({ id: item.id, label: item.label, qty, unitPrice: item.price, subtotal: sub });
      }
    }
  }

  const totalPrice = Math.max(0, courtSubtotal - memberDiscount + addonsTotal);
  const perPlayer4 = Math.ceil(totalPrice / 4);
  const pointsEarned = Math.floor(totalPrice / 10000);

  const isContiguous = cleanHours.every((h, idx) => idx === 0 || h === cleanHours[idx - 1] + 1);
  const timeLabel = isContiguous
    ? `${String(cleanHours[0]).padStart(2, '0')}:00–${String(cleanHours[cleanHours.length - 1] + 1).padStart(2, '0')}:00`
    : cleanHours.map((h) => `${String(h).padStart(2, '0')}:00`).join(', ');

  return {
    hours: cleanHours,
    durationHours: cleanHours.length,
    timeLabel,
    sessionTier: [...tiers].join(' + '),
    courtSubtotal,
    memberDiscount,
    addons: normalizedAddons,
    addonsTotal,
    totalPrice,
    perPlayer4,
    pointsEarned
  };
}

export const SEED_PADEL_OPEN_MATCHES = [
  {
    id: 'open-morning-fun',
    title: 'Morning Fun Padel · Padang Community',
    level: 'Pemula / All Level',
    courtId: 'court-1',
    courtName: 'Court 1 · Panoramic Indoor Full AC',
    dateOffsetDays: 1,
    timeLabel: '08:00–10:00',
    durationHours: 2,
    pricePerPlayer: 140000,
    maxPlayers: 4,
    hostName: 'Raka Pratama',
    players: [
      { uid: 'seed-host-1', name: 'Raka Pratama', role: 'Host' },
      { uid: 'seed-p-2', name: 'Dina Sari', role: 'Player' }
    ],
    notes: 'Santai & seru, cocok untuk pemula maupun yang baru coba padel di Padang!',
    status: 'open'
  },
  {
    id: 'open-afterwork-mix',
    title: 'After-Work Mixed Doubles · Full AC',
    level: 'Intermediate',
    courtId: 'court-2',
    courtName: 'Court 2 · Panoramic Indoor Full AC',
    dateOffsetDays: 1,
    timeLabel: '18:00–20:00',
    durationHours: 2,
    pricePerPlayer: 175000,
    maxPlayers: 4,
    hostName: 'Andi Minang',
    players: [
      { uid: 'seed-host-2', name: 'Andi Minang', role: 'Host' },
      { uid: 'seed-p-3', name: 'Putri Rahma', role: 'Player' },
      { uid: 'seed-p-4', name: 'Fajar Hidayat', role: 'Player' }
    ],
    notes: 'Kurang 1 pemain lagi! Bola baru sudah siap, habis main lanjut nongkrong di BCM.',
    status: 'open'
  },
  {
    id: 'open-weekend-comp',
    title: 'Padang Night Rally · Competitive',
    level: 'Intermediate+',
    courtId: 'court-1',
    courtName: 'Court 1 · Panoramic Indoor Full AC',
    dateOffsetDays: 2,
    timeLabel: '20:00–22:00',
    durationHours: 2,
    pricePerPlayer: 175000,
    maxPlayers: 4,
    hostName: 'Bram Wijaya',
    players: [
      { uid: 'seed-host-3', name: 'Bram Wijaya', role: 'Host' },
      { uid: 'seed-p-5', name: 'Reza Alfarizi', role: 'Player' }
    ],
    notes: 'Americano / Mexicano mini format, 2 jam nonstop di Court 1 Full AC.',
    status: 'open'
  }
];

export function generatePadelCode() {
  const d = new Date();
  const yy = String(d.getUTCFullYear()).slice(-2);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const rand = crypto.randomInt(1000, 9999);
  return `BPC-${yy}${mm}-${rand}`;
}

export function generateShuttleCode() {
  const d = new Date();
  const yy = String(d.getUTCFullYear()).slice(-2);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const rand = crypto.randomInt(1000, 9999);
  return `SHL-${yy}${mm}-${rand}`;
}

export function findRoomById(roomId, roomsList = SEED_ROOMS) {
  return roomsList.find((r) => r.id === roomId) || null;
}
