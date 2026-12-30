// Tukar poin, Ringkasan Grup, dan contoh pesan otomatis.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { rewardsFor, SAMPLE_REWARDS } from '../src/data/rewards.js';
import { groupSummary } from '../src/lib/groupSummary.js';
import { buildReminders } from '../src/lib/reminders.js';
import { MemoryFirestore } from '../src/server/memoryFirestore.js';
import { redeemReward } from '../src/server/rewardFlow.js';
import { redeemVoucher } from '../src/server/voucherFlow.js';

const SERVER = fileURLToPath(new URL('../server.js', import.meta.url));
const children = [];
after(() => children.forEach((c) => c.kill('SIGKILL')));
const start = (env) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [SERVER], { env: { PATH: process.env.PATH, PORT: '0', ...env } });
  children.push(child);
  child.stdout.on('data', (d) => { const p = /localhost:(\d+)/.exec(d)?.[1]; if (p) resolve(`http://127.0.0.1:${p}`); });
  child.on('exit', (code) => reject(new Error(`berhenti ${code}`)));
});

const NOW = Date.parse('2026-12-30T05:00:00Z');
const user = { uid: 'u1', email: 'u1@example.test' };
async function withMember(points, active = true) {
  const db = new MemoryFirestore();
  await db.collection('members').doc('u1').set({ uid: 'u1', active, points, totalNights: 5, totalSpend: 0, tier: 'Silver' });
  return db;
}
const redeem = (db, requestId = 'permintaan-1', rewardId = 'makan-50') => redeemReward(db, { user, rewards: SAMPLE_REWARDS, rewardId, requestId, nowMs: NOW });
const memberOf = async (db) => (await db.collection('members').doc('u1').get()).data();

test('tukar poin memotong saldo, mencatat, dan memberi voucher yang bisa dipakai sekali', async () => {
  const db = await withMember(600);
  const { voucher, member } = await redeem(db);
  assert.equal(member.points, 350);
  assert.equal((await memberOf(db)).tier, 'Silver');
  const ledger = (await db.collection('point_ledger').get()).docs.map((d) => d.data());
  assert.deepEqual(ledger.map((l) => [l.reason, l.points]), [['reward', -250]]);
  assert.equal((await redeemVoucher(db, { code: voucher.voucherCode, adminLabel: 'a', nowMs: NOW })).voucher.status, 'redeemed');
  await assert.rejects(redeemVoucher(db, { code: voucher.voucherCode, adminLabel: 'a', nowMs: NOW }), /sudah pernah/);
});

test('klik ganda hanya memotong poin sekali; rebutan saldo tidak pernah minus', async () => {
  const db = await withMember(300);
  const twice = await Promise.all([redeem(db), redeem(db)]);
  assert.equal(twice[0].voucher.voucherCode, twice[1].voucher.voucherCode);
  assert.equal((await memberOf(db)).points, 50);

  const other = await withMember(300);
  const race = await Promise.allSettled([redeem(other, 'permintaan-a'), redeem(other, 'permintaan-b')]);
  assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal((await memberOf(other)).points, 50);
});

test('poin kurang, kartu mati, dan hadiah palsu ditolak tanpa mengubah saldo', async () => {
  const db = await withMember(249);
  await assert.rejects(redeem(db), /Kurang 1 poin/);
  await assert.rejects(redeem(db, 'permintaan-1', 'mobil'), /belum tersedia/);
  await assert.rejects(redeem(db, 'x/y'), /tidak valid/);
  assert.equal((await memberOf(db)).points, 249);
  await assert.rejects(redeem(await withMember(900, false)), /kartu Basko Privilege/);
});

test('hadiah contoh hanya ada di demo', async () => {
  assert.deepEqual(rewardsFor(false), []);
  assert.ok(rewardsFor(true).every((r) => r.sample));
  const live = await start({});
  assert.deepEqual((await (await fetch(`${live}/api/rewards`)).json()).rewards, []);
  const demo = await start({ BASKO_DEMO: '1' });
  assert.equal((await (await fetch(`${demo}/api/rewards`)).json()).rewards.length, SAMPLE_REWARDS.length);
  const asked = await fetch(`${demo}/api/rewards/redeem`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rewardId: 'makan-50', requestId: 'permintaan-1' }) });
  assert.equal(asked.status, 401);
  const admin = await (await fetch(`${demo}/api/admin/overview`, { headers: { authorization: 'Bearer demo:admin' } })).json();
  assert.equal(admin.group.total, 0);
});

test('Ringkasan Grup hanya menghitung transaksi yang sah dalam 30 hari', () => {
  const createdAt = new Date(NOW - 864e5).toISOString();
  const old = new Date(NOW - 40 * 864e5).toISOString();
  const g = groupSummary({
    bookings: [
      { ownerId: 'a', status: 'confirmed', totalPrice: 1000000, createdAt },
      { ownerId: 'a', status: 'confirmed', totalPrice: 500000, createdAt },
      { ownerId: 'b', status: 'confirmed', totalPrice: 700000, createdAt },
      { ownerId: 'c', status: 'cancelled', totalPrice: 900000, createdAt },
      { ownerId: 'd', status: 'confirmed', totalPrice: 900000, createdAt: old }
    ],
    padelBookings: [{ ownerId: 'a', status: 'confirmed', totalPrice: 280000, createdAt }],
    mallReceipts: [{ ownerId: 'a', status: 'credited', amount: 200000, createdAt }, { ownerId: 'b', status: 'pending_review', amount: 999999, createdAt }],
    shuttleReservations: [{ ownerId: 'b', status: 'cancelled', createdAt }],
    members: [{ uid: 'a', active: true, points: 40 }, { uid: 'z', active: true, points: 10 }, { uid: 'x', active: false, points: 99 }],
    vouchers: [{ kind: 'reward', pointsSpent: 250, claimedAt: createdAt }, { claimedAt: createdAt }]
  }, NOW);
  assert.equal(g.total, 2680000);
  assert.deepEqual([g.hotelGuests, g.crossedGuests], [2, 1]);
  assert.deepEqual(g.crossing.map((c) => c.count), [1, 1, 0]);
  assert.deepEqual([g.members, g.membersBuying, g.pointsHeld, g.pointsSpent], [2, 1, 50, 250]);
  assert.equal(groupSummary({}, NOW).total, 0);
});

test('contoh pesan memakai penerima yang benar dan tetap terbaca saat data kosong', () => {
  const list = buildReminders({ bookings: [{ status: 'confirmed', guestName: 'Sari Contoh', checkIn: '2026-12-31', checkOut: '2027-01-02' }, { status: 'cancelled', checkIn: '2026-12-31' }] }, SAMPLE_REWARDS, NOW);
  assert.equal(list[0].count, 1);
  assert.match(list[0].text, /Halo Sari/);
  for (const r of buildReminders({}, [], NOW)) {
    assert.equal(r.count, 0);
    assert.doesNotMatch(r.text, /undefined|null|NaN/);
  }
});
