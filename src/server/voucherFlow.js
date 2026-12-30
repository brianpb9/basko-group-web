// Voucher promo mal: diklaim member sekali per promo, ditukar petugas sekali.
import { HttpError } from './errors.js';
import { randomCode } from './loyalty.js';
import { addDays, wibDate } from '../lib/wib.js';

export const VOUCHER_VALID_DAYS = 7;
const MALL_NAMES = { 'basko-city-mall': 'Basko City Mall', 'basko-grand-mall': 'Basko Grand Mall' };

export function voucherStatus(voucher, nowMs = Date.now()) {
  return voucher.status === 'active' && voucher.expiresAt < wibDate(nowMs) ? 'expired' : voucher.status;
}

export async function claimVoucher(db, { user, promoId, isVisible, nowMs = Date.now() }) {
  const id = String(promoId || '').trim();
  if (!id || id.includes('/')) throw new HttpError(400, 'Promo tidak valid.');
  const ref = db.collection('vouchers').doc(`${user.uid}_${id}`);
  return db.runTransaction(async (tx) => {
    const promoSnap = await tx.get(db.collection('mall_promos').doc(id));
    const promo = promoSnap.exists ? { id, ...promoSnap.data() } : null;
    const existing = await tx.get(ref);
    if (existing.exists) {
      const voucher = { id: ref.id, ...existing.data() };
      return { voucher: { ...voucher, status: voucherStatus(voucher, nowMs) }, alreadyClaimed: true };
    }
    if (!promo || !isVisible(promo)) throw new HttpError(404, 'Promo ini sudah tidak tersedia.');

    const prefix = promo.mallId === 'basko-city-mall' ? 'BCM' : 'BGM';
    let voucherCode = '';
    let codeRef = null;
    for (let i = 0; i < 5 && !codeRef; i += 1) {
      voucherCode = `VCH-${prefix}-${randomCode(6)}`;
      const candidate = db.collection('voucher_codes').doc(voucherCode);
      if (!(await tx.get(candidate)).exists) codeRef = candidate;
    }
    if (!codeRef) throw new Error('Gagal membuat kode voucher unik');
    const nowIso = new Date(nowMs).toISOString();
    const voucher = {
      voucherCode,
      promoId: id,
      ownerId: user.uid,
      ownerEmail: user.email || '',
      mallId: promo.mallId,
      mallName: MALL_NAMES[promo.mallId] || '',
      title: promo.title,
      tenant: promo.tenant,
      period: promo.period || '',
      sample: Boolean(promo.sample),
      expiresAt: addDays(wibDate(nowMs), VOUCHER_VALID_DAYS),
      status: 'active',
      claimedAt: nowIso
    };
    tx.create(codeRef, { voucherId: ref.id, createdAt: nowIso });
    tx.create(ref, voucher);
    return { voucher: { id: ref.id, ...voucher }, alreadyClaimed: false };
  });
}

export async function redeemVoucher(db, { code, adminLabel, nowMs = Date.now() }) {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) throw new HttpError(400, 'Masukkan kode voucher.');
  return db.runTransaction(async (tx) => {
    const found = await tx.get(db.collection('vouchers').where('voucherCode', '==', clean));
    if (!found.docs.length) throw new HttpError(404, 'Kode voucher tidak ditemukan.');
    // Kode versi lama bisa kembar antar-tamu, jadi tidak boleh ditebak pemiliknya.
    if (found.docs.length > 1) throw new HttpError(409, 'Kode lama ini dipakai lebih dari satu orang. Minta tamu klaim voucher baru.');
    const doc = found.docs[0];
    const voucher = { id: doc.id, ...doc.data() };
    const status = voucherStatus(voucher, nowMs);
    if (status === 'redeemed') throw new HttpError(409, 'Voucher ini sudah pernah ditukar.');
    if (status !== 'active') throw new HttpError(409, 'Voucher ini sudah tidak berlaku.');
    const changes = { status: 'redeemed', redeemedAt: new Date(nowMs).toISOString(), redeemedBy: adminLabel };
    tx.update(doc.ref, changes);
    return { voucher: { ...voucher, ...changes } };
  });
}
