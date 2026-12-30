import crypto from 'node:crypto';
import { isDemoAllowed } from './demoMode.js';

export const PAYMENT_CHANNELS = [
  {
    id: 'qris',
    group: 'instant',
    label: 'QRIS Instant',
    sub: 'GoPay, OVO, DANA, ShopeePay & Mobile Banking',
    badge: 'Paling Cepat',
    bookingMethod: 'virtual_account',
    xenditMethod: 'QRIS',
    duitkuCode: 'SP',
    vaPrefix: null
  },
  {
    id: 'va_bca',
    group: 'va',
    label: 'BCA Virtual Account',
    sub: 'Verifikasi otomatis via m-BCA / KlikBCA',
    badge: 'Populer',
    bookingMethod: 'virtual_account',
    xenditMethod: 'BCA',
    duitkuCode: 'BC',
    vaPrefix: '39018'
  },
  {
    id: 'va_mandiri',
    group: 'va',
    label: 'Mandiri Virtual Account',
    sub: "Verifikasi otomatis via Livin' by Mandiri",
    badge: null,
    bookingMethod: 'virtual_account',
    xenditMethod: 'MANDIRI',
    duitkuCode: 'M2',
    vaPrefix: '88608'
  },
  {
    id: 'va_bni',
    group: 'va',
    label: 'BNI Virtual Account',
    sub: 'Verifikasi otomatis via wondr / BNI Mobile',
    badge: null,
    bookingMethod: 'virtual_account',
    xenditMethod: 'BNI',
    duitkuCode: 'I1',
    vaPrefix: '82770'
  },
  {
    id: 'va_bri',
    group: 'va',
    label: 'BRI Virtual Account',
    sub: 'Verifikasi otomatis via BRImo',
    badge: null,
    bookingMethod: 'virtual_account',
    xenditMethod: 'BRI',
    duitkuCode: 'BR',
    vaPrefix: '12880'
  },
  {
    id: 'ewallet_dana',
    group: 'ewallet',
    label: 'E-Wallet (DANA / OVO / GoPay)',
    sub: 'Bayar langsung dari aplikasi e-wallet',
    badge: null,
    bookingMethod: 'virtual_account',
    xenditMethod: 'DANA',
    duitkuCode: 'DA',
    vaPrefix: null
  },
  {
    id: 'credit_card',
    group: 'card',
    label: 'Kartu Kredit / Debit',
    sub: 'Visa, Mastercard, JCB · 3D Secure',
    badge: null,
    bookingMethod: 'credit_card',
    xenditMethod: 'CREDIT_CARD',
    duitkuCode: 'VC',
    vaPrefix: null
  },
  {
    id: 'pay_at_hotel',
    group: 'hotel',
    label: 'Bayar di Hotel saat Check-In',
    sub: 'Tanpa DP hari ini · Pembatalan gratis H-1',
    badge: 'Fleksibel',
    bookingMethod: 'pay_at_hotel',
    xenditMethod: null,
    duitkuCode: null,
    vaPrefix: null
  }
];

// null bila kanal tidak dikenal. Pemanggil harus menolak, bukan mengganti diam-diam.
export function resolvePaymentChannel(channelId, fallbackPaymentMethod = 'pay_at_hotel') {
  if (channelId) return PAYMENT_CHANNELS.find((c) => c.id === channelId) || null;
  const fallbackId = { credit_card: 'credit_card', virtual_account: 'qris' }[fallbackPaymentMethod] || 'pay_at_hotel';
  return PAYMENT_CHANNELS.find((c) => c.id === fallbackId);
}

// Pembayaran online hanya aktif bila PAYMENT_PROVIDER dipilih dengan sengaja DAN semua kuncinya lengkap,
// termasuk token webhook. Tanpa itu, website hanya menawarkan bayar di hotel.
export function getGatewayConfig(env = process.env) {
  const requested = String(env.PAYMENT_PROVIDER || '').toLowerCase().trim();
  const xenditConfigured = Boolean(env.XENDIT_SECRET_KEY && env.XENDIT_WEBHOOK_TOKEN);
  const duitkuConfigured = Boolean(env.DUITKU_MERCHANT_CODE && env.DUITKU_API_KEY);
  const demo = isDemoAllowed(env);

  let activeProvider = 'none';
  if (demo) activeProvider = 'demo';
  else if (requested === 'xendit' && xenditConfigured) activeProvider = 'xendit';
  else if (requested === 'duitku' && duitkuConfigured) activeProvider = 'duitku';

  return {
    activeProvider,
    onlinePaymentEnabled: activeProvider !== 'none',
    sandboxMode: activeProvider === 'demo',
    supportedProviders: ['xendit', 'duitku'],
    xenditConfigured,
    duitkuConfigured,
    duitkuEnv: env.DUITKU_ENV === 'production' ? 'production' : 'sandbox',
    pmsWebhookConfigured: Boolean(env.PMS_WEBHOOK_URL)
  };
}

