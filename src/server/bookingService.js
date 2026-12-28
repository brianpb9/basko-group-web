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

export function computeAuthoritativeQuote({ room, ratePlan, checkIn, checkOut, roomsCount = 1, addonIds = [] }) {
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
  const subtotal = roomSubtotal + addonsTotal;
  const discount = ratePlan === 'member_rate' ? Math.round(basePrice * nights * roomsNum * 0.12) : 0;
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

export function findRoomById(roomId, roomsList = SEED_ROOMS) {
  return roomsList.find((r) => r.id === roomId) || null;
}
