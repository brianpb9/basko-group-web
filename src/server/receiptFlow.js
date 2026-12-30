// Struk belanja mal: dikirim member, diperiksa petugas, baru menjadi poin.
import { parseIsoDateUTC } from './bookingService.js';
import { HttpError } from './errors.js';
import { readLoyalty, grantLoyalty } from './loyalty.js';
import { pointsForAmount } from '../data/membership.js';
import { addDays, wibDate } from '../lib/wib.js';

const MALLS = { 'basko-city-mall': 'Basko City Mall', 'basko-grand-mall': 'Basko Grand Mall' };
export const RECEIPT_MAX_AGE_DAYS = 30;

const slug = (v) => String(v).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function submitReceipt(db, { user, input, nowMs = Date.now() }) {
  const mallId = String(input.mallId || '').trim();
  const tenant = String(input.tenant || '').trim().slice(0, 120);
  const receiptNumber = String(input.receiptNumber || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 48);
  const amount = Math.trunc(Number(input.amount));
  const today = wibDate(nowMs);
  const purchaseDate = String(input.purchaseDate || today).trim();

  if (!Object.hasOwn(MALLS, mallId)) throw new HttpError(400, 'Pilih mall yang valid.');
  if (slug(tenant).length < 2) throw new HttpError(400, 'Pilih atau masukkan nama tenant tempat belanja.');
  if (receiptNumber.length < 4) throw new HttpError(400, 'Nomor struk / invoice minimal 4 karakter.');
  if (!Number.isFinite(amount) || amount < 50000 || amount > 100000000) {
    throw new HttpError(400, 'Nominal struk minimal Rp 50.000 dan maksimal Rp 100.000.000.');
  }
  if (!parseIsoDateUTC(purchaseDate) || purchaseDate > today) throw new HttpError(400, 'Tanggal belanja tidak valid.');
  if (purchaseDate < addDays(today, -RECEIPT_MAX_AGE_DAYS)) {
    throw new HttpError(400, `Struk hanya bisa diklaim sampai ${RECEIPT_MAX_AGE_DAYS} hari setelah belanja.`);
  }

  const col = db.collection('mall_receipts');
  const ref = col.doc(`${mallId}_${slug(tenant)}_${receiptNumber}`);
  return db.runTransaction(async (tx) => {
    const memberSnap = await tx.get(db.collection('members').doc(user.uid));
    if (!memberSnap.exists || !memberSnap.data().active) {
      throw new HttpError(403, 'Daftar Basko Privilege dulu (gratis) supaya poin bisa dicatat.', 'member_required');
    }
    const existing = await tx.get(ref);
    // Struk yang ditolak boleh diajukan lagi oleh siapa pun, supaya nomor struk orang lain tidak bisa dikunci.
    if (existing.exists && existing.data().status !== 'rejected') {
      throw new HttpError(409, 'Nomor struk ini sudah pernah diklaim.');
    }
    const sameNumber = await tx.get(col.where('receiptNumber', '==', receiptNumber));
    const nowIso = new Date(nowMs).toISOString();
    const receipt = {
      ownerId: user.uid,
      ownerEmail: user.email || '',
      mallId,
      mallName: MALLS[mallId],
      tenant,
      receiptNumber,
      amount,
      purchaseDate,
      pointsEarned: pointsForAmount(amount),
      status: 'pending_review',
      possibleDuplicate: sameNumber.docs.some((d) => d.id !== ref.id && d.data().mallId === mallId),
      createdAt: nowIso,
      updatedAt: nowIso
    };
    tx.set(ref, receipt);
    return { receipt: { id: ref.id, ...receipt }, pointsEarned: 0, pointsPending: receipt.pointsEarned };
  });
}

export async function reviewReceipt(db, { id, decision, note = '', adminLabel, nowMs = Date.now() }) {
  if (!['approve', 'reject'].includes(decision)) throw new HttpError(400, 'Pilih setujui atau tolak.');
  const ref = db.collection('mall_receipts').doc(id);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpError(404, 'Struk tidak ditemukan.');
    const receipt = { id, ...snap.data() };
    if (receipt.status !== 'pending_review') throw new HttpError(409, 'Struk ini sudah diperiksa.');
    const loyalty = decision === 'approve' ? await readLoyalty(tx, db, receipt.ownerId, `receipt_${id}`) : null;
    if (loyalty && !loyalty.member?.active) throw new HttpError(409, 'Keanggotaan pemilik struk tidak aktif.');
    const nowIso = new Date(nowMs).toISOString();
    const changes = {
      status: decision === 'approve' ? 'credited' : 'rejected',
      reviewNote: note,
      reviewedBy: adminLabel,
      reviewedAt: nowIso,
      updatedAt: nowIso
    };
    const reward = loyalty ? grantLoyalty(tx, db, loyalty, { amount: receipt.amount }, nowIso) : { member: null, pointsEarned: 0 };
    tx.update(ref, changes);
    return { receipt: { ...receipt, ...changes }, pointsEarned: reward.pointsEarned, member: reward.member };
  });
}
