// Tukar poin jadi voucher: saldo, catatan poin, dan voucher berubah bersama atau tidak sama sekali.
import { REWARD_VALID_DAYS } from '../data/rewards.js';
import { addDays, wibDate } from '../lib/wib.js';
import { HttpError } from './errors.js';
import { applyDelta, ledgerEntry, ledgerRef, randomCode } from './loyalty.js';
import { voucherStatus } from './voucherFlow.js';

export async function redeemReward(db, { user, rewards, rewardId, requestId, nowMs = Date.now() }) {
  const reward = rewards.find((r) => r.id === rewardId);
  if (!reward) throw new HttpError(404, 'Hadiah ini belum tersedia.');
  if (!/^[A-Za-z0-9-]{8,64}$/.test(String(requestId || ''))) throw new HttpError(400, 'Permintaan tukar poin tidak valid.');
  // Satu nomor permintaan = satu penukaran, jadi klik ganda tidak memotong poin dua kali.
  const ref = db.collection('vouchers').doc(`${user.uid}_reward_${requestId}`);
  const memberRef = db.collection('members').doc(user.uid);

  return db.runTransaction(async (tx) => {
    const memberSnap = await tx.get(memberRef);
    const member = memberSnap.exists ? memberSnap.data() : null;
    const existing = await tx.get(ref);
    if (existing.exists) {
      const voucher = { id: ref.id, ...existing.data() };
      return { voucher: { ...voucher, status: voucherStatus(voucher, nowMs) }, member, alreadyRedeemed: true };
    }
    if (!member?.active) throw new HttpError(403, 'Ambil kartu Basko Privilege dulu untuk menukar poin.', 'member_required');
    const balance = Number(member.points) || 0;
    if (balance < reward.points) throw new HttpError(409, `Poin belum cukup. Kurang ${(reward.points - balance).toLocaleString('id-ID')} poin.`);

    let voucherCode = '';
    let codeRef = null;
    for (let i = 0; i < 5 && !codeRef; i += 1) {
      voucherCode = `VCH-PTS-${randomCode(6)}`;
      const candidate = db.collection('voucher_codes').doc(voucherCode);
      if (!(await tx.get(candidate)).exists) codeRef = candidate;
    }
    if (!codeRef) throw new Error('Gagal membuat kode voucher unik');

    const nowIso = new Date(nowMs).toISOString();
    const delta = { points: -reward.points };
    const next = applyDelta(member, delta, nowIso);
    const voucher = {
      voucherCode,
      kind: 'reward',
      rewardId: reward.id,
      promoId: '',
      unit: reward.unit,
      pointsSpent: reward.points,
      ownerId: user.uid,
      ownerEmail: user.email || '',
      mallName: reward.place,
      tenant: 'Tukar poin',
      title: reward.title,
      period: `${REWARD_VALID_DAYS} hari`,
      sample: Boolean(reward.sample),
      expiresAt: addDays(wibDate(nowMs), REWARD_VALID_DAYS),
      status: 'active',
      claimedAt: nowIso
    };
    tx.set(memberRef, next, { merge: true });
    tx.create(ledgerRef(db, `reward_${ref.id}`), ledgerEntry(user.uid, 'reward', ref.id, delta, nowIso));
    tx.create(codeRef, { voucherId: ref.id, createdAt: nowIso });
    tx.create(ref, voucher);
    return { voucher: { id: ref.id, ...voucher }, member: next, alreadyRedeemed: false };
  });
}
