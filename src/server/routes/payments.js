// Status tagihan dan pemberitahuan dari penyedia pembayaran.
import { availableChannels, getGatewayConfig, verifyXenditWebhook, verifyDuitkuWebhook } from '../paymentGateway.js';
import { HttpError, sendError } from '../errors.js';
import { applyProviderEvent, effectiveStatus, expireIfDue, settlePayment } from '../bookingFlow.js';

export function registerPaymentsRoutes(app, ctx) {
  const { adminDb, isDemo, requireDb, requireAuth, syncBookingToPms } = ctx;

  app.get('/api/payment-methods', (_req, res) => {
    const cfg = getGatewayConfig();
    res.json({
      onlinePaymentEnabled: cfg.onlinePaymentEnabled,
      demo: isDemo,
      channels: availableChannels(cfg).map(({ id, group, label, sub, badge, bookingMethod }) => ({ id, group, label, sub, badge, bookingMethod }))
    });
  });

  app.get('/api/payments/:bookingId', requireDb, requireAuth, async (req, res) => {
    try {
      const bookingId = req.params.bookingId;
      const found = await adminDb.collection('bookings').doc(bookingId).get();
      if (!found.exists || found.data().ownerId !== req.user.uid) throw new HttpError(404, 'Data pembayaran tidak ditemukan.');
      const booking = await expireIfDue(adminDb, bookingId);
      const paySnap = await adminDb.collection('payments').doc(bookingId).get();
      return res.json({ booking, payment: paySnap.exists ? paySnap.data() : null });
    } catch (err) {
      return sendError(res, err, 'Gagal memuat status pembayaran.');
    }
  });

  // Hanya ada di mode demo. Di situs asli alamat ini tidak terdaftar sama sekali.
  if (isDemo) {
    app.post('/api/payments/:bookingId/simulate-paid', requireAuth, async (req, res) => {
      try {
        const found = await adminDb.collection('bookings').doc(req.params.bookingId).get();
        if (!found.exists || found.data().ownerId !== req.user.uid) throw new HttpError(404, 'Tagihan tidak ditemukan.');
        if (effectiveStatus(found.data()) !== 'pending_payment') throw new HttpError(409, 'Reservasi ini tidak sedang menunggu pembayaran.');
        return res.json(await settlePayment(adminDb, { bookingId: req.params.bookingId }));
      } catch (err) {
        return sendError(res, err, 'Simulasi gagal.');
      }
    });
  }

  async function handleProviderEvent(res, event) {
    try {
      if (!event.bookingCode) throw new HttpError(400, 'Kode pesanan kosong.');
      const result = await applyProviderEvent(adminDb, event);
      if (result.changed && result.booking) {
        const name = result.payment.status === 'paid' ? 'payment.settled' : `payment.${result.payment.status}`;
        await syncBookingToPms(result.booking, result.payment, name);
      }
      return res.json({ received: true });
    } catch (err) {
      return sendError(res, err, 'Webhook belum bisa diproses.');
    }
  }

  app.post('/api/webhooks/xendit', requireDb, async (req, res) => {
    if (!verifyXenditWebhook(req.headers['x-callback-token']).ok) return res.status(401).json({ error: 'Token webhook tidak valid' });
    const body = req.body || {};
    const outcome = { PAID: 'paid', SETTLED: 'paid', EXPIRED: 'expired' }[String(body.status || '').toUpperCase()] || 'other';
    return handleProviderEvent(res, {
      provider: 'xendit',
      bookingCode: String(body.external_id || '').trim().toUpperCase(),
      amount: outcome === 'paid' ? body.paid_amount ?? body.amount : body.amount,
      currency: body.currency || 'IDR',
      outcome,
      reference: String(body.id || ''),
      eventId: String(body.id || ''),
      paidAt: body.paid_at || null
    });
  });

  app.post('/api/webhooks/duitku', requireDb, async (req, res) => {
    const { merchantCode, amount, merchantOrderId, signature, resultCode, reference } = req.body || {};
    if (!verifyDuitkuWebhook({ merchantCode, amount, merchantOrderId, signature }).ok) {
      return res.status(401).json({ error: 'Tanda tangan webhook tidak valid' });
    }
    return handleProviderEvent(res, {
      provider: 'duitku',
      bookingCode: String(merchantOrderId || '').trim().toUpperCase(),
      amount,
      outcome: String(resultCode) === '00' ? 'paid' : 'failed',
      reference: String(reference || ''),
      eventId: String(reference || '')
    });
  });
}
