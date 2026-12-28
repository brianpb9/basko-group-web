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

  if (status === 'paid') {
    return { status, label: `Lunas · ${channelLabel}`, tone: 'paid' };
  }
  if (status === 'pay_at_hotel') {
    return { status, label: 'Bayar di Hotel saat Check-In', tone: 'hotel' };
  }
  if (status === 'expired' || status === 'failed') {
    return { status, label: 'Invoice Kedaluwarsa', tone: 'danger' };
  }
  if (status === 'cancelled') {
    return { status, label: 'Dibatalkan', tone: 'muted' };
  }
  return { status: 'pending', label: `Menunggu Pembayaran · ${channelLabel}`, tone: 'pending' };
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
    `Halo Tim Reservasi *${booking?.propertyName || 'Grand Basko Hotel Padang'}*,`,
    `Saya ingin mengonfirmasi E-Voucher reservasi resmi:`,
    ``,
    `• *Kode Booking:* ${booking?.bookingCode || '-'}`,
    `• *Nama Tamu:* ${booking?.guestName || '-'}`,
    `• *Tipe Kamar:* ${booking?.roomName || '-'} (${booking?.ratePlanLabel || '-'})`,
    `• *Tanggal:* ${booking?.checkIn || '-'} s/d ${booking?.checkOut || '-'} (${booking?.nights || 1} malam, ${booking?.roomsCount || 1} kamar)`,
    `• *Total:* ${priceText}`,
    `• *Status Pembayaran:* ${payBadge.label}`,
    ``,
    `Terima kasih!`
  ];
  // Grand Basko Hotel Padang Official Front Office / Reservation WhatsApp
  return `https://wa.me/627514488888?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function downloadBookingCalendarIcs(booking) {
  if (!booking?.checkIn || !booking?.checkOut) return;
  const startDate = booking.checkIn.replace(/-/g, '');
  const endDate = booking.checkOut.replace(/-/g, '');
  const uid = `${booking.bookingCode || Date.now()}@baskopadang.com`;
  const location =
    booking.propertyId === 'basko-city-resort'
      ? 'Basko City Resort, Jl. By Pass KM 9, Kalumbuk, Padang, Sumatera Barat'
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
    'PRODID:-//Basko Padang//Direct Booking//ID',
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
