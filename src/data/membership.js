// Satu-satunya sumber angka Basko Privilege. Server dan tampilan membaca dari sini.
// Persentase dan syarat masih menunggu konfirmasi manajemen.
export const MEMBER_TIERS = [
  { name: 'Classic', discountPct: 5, minNights: 0, minSpend: 0 },
  { name: 'Silver', discountPct: 8, minNights: 4, minSpend: 7500000 },
  { name: 'Gold', discountPct: 10, minNights: 10, minSpend: 20000000 },
  { name: 'Platinum', discountPct: 12, minNights: 20, minSpend: 40000000 }
];

export const WELCOME_POINTS = 250;
export const REFERRAL_POINTS = 250;
export const RUPIAH_PER_POINT = 10000;
export const PADEL_MEMBER_DISCOUNT_PCT = 10;

export function tierRank(name) {
  return Math.max(0, MEMBER_TIERS.findIndex((t) => t.name === name));
}

export function getTier(name) {
  return MEMBER_TIERS[tierRank(name)];
}

export function computeTierName(totalNights = 0, totalSpend = 0) {
  const reached = MEMBER_TIERS.filter((t) => t.minNights === 0 || totalNights >= t.minNights || totalSpend >= t.minSpend);
  return reached[reached.length - 1].name;
}

export function memberNightlyRate(basePrice, tierName) {
  return Math.round((Number(basePrice) * (100 - getTier(tierName).discountPct)) / 100);
}

export function pointsForAmount(amount) {
  return Math.floor(Math.max(0, Number(amount) || 0) / RUPIAH_PER_POINT);
}
