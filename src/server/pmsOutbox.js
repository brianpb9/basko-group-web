// Catatan reservasi untuk sistem hotel (PMS). Dikirim bila alamatnya sudah dipasang.
import { buildPmsBookingPayload, dispatchPmsWebhook } from './paymentGateway.js';

export function createPmsSync({ adminDb, isDemo }) {
  return async function syncBookingToPms(booking, payment, eventType) {
    const payload = buildPmsBookingPayload(booking, payment, eventType);
    const delivery = isDemo ? { delivered: false, status: 'demo' } : await dispatchPmsWebhook(payload);
    if (adminDb && booking?.id) {
      try {
        await adminDb.collection('pms_outbox').doc(booking.id).set(
          {
            bookingId: booking.id,
            bookingCode: booking.bookingCode,
            propertyCode: payload.property.code,
            lastEvent: eventType,
            payload,
            delivery,
            updatedAt: new Date().toISOString()
          },
          { merge: true }
        );
      } catch (err) {
        console.warn('PMS outbox write warning:', err?.message || err);
      }
    }
    return delivery;
  };
}