export function availableChannels(cfg = getGatewayConfig()) {
  return PAYMENT_CHANNELS.filter((c) => c.id === 'pay_at_hotel' || cfg.onlinePaymentEnabled);
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function createGatewayPayment({ booking, channel, baseUrl, cfg = getGatewayConfig() }) {
  const now = new Date();
  const expiresAt = booking.holdExpiresAt || new Date(now.getTime() + 60 * 60 * 1000).toISOString();

  if (channel.id === 'pay_at_hotel') {
    return {
      paymentId: booking.id,
      bookingId: booking.id,
      bookingCode: booking.bookingCode,
      ownerId: booking.ownerId,
      provider: 'hotel_frontdesk',
      sandboxMode: false,
      channelId: channel.id,
      channelLabel: channel.label,
      amount: booking.totalPrice,
      currency: 'IDR',
      status: 'pay_at_hotel',
      reference: `FO-${booking.bookingCode}`,
      invoiceUrl: null,
      vaNumber: null,
      qrString: null,
      expiresAt: null,
      paidAt: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString()
    };
  }

  const provider = cfg.activeProvider;

  // 1) LIVE XENDIT INVOICE API v2
  if (provider === 'xendit') {
    const authHeader = Buffer.from(`${process.env.XENDIT_SECRET_KEY}:`).toString('base64');
    const payload = {
      external_id: booking.bookingCode,
      amount: booking.totalPrice,
      currency: 'IDR',
      payer_email: booking.guestEmail,
      description: `Reservasi ${booking.propertyName} — ${booking.roomName} (${booking.checkIn} s/d ${booking.checkOut})`,
      invoice_duration: 3600,
      payment_methods: channel.xenditMethod ? [channel.xenditMethod] : undefined,
      customer: {
        given_names: booking.guestName,
        email: booking.guestEmail,
        mobile_number: booking.guestPhone
      },
      success_redirect_url: `${baseUrl}/hotel-padang?payment=success&code=${encodeURIComponent(booking.bookingCode)}`,
      failure_redirect_url: `${baseUrl}/hotel-padang?payment=failed&code=${encodeURIComponent(booking.bookingCode)}`
    };
    const resp = await fetch('https://api.xendit.co/v2/invoices', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000)
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.message || `Xendit invoice error (HTTP ${resp.status})`);
    }
    if (!data.id || !data.invoice_url) throw new Error('Xendit tidak mengembalikan tagihan yang lengkap');
    return {
      paymentId: booking.id,
      bookingId: booking.id,
      bookingCode: booking.bookingCode,
      ownerId: booking.ownerId,
      provider: 'xendit',
      sandboxMode: false,
      channelId: channel.id,
      channelLabel: channel.label,
      amount: booking.totalPrice,
      currency: 'IDR',
      status: 'pending',
      reference: data.id,
      invoiceUrl: data.invoice_url || null,
      vaNumber: data.available_banks?.[0]?.bank_account_number || null,
      qrString: null,
      expiresAt: data.expiry_date || expiresAt,
      paidAt: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString()
    };
  }

  // 2) LIVE DUITKU INQUIRY API v2
  if (provider === 'duitku') {
    const merchantCode = process.env.DUITKU_MERCHANT_CODE;
    const apiKey = process.env.DUITKU_API_KEY;
    const merchantOrderId = booking.bookingCode;
    const paymentAmount = booking.totalPrice;
    const signature = crypto
      .createHash('md5')
      .update(`${merchantCode}${merchantOrderId}${paymentAmount}${apiKey}`)
      .digest('hex');
    const endpoint =
      cfg.duitkuEnv === 'production'
        ? 'https://passport.duitku.com/webapi/api/merchant/v2/inquiry'
        : 'https://sandbox.duitku.com/webapi/api/merchant/v2/inquiry';

    const payload = {
      merchantCode,
      paymentAmount,
      paymentMethod: channel.duitkuCode || 'SP',
      merchantOrderId,
      productDetails: `${booking.propertyName} - ${booking.roomName} (${booking.nights} malam)`,
      email: booking.guestEmail,
      phoneNumber: booking.guestPhone,
      customerVaName: booking.guestName.slice(0, 20),
      callbackUrl: `${baseUrl}/api/webhooks/duitku`,
      returnUrl: `${baseUrl}/hotel-padang?payment=return&code=${encodeURIComponent(booking.bookingCode)}`,
      signature,
      expiryPeriod: 60
    };
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000)
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || (data.statusCode && data.statusCode !== '00')) {
      throw new Error(data?.statusMessage || data?.Message || `Duitku inquiry error (HTTP ${resp.status})`);
    }
    if (!data.reference) throw new Error('Duitku tidak mengembalikan nomor referensi');
    return {
      paymentId: booking.id,
      bookingId: booking.id,
      bookingCode: booking.bookingCode,
      ownerId: booking.ownerId,
      provider: 'duitku',
      sandboxMode: cfg.duitkuEnv !== 'production',
      channelId: channel.id,
      channelLabel: channel.label,
      amount: booking.totalPrice,
      currency: 'IDR',
      status: 'pending',
      reference: data.reference,
      invoiceUrl: data.paymentUrl || null,
      vaNumber: data.vaNumber || null,
      qrString: data.qrString || null,
      expiresAt,
      paidAt: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString()
    };
  }

  // 3) MODE DEMO: tanpa nomor VA atau QRIS tiruan, supaya tidak ada yang mencoba mentransfer uang.
  if (provider === 'demo') {
    return {
      paymentId: booking.id,
      bookingId: booking.id,
      bookingCode: booking.bookingCode,
      ownerId: booking.ownerId,
      provider: 'demo',
      sandboxMode: true,
      channelId: channel.id,
      channelLabel: channel.label,
      amount: booking.totalPrice,
      currency: 'IDR',
      status: 'pending',
      reference: `DEMO-${booking.bookingCode}`,
      invoiceUrl: null,
      vaNumber: null,
      qrString: null,
      expiresAt,
      paidAt: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString()
    };
  }

  throw new Error('Pembayaran online belum diaktifkan');
}

