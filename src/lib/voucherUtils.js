// Smart E-Voucher Toolkit utilities (Calendar .ics, WhatsApp confirmation, Maps navigation, Payment badge)

export function formatPaymentBadge(payment, fallbackMethod = 'pay_at_hotel') {
  const status = payment?.status || (fallbackMethod === 'pay_at_hotel' ? 'pay_at_hotel' : 'pending');
  const channelLabel = payment?.channelLabel || (
    fallbackMethod === 'credit_card'
      ? 'Kartu Kredit / Debit'
      : fallbackMethod === 'virtual_account'
      ? 'Transfer Virtual Account / QRIS'
      : 'Bayar di Hotel'
  );

  const fixed = {
    paid: ['Lunas', 'paid'],
    pay_at_hotel: ['Bayar di hotel saat check-in', 'hotel'],
    expired: ['Batas bayar lewat', 'danger'],
    failed: ['Pembayaran gagal', 'danger'],
    cancelled: ['Tidak ditagih', 'muted'],
    refund_pending: ['Menunggu pengembalian dana', 'pending'],
    refunded: ['Dana sudah dikembalikan', 'muted']
  }[status];
  if (!fixed) return { status: 'pending', label: `Menunggu pembayaran · ${channelLabel}`, tone: 'pending' };
  return { status, label: status === 'paid' ? `Lunas · ${channelLabel}` : fixed[0], tone: fixed[1] };
}

const BOOKING_STATUS = {
  confirmed: { label: 'Terkonfirmasi', className: 'status-confirmed' },
  pending_payment: { label: 'Menunggu pembayaran', className: 'status-pending' },
  expired: { label: 'Kedaluwarsa', className: 'status-cancelled' },
  cancelled: { label: 'Dibatalkan', className: 'status-cancelled' }
};

export function bookingStatusView(status) {
  return BOOKING_STATUS[status] || { label: 'Perlu dicek', className: 'status-pending' };
}

export function getPropertyMapsUrl(propertyId, propertyName = '') {
  if (propertyId === 'basko-city-resort' || propertyName.toLowerCase().includes('resort')) {
    return 'https://www.google.com/maps/search/?api=1&query=Basko+City+Mall+Jl+By+Pass+KM+9+Padang';
  }
  return 'https://www.google.com/maps/search/?api=1&query=Grand+Basko+Hotel+Padang+Jl+Prof+Dr+Hamka+No+2A';
}

export function buildWhatsAppVoucherUrl(booking, payment) {
  const payBadge = formatPaymentBadge(payment, booking?.paymentMethod);
  const priceText = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(booking?.totalPrice || 0);

  const lines = [
    `*E-Voucher ${booking?.propertyName || 'Grand Basko Hotel Padang'}*`,
    ``,
    `• *Kode Booking:* ${booking?.bookingCode || '-'}`,
    `• *Nama Tamu:* ${booking?.guestName || '-'}`,
    `• *Tipe Kamar:* ${booking?.roomName || '-'} (${booking?.ratePlanLabel || '-'})`,
    `• *Tanggal:* ${booking?.checkIn || '-'} s/d ${booking?.checkOut || '-'} (${booking?.nights || 1} malam, ${booking?.roomsCount || 1} kamar)`,
    `• *Total:* ${priceText}`,
    `• *Status Pembayaran:* ${payBadge.label}`
  ];
  // Tamu memilih sendiri penerimanya (diri sendiri atau teman seperjalanan).
  return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function downloadBookingCalendarIcs(booking) {
  if (!booking?.checkIn || !booking?.checkOut) return;
  const startDate = booking.checkIn.replace(/-/g, '');
  const endDate = booking.checkOut.replace(/-/g, '');
  const uid = `${booking.bookingCode || Date.now()}@baskopadang.com`;
  const location =
    booking.propertyId === 'basko-city-resort'
      ? 'Basko Resort, Jl. By Pass KM 9, Kalumbuk, Padang, Sumatera Barat'
      : 'Grand Basko Hotel Padang, Jl. Prof. Dr. Hamka No. 2A, Air Tawar, Padang, Sumatera Barat';

  const summary = `Menginap di ${booking.propertyName} (${booking.bookingCode})`;
  const description = [
    `Kode Booking: ${booking.bookingCode}`,
    `Kamar: ${booking.roomName} (${booking.ratePlanLabel})`,
    `Tamu: ${booking.guestName}`,
    `Check-in mulai 14:00 WIB | Check-out maksimal 12:00 WIB`,
    `Telepon Resepsionis: (0751) 448-8888`
  ].join('\\n');

  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Basko Lifestyle//Direct Booking//ID',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART:${startDate}T140000`,
    `DTEND:${endDate}T120000`,
    `SUMMARY:${summary}`,
    `LOCATION:${location}`,
    `DESCRIPTION:${description}`,
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Basko-Padang-${booking.bookingCode || 'voucher'}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
