// Pendaftaran dan kartu Basko Privilege. Satu akun Google = satu kartu, kode kartu dijamin unik.
import { WELCOME_POINTS } from '../data/membership.js';
import { HttpError } from './errors.js';
import { ledgerEntry, ledgerRef, randomCode, resolveTier } from './loyalty.js';

async function pickCodes(tx, db) {
  for (let i = 0; i < 5; i += 1) {
    const tail = randomCode(6);
    const ref = db.collection('member_codes').doc(tail);
    if (!(await tx.get(ref)).exists) return { ref, code: `BSK-CL-${tail}`, referralCode: `BASKO-${tail}` };
  }
  throw new Error('Gagal membuat kode member unik');
}

export function guestProfile(user) {
  return { uid: user.uid, active: false, name: user.name || '', email: user.email || '', whatsapp: '', tier: 'Classic', points: 0, totalNights: 0, totalSpend: 0, bookingsCount: 0, rsvpResort: false };
}

export async function registerMember(db, { user, input = {}, nowMs = Date.now() }) {
  const members = db.collection('members');
  const memberRef = members.doc(user.uid);
  const email = String(user.email || '').trim().toLowerCase();
  const name = String(input.name || '').trim().slice(0, 120);
  const whatsapp = String(input.whatsapp || '').trim().slice(0, 32);
  const referral = String(input.referredBy || '').trim().toUpperCase().slice(0, 24);

  return db.runTransaction(async (tx) => {
    const nowIso = new Date(nowMs).toISOString();
    const snap = await tx.get(memberRef);
    const existing = snap.exists ? snap.data() : null;
    if (existing) {
      if (existing.active === false) throw new HttpError(403, 'Kartu ini dinonaktifkan. Hubungi petugas Basko Privilege.');
      // Pendaftaran ulang hanya memperbarui profil; poin, level, dan referral tidak berubah.
      const changes = {
        name: name || existing.name || '',
        whatsapp: whatsapp || existing.whatsapp || '',
        rsvpResort: typeof input.rsvpResort === 'boolean' ? input.rsvpResort : Boolean(existing.rsvpResort),
        updatedAt: nowIso
      };
      tx.update(memberRef, changes);
      return { created: false, member: { ...existing, ...changes } };
    }

    let referrer = null;
    if (referral) {
      const found = await tx.get(members.where('referralCode', '==', referral));
      const matches = found.docs.filter((d) => d.id !== user.uid && d.data().active);
      if (matches.length !== 1) throw new HttpError(400, 'Kode referral tidak ditemukan. Periksa lagi atau kosongkan.', 'referral_invalid');
      referrer = matches[0].id;
    }

    // Kartu yang lebih dulu diterbitkan petugas disatukan bila email-nya sama dan sudah terverifikasi.
    let issued = null;
    if (email && user.email_verified === true) {
      const sameEmail = await tx.get(members.where('email', '==', email));
      issued = sameEmail.docs.find((d) => d.id !== user.uid && d.data().issuedBy && d.data().active) || null;
    }
    const card = issued?.data() || null;
    const codes = card ? null : await pickCodes(tx, db);
    const member = {
      uid: user.uid,
      active: true,
      name: name || card?.name || user.name || 'Member Basko',
      email: user.email || '',
      whatsapp: whatsapp || card?.whatsapp || '',
      code: card?.code || codes.code,
      referralCode: card?.referralCode || codes.referralCode,
      referredByUid: referrer || '',
      referralStatus: referrer ? 'pending' : '',
      tierFloor: card ? card.tierFloor || card.tier || 'Classic' : '',
      points: card ? Number(card.points) || 0 : WELCOME_POINTS,
      totalNights: Number(card?.totalNights) || 0,
      totalSpend: Number(card?.totalSpend) || 0,
      bookingsCount: Number(card?.bookingsCount) || 0,
      rsvpResort: Boolean(input.rsvpResort ?? card?.rsvpResort),
      joinedAt: card?.joinedAt || nowIso,
      updatedAt: nowIso
    };
    member.tier = resolveTier(member);
    tx.create(memberRef, member);
    if (codes) tx.create(codes.ref, { uid: user.uid, createdAt: nowIso });
    if (issued) tx.update(issued.ref, { active: false, linkedUid: user.uid, updatedAt: nowIso });
    tx.set(ledgerRef(db, `welcome_${user.uid}`), ledgerEntry(user.uid, card ? 'card_linked' : 'welcome', user.uid, { points: member.points }, nowIso));
    return { created: true, member };
  });
}

export async function issueCard(db, { input, tier, points, adminLabel, nowMs = Date.now() }) {
  const ref = db.collection('members').doc();
  const email = String(input.email || '').trim().toLowerCase().slice(0, 160);
  return db.runTransaction(async (tx) => {
    if (email) {
      const same = await tx.get(db.collection('members').where('email', '==', email));
      if (same.docs.some((d) => d.data().active)) throw new HttpError(409, 'Email ini sudah punya kartu member aktif.');
    }
    const codes = await pickCodes(tx, db);
    const nowIso = new Date(nowMs).toISOString();
    const member = {
      uid: ref.id,
      active: true,
      name: input.name,
      email,
      whatsapp: input.whatsapp,
      code: codes.code,
      referralCode: codes.referralCode,
      tier,
      tierFloor: tier,
      points,
      totalNights: 0,
      totalSpend: 0,
      bookingsCount: 0,
      rsvpResort: Boolean(input.rsvpResort),
      issuedBy: adminLabel,
      joinedAt: nowIso,
      updatedAt: nowIso
    };
    tx.create(ref, member);
    tx.create(codes.ref, { uid: ref.id, createdAt: nowIso });
    tx.create(ledgerRef(db, `issued_${ref.id}`), ledgerEntry(ref.id, 'card_issued', adminLabel, { points }, nowIso));
    return { id: ref.id, ...member };
  });
}

// changes.points = saldo baru, changes.pointsDelta = tambah/kurang. Selisihnya selalu tercatat.
export async function adjustCard(db, { uid, changes, adminLabel, nowMs = Date.now() }) {
  const ref = db.collection('members').doc(uid);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpError(404, 'Data member tidak ditemukan.');
    const existing = snap.data();
    const nowIso = new Date(nowMs).toISOString();
    const { points, pointsDelta, tier, ...profile } = changes;
    const updates = { ...profile, updatedAt: nowIso, updatedBy: adminLabel };
    const before = Number(existing.points) || 0;
    if (points !== undefined || pointsDelta !== undefined) {
      updates.points = Math.max(0, points ?? before + pointsDelta);
    }
    if (tier !== undefined) {
      updates.tierFloor = tier;
      updates.tier = resolveTier({ ...existing, tierFloor: tier });
    }
    tx.update(ref, updates);
    const diff = (updates.points ?? before) - before;
    if (diff) tx.create(db.collection('point_ledger').doc(), ledgerEntry(uid, 'admin_adjustment', adminLabel, { points: diff }, nowIso));
    return { id: uid, ...existing, ...updates };
  });
}