export function verifyXenditWebhook(callbackToken) {
  const expected = process.env.XENDIT_WEBHOOK_TOKEN;
  if (!expected) return { ok: false, reason: 'XENDIT_WEBHOOK_TOKEN not configured' };
  return { ok: safeEqual(callbackToken, expected) };
}

export function verifyDuitkuWebhook({ merchantCode, amount, merchantOrderId, signature }) {
  const expectedMerchant = process.env.DUITKU_MERCHANT_CODE;
  const apiKey = process.env.DUITKU_API_KEY;
  if (!expectedMerchant || !apiKey) {
    return { ok: false, reason: 'Duitku credentials not configured' };
  }
  if (String(merchantCode || '') !== expectedMerchant) {
    return { ok: false, reason: 'Merchant code mismatch' };
  }
  const computed = crypto
    .createHash('md5')
    .update(`${merchantCode}${amount}${merchantOrderId}${apiKey}`)
    .digest('hex');
  return { ok: safeEqual(String(signature || '').toLowerCase(), computed.toLowerCase()) };
}

export function buildPmsBookingPayload(booking, payment, eventType = 'reservation.created') {
  return {
    schemaVersion: '1.0',
    eventType,
    channel: 'BASKO_DIRECT_WEB',
    emittedAt: new Date().toISOString(),
    property: {
      code: booking.propertyId === 'basko-city-resort' ? 'BCR-PDG' : 'GBH-PDG',
      id: booking.propertyId,
      name: booking.propertyName,
      city: 'Padang',
      province: 'Sumatera Barat'
    },
    reservation: {
      id: booking.id,
      bookingCode: booking.bookingCode,
      status: booking.status,
      roomId: booking.roomId,
      roomName: booking.roomName,
      ratePlan: booking.ratePlan,
      ratePlanLabel: booking.ratePlanLabel,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      nights: booking.nights,
      roomsCount: booking.roomsCount,
      adults: booking.adults,
      children: booking.children,
      addons: booking.addons || [],
      specialRequest: booking.specialRequest || ''
    },
    guest: {
      name: booking.guestName,
      email: booking.guestEmail,
      phone: booking.guestPhone,
      memberUid: booking.ownerId
    },
    pricing: {
      currency: 'IDR',
      subtotal: booking.subtotal,
      discount: booking.discount,
      taxAndService: booking.taxAndService,
      totalPrice: booking.totalPrice
    },
    payment: payment
      ? {
          provider: payment.provider,
          channelId: payment.channelId,
          channelLabel: payment.channelLabel,
          status: payment.status,
          reference: payment.reference,
          paidAt: payment.paidAt || null
        }
      : {
          provider: 'hotel_frontdesk',
          channelId: booking.paymentMethod || 'pay_at_hotel',
          status: booking.paymentMethod === 'pay_at_hotel' ? 'pay_at_hotel' : 'pending',
          reference: null,
          paidAt: null
        }
  };
}

export async function dispatchPmsWebhook(payload) {
  const url = process.env.PMS_WEBHOOK_URL;
  if (!url) {
    return { delivered: false, status: 'queued_for_pms', note: 'PMS_WEBHOOK_URL not configured — stored in Firestore pms_outbox' };
  }
  const bodyStr = JSON.stringify(payload);
  const secret = process.env.PMS_WEBHOOK_SECRET || '';
  const signature = secret
    ? crypto.createHmac('sha256', secret).update(bodyStr).digest('hex')
    : '';

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Basko-Event': payload.eventType,
        ...(signature ? { 'X-Basko-Signature': `sha256=${signature}` } : {})
      },
      body: bodyStr,
      signal: AbortSignal.timeout(8000)
    });
    return {
      delivered: resp.ok,
      status: resp.ok ? 'delivered' : `http_${resp.status}`,
      httpStatus: resp.status
    };
  } catch (err) {
    return {
      delivered: false,
      status: 'delivery_failed',
      note: err?.message || 'Timeout/network error'
    };
  }
}
