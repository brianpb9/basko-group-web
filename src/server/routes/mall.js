// Isi mal: promo, voucher, event, dan struk belanja.
import { TENANT_LOGO_PRESETS, LEGACY_SAMPLE_PROMO_IDS, LEGACY_SAMPLE_EVENT_IDS } from '../../data/seedData.js';
import { HttpError, sendError } from '../errors.js';
import { submitReceipt, reviewReceipt } from '../receiptFlow.js';
import { applyDelta, readLoyalty, reverseLoyalty } from '../loyalty.js';
import { claimVoucher, redeemVoucher, voucherStatus } from '../voucherFlow.js';
import { cancelEventRegistration, deleteEvent, registerForEvent } from '../eventFlow.js';
import { adminLabelOf, docsOf, newestFirst, byCmsOrder } from '../http/helpers.js';
import { keepsSample } from '../catalogStore.js';
import { sanitizeMallPromoPayload, sanitizeMallEventPayload } from '../mallContent.js';

const withVoucherStatus = (v) => ({ ...v, status: voucherStatus(v) });

export function registerMallRoutes(app, ctx) {
  const { publicCache, adminDb, requireDb, requireAuth, requireAdmin, isPublicPromo, isPublicEvent, ensureMallPromosSeeded, ensureMallEventsSeeded } = ctx;

  app.get('/api/mall-promos', async (req, res) => {
    const mallFilter = String(req.query.mallId || '').trim();
    if (!adminDb) return res.json({ promos: [], logoPresets: TENANT_LOGO_PRESETS });
    try {
      await ensureMallPromosSeeded();
      const promos = (await publicCache.get('promos', async () => docsOf(await adminDb.collection('mall_promos').get())))
        .filter((p) => isPublicPromo(p) && (!mallFilter || p.mallId === mallFilter))
        .sort(byCmsOrder)
        .map(({ createdBy, updatedBy, ...promo }) => promo);
      return res.json({ promos, logoPresets: TENANT_LOGO_PRESETS });
    } catch (err) {
      return sendError(res, err, 'Promo belum bisa dimuat.');
    }
  });

  // MALL SHOPPING RECEIPT -> BASKO PRIVILEGE POINTS ENGINE (O2O SYNERGY)
  app.get('/api/receipts/mine', requireDb, requireAuth, async (req, res) => {
    try {
      const snap = await adminDb.collection('mall_receipts').where('ownerId', '==', req.user.uid).get();
      const receipts = docsOf(snap).sort(newestFirst()).map(({ possibleDuplicate, reviewedBy, revokedBy, ...r }) => r);
      return res.json({ receipts });
    } catch (err) {
      return sendError(res, err, 'Gagal memuat riwayat klaim struk.');
    }
  });

  app.post('/api/receipts/claim', requireDb, requireAuth, async (req, res) => {
    try {
      const { receipt, ...rest } = await submitReceipt(adminDb, { user: req.user, input: req.body || {} });
      const { possibleDuplicate, ...visible } = receipt;
      return res.status(201).json({ receipt: visible, ...rest });
    } catch (err) {
      return sendError(res, err, 'Gagal mengirim struk belanja.');
    }
  });

  app.post('/api/admin/receipts/:id/review', requireDb, requireAdmin, async (req, res) => {
    try {
      return res.json(
        await reviewReceipt(adminDb, {
          id: req.params.id,
          decision: req.body?.decision,
          note: String(req.body?.note || '').trim().slice(0, 200),
          adminLabel: adminLabelOf(req)
        })
      );
    } catch (err) {
      return sendError(res, err, 'Gagal memeriksa struk.');
    }
  });

  app.get('/api/mall-events', async (req, res) => {
    const mallFilter = String(req.query.mallId || '').trim();
    if (!adminDb) return res.json({ events: [] });
    try {
      await ensureMallEventsSeeded();
      const events = (await publicCache.get('events', async () => docsOf(await adminDb.collection('mall_events').get())))
        .filter((e) => isPublicEvent(e) && (!mallFilter || e.mallId === mallFilter))
        .sort(byCmsOrder)
        .map(({ createdBy, updatedBy, ...event }) => event);
      return res.json({ events });
    } catch (err) {
      return sendError(res, err, 'Event belum bisa dimuat.');
    }
  });

  app.post('/api/events/:id/register', requireDb, requireAuth, async (req, res) => {
    try {
      const result = await registerForEvent(adminDb, { user: req.user, eventId: req.params.id, input: req.body || {}, isVisible: isPublicEvent });
      publicCache.clear('events');
      return res.status(result.alreadyRegistered ? 200 : 201).json(result);
    } catch (err) {
      return sendError(res, err, 'Gagal mendaftar event.');
    }
  });

  app.post('/api/events/:id/cancel', requireDb, requireAuth, async (req, res) => {
    try {
      const result = await cancelEventRegistration(adminDb, { user: req.user, eventId: req.params.id });
      publicCache.clear('events');
      return res.json(result);
    } catch (err) {
      return sendError(res, err, 'Gagal membatalkan pendaftaran event.');
    }
  });

  app.post('/api/admin/vouchers/redeem', requireDb, requireAdmin, async (req, res) => {
    try {
      return res.json(await redeemVoucher(adminDb, { code: req.body?.code, adminLabel: adminLabelOf(req) }));
    } catch (err) {
      return sendError(res, err, 'Gagal menukar voucher.');
    }
  });

  // Admin Mall Promo & Tenant Logo CMS (`POST / PATCH / DELETE /api/admin/mall-promos`)
  app.post('/api/admin/mall-promos', requireDb, requireAdmin, async (req, res) => {
    const parsed = sanitizeMallPromoPayload(req.body, false);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    try {
      await ensureMallPromosSeeded();
      const nowIso = new Date().toISOString();
      const docRef = adminDb.collection('mall_promos').doc();
      const record = {
        ...parsed.data,
        sortOrder: parsed.data.sortOrder ?? 10,
        createdBy: req.user?.email || 'admin-api',
        createdAt: nowIso,
        updatedAt: nowIso
      };
      await docRef.set(record);
      publicCache.clear('promos');
      return res.status(201).json({ promo: { id: docRef.id, ...record } });
    } catch (err) {
      return sendError(res, err, 'Gagal menambah promo mall.');
    }
  });

  app.patch('/api/admin/mall-promos/:id', requireDb, requireAdmin, async (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ error: 'ID promo tidak valid.' });
    const parsed = sanitizeMallPromoPayload(req.body, true);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    if (Object.keys(parsed.data).length === 0) {
      return res.status(400).json({ error: 'Tidak ada perubahan yang dikirim.' });
    }
    try {
      await ensureMallPromosSeeded();
      const ref = adminDb.collection('mall_promos').doc(id);
      const snap = await ref.get();
      if (!snap.exists) return res.status(404).json({ error: 'Promo mall tidak ditemukan.' });
      const updates = {
        ...parsed.data,
        sample: keepsSample({ id, ...snap.data() }, LEGACY_SAMPLE_PROMO_IDS, parsed.data),
        updatedBy: req.user?.email || 'admin-api',
        updatedAt: new Date().toISOString()
      };
      await ref.set(updates, { merge: true });
      publicCache.clear('promos');
      return res.json({ promo: { id: snap.id, ...snap.data(), ...updates } });
    } catch (err) {
      return sendError(res, err, 'Gagal memperbarui promo mall.');
    }
  });

  app.delete('/api/admin/mall-promos/:id', requireDb, requireAdmin, async (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ error: 'ID promo tidak valid.' });
    try {
      await ensureMallPromosSeeded();
      const ref = adminDb.collection('mall_promos').doc(id);
      const snap = await ref.get();
      if (!snap.exists) return res.status(404).json({ error: 'Promo mall tidak ditemukan.' });
      await ref.delete();
      publicCache.clear('promos');
      return res.json({ deleted: true, id });
    } catch (err) {
      return sendError(res, err, 'Gagal menghapus promo mall.');
    }
  });

  // Admin Mall Atrium Events CMS (`POST / PATCH / DELETE /api/admin/mall-events`)
  app.post('/api/admin/mall-events', requireDb, requireAdmin, async (req, res) => {
    const parsed = sanitizeMallEventPayload(req.body, false);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    try {
      await ensureMallEventsSeeded();
      const nowIso = new Date().toISOString();
      const docRef = adminDb.collection('mall_events').doc();
      const record = {
        ...parsed.data,
        sortOrder: 10,
        createdBy: req.user?.email || 'admin-api',
        createdAt: nowIso,
        updatedAt: nowIso
      };
      await docRef.set(record);
      publicCache.clear('events');
      return res.status(201).json({ event: { id: docRef.id, ...record } });
    } catch (err) {
      return sendError(res, err, 'Gagal menambah event atrium.');
    }
  });

  app.patch('/api/admin/mall-events/:id', requireDb, requireAdmin, async (req, res) => {
    const id = String(req.params.id || '').trim();
    const parsed = sanitizeMallEventPayload(req.body, true);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    try {
      await ensureMallEventsSeeded();
      const ref = adminDb.collection('mall_events').doc(id);
      const snap = await ref.get();
      if (!snap.exists) return res.status(404).json({ error: 'Event tidak ditemukan.' });
      const updates = { ...parsed.data, sample: keepsSample({ id, ...snap.data() }, LEGACY_SAMPLE_EVENT_IDS, parsed.data), updatedBy: req.user?.email || 'admin-api', updatedAt: new Date().toISOString() };
      await ref.set(updates, { merge: true });
      publicCache.clear('events');
      return res.json({ event: { id: snap.id, ...snap.data(), ...updates } });
    } catch (err) {
      return sendError(res, err, 'Gagal memperbarui event.');
    }
  });

  app.delete('/api/admin/mall-events/:id', requireDb, requireAdmin, async (req, res) => {
    try {
      await ensureMallEventsSeeded();
      const result = await deleteEvent(adminDb, { eventId: req.params.id });
      publicCache.clear('events');
      return res.json(result);
    } catch (err) {
      return sendError(res, err, 'Gagal menghapus event.');
    }
  });

  // Admin Mall Receipt Fraud Audit: Revoke Claimed Receipt & Atomically Revert Member Points
  app.post('/api/admin/receipts/:id/revoke', requireDb, requireAdmin, async (req, res) => {
    const id = req.params.id;
    const reason = String(req.body?.reason || 'Dibatalkan oleh verifikasi staf mall').trim().slice(0, 200);
    try {
      const receiptRef = adminDb.collection('mall_receipts').doc(id);
      const result = await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(receiptRef);
        if (!snap.exists) throw new HttpError(404, 'Data struk belanja tidak ditemukan.');
        const receipt = snap.data();
        if (receipt.status !== 'credited') throw new HttpError(409, 'Struk ini tidak punya poin yang bisa ditarik.');
        const loyalty = await readLoyalty(tx, adminDb, receipt.ownerId, `receipt_${id}`);
        const nowIso = new Date().toISOString();
        let member = null;
        if (loyalty.earned) member = reverseLoyalty(tx, adminDb, loyalty, nowIso);
        else if (loyalty.member) {
          // Struk versi lama belum punya catatan poin.
          member = applyDelta(loyalty.member, { points: -(Number(receipt.pointsEarned) || 0), spend: -(Number(receipt.amount) || 0) }, nowIso);
          tx.set(loyalty.memberRef, member, { merge: true });
        }
        const changes = { status: 'revoked', revokeReason: reason, revokedBy: adminLabelOf(req), revokedAt: nowIso, updatedAt: nowIso };
        tx.update(receiptRef, changes);
        return { receipt: { id, ...receipt, ...changes }, member };
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err, 'Gagal membatalkan poin struk.');
    }
  });

  app.get('/api/vouchers/mine', requireDb, requireAuth, async (req, res) => {
    try {
      const snap = await adminDb.collection('vouchers').where('ownerId', '==', req.user.uid).get();
      return res.json({ vouchers: docsOf(snap).map(withVoucherStatus).sort(newestFirst('claimedAt')) });
    } catch (err) {
      return sendError(res, err, 'Gagal memuat voucher mall.');
    }
  });

  app.post('/api/vouchers/claim', requireDb, requireAuth, async (req, res) => {
    try {
      const result = await claimVoucher(adminDb, { user: req.user, promoId: req.body?.promoId, isVisible: isPublicPromo });
      return res.status(result.alreadyClaimed ? 200 : 201).json(result);
    } catch (err) {
      return sendError(res, err, 'Gagal mengklaim voucher mall.');
    }
  });
}
