// Contoh satu hari di Basko untuk member Classic. Aturannya sama dengan server; tests/synergy.test.js menjaganya.
import { memberNightlyRate, PADEL_MEMBER_DISCOUNT_PCT, pointsForAmount } from '../data/membership.js';

export const PADEL_MORNING_PRICE = 280000;
export const SHOPPING_SAMPLE = 500000;
const withTax = (rate) => rate + Math.round(rate * 0.11);

export function synergyDay(roomRate) {
  const stay = withTax(memberNightlyRate(roomRate, 'Classic'));
  const padel = PADEL_MORNING_PRICE - Math.round((PADEL_MORNING_PRICE * PADEL_MEMBER_DISCOUNT_PCT) / 100);
  return [
    { id: 'hotel', amount: stay, saved: withTax(roomRate) - stay },
    { id: 'mall', amount: SHOPPING_SAMPLE, saved: 0 },
    { id: 'padel', amount: padel, saved: PADEL_MORNING_PRICE - padel },
    { id: 'shuttle', amount: 0, saved: 0 }
  ].map((item) => ({ ...item, points: pointsForAmount(item.amount) }));
}
