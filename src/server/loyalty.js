// Poin Basko Privilege. Setiap perubahan saldo tercatat di `point_ledger` dengan ID tetap,
// sehingga kejadian yang sama tidak pernah dihitung dua kali.
import crypto from 'node:crypto';
import {
  computeTierName,
  tierRank,
  pointsForAmount,
  REFERRAL_POINTS
} from '../data/membership.js';

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export function randomCode(length = 6) {
  let out = '';
  for (let i = 0; i < length; i += 1) out += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return out;
}

const num = (v) => Number(v) || 0;

// tierFloor = level yang ditetapkan admin; hitungan otomatis boleh menaikkan, tidak menurunkan.
export function resolveTier(member) {
  const computed = computeTierName(num(member.totalNights), num(member.totalSpend));
  return member.tierFloor && tierRank(member.tierFloor) > tierRank(computed) ? member.tierFloor : computed;
}

export function applyDelta(member, { points = 0, nights = 0, spend = 0, bookings = 0 }, nowIso) {
  const next = {
    ...member,
    points: Math.max(0, num(member.points) + points),
    totalNights: Math.max(0, num(member.totalNights) + nights),
    totalSpend: Math.max(0, num(member.totalSpend) + spend),
    bookingsCount: Math.max(0, num(member.bookingsCount) + bookings),
    updatedAt: nowIso
  };
  next.tier = resolveTier(next);
  return next;
}

export const ledgerRef = (db, id) => db.collection('point_ledger').doc(id);

export function ledgerEntry(uid, reason, refId, delta, nowIso) {
  return {
    uid,
    reason,
    refId,
    points: delta.points || 0,
    nights: delta.nights || 0,
    spend: delta.spend || 0,
    bookings: delta.bookings || 0,
    createdAt: nowIso
  };
}

function negate(entry) {
  return { points: -num(entry.points), nights: -num(entry.nights), spend: -num(entry.spend), bookings: -num(entry.bookings) };
}

// Baca semua yang dibutuhkan untuk memberi / menarik poin satu transaksi (hotel atau padel).
export async function readLoyalty(tx, db, uid, refId) {
  const memberRef = db.collection('members').doc(uid);
  const memberSnap = await tx.get(memberRef);
  const member = memberSnap.exists ? memberSnap.data() : null;
  const earnSnap = await tx.get(ledgerRef(db, `${refId}_earn`));
  const reverseSnap = await tx.get(ledgerRef(db, `${refId}_reverse`));

  let referrer = null;
  const referrerUid = member?.referredByUid;
  if (referrerUid && referrerUid !== uid) {
    const ref = db.collection('members').doc(referrerUid);
    const snap = await tx.get(ref);
    if (snap.exists) referrer = { ref, uid: referrerUid, data: snap.data() };
  }
  return {
    uid,
    refId,
    memberRef,
    member,
    earned: earnSnap.exists ? earnSnap.data() : null,
    reversed: reverseSnap.exists,
    referrer
  };
}

export function grantLoyalty(tx, db, ctx, { amount, nights = 0, bookings = 0 }, nowIso) {
  if (!ctx.member?.active || ctx.earned) return { member: ctx.member, pointsEarned: 0 };
  const delta = { points: pointsForAmount(amount), nights, spend: amount, bookings };
  let member = applyDelta(ctx.member, delta, nowIso);
  tx.create(ledgerRef(db, `${ctx.refId}_earn`), ledgerEntry(ctx.uid, 'transaction', ctx.refId, delta, nowIso));

  // Hadiah referral hanya sekali, saat transaksi lunas pertama milik member yang diajak.
  if (ctx.referrer?.data.active && ctx.member.referralStatus === 'pending') {
    const bonus = { points: REFERRAL_POINTS };
    member = { ...applyDelta(member, bonus, nowIso), referralStatus: 'rewarded', referralRefId: ctx.refId };
    tx.set(ctx.referrer.ref, applyDelta(ctx.referrer.data, bonus, nowIso), { merge: true });
    // set, bukan create: hadiah bisa diberikan lagi setelah transaksi sebelumnya dibatalkan.
    tx.set(ledgerRef(db, `${ctx.refId}_referee`), ledgerEntry(ctx.uid, 'referral', ctx.refId, bonus, nowIso));
    tx.set(ledgerRef(db, `${ctx.refId}_referrer`), ledgerEntry(ctx.referrer.uid, 'referral', ctx.refId, bonus, nowIso));
  }
  tx.set(ctx.memberRef, member, { merge: true });
  return { member, pointsEarned: delta.points };
}

export function reverseLoyalty(tx, db, ctx, nowIso) {
  if (!ctx.member || !ctx.earned || ctx.reversed) return ctx.member;
  const delta = negate(ctx.earned);
  let member = applyDelta(ctx.member, delta, nowIso);
  tx.create(ledgerRef(db, `${ctx.refId}_reverse`), ledgerEntry(ctx.uid, 'reversal', ctx.refId, delta, nowIso));

  if (ctx.referrer && ctx.member.referralStatus === 'rewarded' && ctx.member.referralRefId === ctx.refId) {
    const back = { points: -REFERRAL_POINTS };
    member = { ...applyDelta(member, back, nowIso), referralStatus: 'pending', referralRefId: '' };
    tx.set(ctx.referrer.ref, applyDelta(ctx.referrer.data, back, nowIso), { merge: true });
    tx.create(ledgerRef(db, `${ctx.refId}_referee_reverse`), ledgerEntry(ctx.uid, 'reversal', ctx.refId, back, nowIso));
    tx.create(ledgerRef(db, `${ctx.refId}_referrer_reverse`), ledgerEntry(ctx.referrer.uid, 'reversal', ctx.refId, back, nowIso));
  }
  tx.set(ctx.memberRef, member, { merge: true });
  return member;
}
