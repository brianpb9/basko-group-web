// Angka contoh di halaman sinergi harus sama dengan hitungan server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { synergyDay } from '../src/lib/synergy.js';
import { computeAuthoritativeQuote, computePadelQuote } from '../src/server/bookingService.js';
import { SEED_ROOMS } from '../src/data/seedData.js';

test('contoh satu hari memakai harga dan poin yang sama dengan server', () => {
  for (const room of SEED_ROOMS.filter((r) => r.basePrice > 0)) {
    const quote = (ratePlan) =>
      computeAuthoritativeQuote({ room, ratePlan, memberTier: 'Classic', checkIn: '2027-01-04', checkOut: '2027-01-05' });
    const member = quote('member_rate');
    const [hotel, mall, padel, shuttle] = synergyDay(room.basePrice);
    assert.deepEqual([hotel.amount, hotel.points], [member.totalPrice, member.pointsEarned]);
    const court = computePadelQuote({ hours: [6], isMember: true });
    assert.deepEqual([padel.amount, padel.points, padel.saved], [court.totalPrice, court.pointsEarned, court.memberDiscount]);
    assert.equal(mall.points, 50);
    assert.deepEqual([shuttle.amount, shuttle.points], [0, 0]);
  }
});
