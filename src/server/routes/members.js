// Kartu Basko Privilege: daftar sendiri dan pengaturan oleh petugas.
import { rewardsFor } from '../../data/rewards.js';
import { HttpError, sendError } from '../errors.js';
import { adjustCard, guestProfile, issueCard, registerMember } from '../memberFlow.js';
import { redeemReward } from '../rewardFlow.js';
import { adminLabelOf, wholeNumber } from '../http/helpers.js';

// Admin Member Card Management: Issue New VIP Card or Update Tier & Points
const ALLOWED_MEMBER_TIERS = new Set(['Classic', 'Silver', 'Gold', 'Platinum']);

const parsePoints = (value, min) => {
  const points = wholeNumber(value);
  if (!Number.isFinite(points) || points < min || points > 5000000) throw new HttpError(400, 'Jumlah poin tidak valid.');
  return points;
};

export function registerMembersRoutes(app, ctx) {
  const { adminDb, isDemo, requireDb, requireAuth, requireAdmin } = ctx;
  const rewards = rewardsFor(isDemo);

  app.post('/api/admin/members', requireDb, requireAdmin, async (req, res) => {
    try {
      const body = req.body || {};
      const name = String(body.name || '').trim().slice(0, 120);
      const tier = body.tier ?? 'Classic';
      if (name.length < 2) throw new HttpError(400, 'Nama pemegang kartu minimal 2 karakter.');
      if (!ALLOWED_MEMBER_TIERS.has(tier)) throw new HttpError(400, 'Level kartu harus Classic, Silver, Gold, atau Platinum.');
      const member = await issueCard(adminDb, {
        input: { name, email: body.email, whatsapp: String(body.whatsapp || '').trim().slice(0, 32), rsvpResort: body.rsvpResort },
        tier,
        points: parsePoints(body.points ?? 250, 0),
        adminLabel: adminLabelOf(req)
      });
      return res.status(201).json({ member });
    } catch (err) {
      return sendError(res, err, 'Gagal menerbitkan kartu member.');
    }
  });

  app.patch('/api/admin/members/:uid', requireDb, requireAdmin, async (req, res) => {
    try {
      const body = req.body || {};
      const changes = {};
      if (body.tier !== undefined) {
        if (!ALLOWED_MEMBER_TIERS.has(body.tier)) throw new HttpError(400, 'Level kartu harus Classic, Silver, Gold, atau Platinum.');
        changes.tier = body.tier;
      }
      if (body.points !== undefined) changes.points = parsePoints(body.points, 0);
      else if (body.pointsDelta !== undefined) changes.pointsDelta = parsePoints(body.pointsDelta, -5000000);
      if (typeof body.rsvpResort === 'boolean') changes.rsvpResort = body.rsvpResort;
      if (typeof body.active === 'boolean') changes.active = body.active;
      if (body.name) changes.name = String(body.name).trim().slice(0, 120);
      if (body.whatsapp !== undefined) changes.whatsapp = String(body.whatsapp).trim().slice(0, 32);
      return res.json({ member: await adjustCard(adminDb, { uid: req.params.uid, changes, adminLabel: adminLabelOf(req) }) });
    } catch (err) {
      return sendError(res, err, 'Gagal memperbarui kartu member.');
    }
  });

  app.get('/api/rewards', (_req, res) => res.json({ rewards }));

  app.post('/api/rewards/redeem', requireDb, requireAuth, async (req, res) => {
    try {
      const { rewardId, requestId } = req.body || {};
      const result = await redeemReward(adminDb, { user: req.user, rewards, rewardId, requestId });
      return res.status(result.alreadyRedeemed ? 200 : 201).json(result);
    } catch (err) {
      return sendError(res, err, 'Gagal menukar poin.');
    }
  });

  app.get('/api/membership/me', requireDb, requireAuth, async (req, res) => {
    try {
      const snap = await adminDb.collection('members').doc(req.user.uid).get();
      return res.json({ member: snap.exists ? snap.data() : guestProfile(req.user) });
    } catch (err) {
      return sendError(res, err, 'Gagal memuat profil member.');
    }
  });

  app.post('/api/membership/register', requireDb, requireAuth, async (req, res) => {
    try {
      const result = await registerMember(adminDb, { user: req.user, input: req.body || {} });
      return res.status(result.created ? 201 : 200).json(result);
    } catch (err) {
      return sendError(res, err, 'Gagal menyimpan kartu member.');
    }
  });
}
