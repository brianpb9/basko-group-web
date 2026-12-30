import { SEED_ROOMS, SEED_MALL_PROMOS, SEED_MALL_EVENTS, TENANT_LOGO_PRESETS } from './seedData.js';

export const ADMIN_OPERATIONAL_FLOW = [
  {
    step: '01',
    title: 'Tamu Booking / Belanja',
    desc: 'Hotel, BPC Padel, Mall & Free Shuttle'
  },
  {
    step: '02',
    title: 'Bayar & Poin Otomatis',
    desc: 'QRIS / VA Xendit–Duitku & Poin Privilege'
  },
  {
    step: '03',
    title: 'Sinkron Firestore Live',
    desc: 'Kuota kamar, slot court & kursi shuttle'
  },
  {
    step: '04',
    title: 'Aksi 1-Klik Staf & PMS',
    desc: 'Lunas, Boarding, Kartu VIP & Export CSV'
  }
];

export function buildAdminPreviewOverview() {
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const in3Days = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

  return {
    adminEmail: 'preview@baskopadang.id (Mode Simulasi UI)',
    gateway: {
      activeProvider: 'sandbox',
      xenditConfigured: false,
      duitkuConfigured: false,
      duitkuEnv: 'sandbox',
      pmsWebhookConfigured: false
    },
    stats: {
      grossHotelVolume: 6780000,
      paidRevenue: 4820000,
      pendingRevenue: 1960000,
      confirmedBookings: 3,
      totalBookings: 4,
      cancelledBookings: 1,
      preCheckInsCount: 2,
      padelBookingsCount: 2,
      padelRevenue: 1330000,
      membersCount: 3,
      totalPointsIssued: 4650,
      mallReceiptsCount: 2,
      mallReceiptsVolume: 2450000,
      vouchersClaimedCount: 2
    },
    rooms: SEED_ROOMS.map((r) => ({ ...r })),
    bookings: [
      {
        id: 'preview-bk-1',
        bookingCode: 'BSK-2612-8801',
        guestName: 'dr. Hendra Wijaya',
        guestEmail: 'hendra.wijaya@example.com',
        guestPhone: '0812-6611-8801',
        propertyName: 'Grand Basko Hotel Padang',
        roomName: 'Executive Suite',
        ratePlanLabel: 'Member Rate + Sarapan (-12%)',
        checkIn: today,
        checkOut: in3Days,
        nights: 3,
        roomsCount: 1,
        totalPrice: 3120000,
        status: 'confirmed',
        paymentMethod: 'qris',
        payment: { status: 'paid', channelLabel: 'QRIS Instan (Xendit/Duitku)' },
        pmsSync: { status: 'queued_outbox' },
        preCheckIn: {
          etaTime: '14:30 WIB',
          bedPreference: 'King Bed',
          floorPreference: 'Lantai Tinggi',
          airportTransfer: true
        }
      },
      {
        id: 'preview-bk-2',
        bookingCode: 'BSK-2612-8804',
        guestName: 'Nadia Putri Rahma',
        guestEmail: 'nadia.rahma@example.com',
        guestPhone: '0813-7722-4410',
        propertyName: 'Grand Basko Hotel Padang',
        roomName: 'Deluxe Room',
        ratePlanLabel: 'Stay + Play Padel Bundle',
        checkIn: tomorrow,
        checkOut: in3Days,
        nights: 2,
        roomsCount: 1,
        totalPrice: 1960000,
        status: 'confirmed',
        paymentMethod: 'virtual_account',
        payment: { status: 'pending', channelLabel: 'BCA Virtual Account' },
        pmsSync: { status: 'queued_outbox' }
      },
      {
        id: 'preview-bk-3',
        bookingCode: 'BSK-2612-8792',
        guestName: 'PT Semen Padang (Rombongan MICE)',
        guestEmail: 'corporate@example.com',
        guestPhone: '0811-6600-991',
        propertyName: 'Grand Basko Hotel Padang',
        roomName: 'Superior Twin',
        ratePlanLabel: 'Corporate CORPSUMBAR (-15%)',
        checkIn: today,
        checkOut: tomorrow,
        nights: 1,
        roomsCount: 2,
        totalPrice: 1700000,
        status: 'confirmed',
        paymentMethod: 'pay_at_hotel',
        payment: { status: 'paid', channelLabel: 'Bayar di Hotel (Lunas)' },
        pmsSync: { status: 'queued_outbox' },
        preCheckIn: {
          etaTime: '13:00 WIB',
          bedPreference: 'Twin Bed',
          floorPreference: 'Dekat Lift',
          airportTransfer: false
        }
      }
    ],
    padelBookings: [
      {
        id: 'preview-pdl-1',
        bookingCode: 'PDL-2612-401',
        playerName: 'Rafi & Komunitas Padel Padang',
        playerPhone: '0822-8513-0011',
        courtName: 'Court 1 · Panoramic Indoor Full AC',
        date: today,
        timeLabel: '19:00–21:00',
        durationHours: 2,
        totalPrice: 775000,
        paymentChannelLabel: 'QRIS Instan',
        status: 'confirmed'
      },
      {
        id: 'preview-pdl-2',
        bookingCode: 'PDL-2612-402',
        playerName: 'dr. Hendra Wijaya',
        playerPhone: '0812-6611-8801',
        courtName: 'Court 2 · Pro Cushion Full AC',
        date: tomorrow,
        timeLabel: '08:00–10:00',
        durationHours: 2,
        totalPrice: 555000,
        paymentChannelLabel: 'BCA Virtual Account',
        status: 'confirmed'
      }
    ],
    padelWaitlist: [
      {
        id: 'preview-wl-1',
        playerName: 'Aldi Pratama',
        playerPhone: '0812-7700-3344',
        courtName: 'Court 1 · Panoramic Indoor Full AC',
        date: today,
        timeLabel: '19:00–20:00'
      }
    ],
    members: [
      {
        uid: 'preview-mem-1',
        code: 'BSK-9012-7788',
        name: 'dr. Hendra Wijaya',
        email: 'hendra.wijaya@example.com',
        whatsapp: '0812-6611-8801',
        tier: 'Platinum',
        points: 2850,
        totalNights: 22,
        rsvpResort: true
      },
      {
        uid: 'preview-mem-2',
        code: 'BSK-4421-3310',
        name: 'Nadia Putri Rahma',
        email: 'nadia.rahma@example.com',
        whatsapp: '0813-7722-4410',
        tier: 'Gold',
        points: 1250,
        totalNights: 11,
        rsvpResort: true
      },
      {
        uid: 'preview-mem-3',
        code: 'BSK-1180-9021',
        name: 'Rafi Kurniawan',
        email: 'rafi.padel@example.com',
        whatsapp: '0822-8513-0011',
        tier: 'Silver',
        points: 550,
        totalNights: 5,
        rsvpResort: false
      }
    ],
    mallReceipts: [
      {
        id: 'preview-rcpt-1',
        receiptNumber: 'UNQ-BCM-99214',
        tenant: 'UNIQLO',
        mallId: 'basko-city-mall',
        mallName: 'Basko City Mall',
        ownerEmail: 'hendra.wijaya@example.com',
        purchaseDate: today,
        amount: 1850000,
        pointsEarned: 185,
        status: 'credited'
      },
      {
        id: 'preview-rcpt-2',
        receiptNumber: 'XXI-BCM-44021',
        tenant: 'Cinema XXI The Premiere',
        mallId: 'basko-city-mall',
        mallName: 'Basko City Mall',
        ownerEmail: 'nadia.rahma@example.com',
        purchaseDate: today,
        amount: 600000,
        pointsEarned: 60,
        status: 'credited'
      }
    ],
    vouchers: [
      {
        id: 'preview-vch-1',
        voucherCode: 'VCH-UNQ-8821',
        tenant: 'UNIQLO',
        mallName: 'Basko City Mall',
        title: 'LifeWear Season Sale & Extra Member Privilege',
        ownerEmail: 'hendra.wijaya@example.com',
        period: 'Berlaku Bulan Ini'
      }
    ],
    shuttleReservations: [
      {
        id: 'preview-shl-1',
        passCode: 'SHL-2612-0914',
        passengerName: 'dr. Hendra Wijaya',
        passengerPhone: '0812-6611-8801',
        seats: 2,
        routeLabel: 'Grand Basko Hotel / BGM → Basko City Mall',
        date: today,
        departureTime: '14:30',
        status: 'boarded'
      },
      {
        id: 'preview-shl-2',
        passCode: 'SHL-2612-0928',
        passengerName: 'Nadia Putri Rahma',
        passengerPhone: '0813-7722-4410',
        seats: 3,
        routeLabel: 'Basko City Mall → Grand Basko Hotel / BGM',
        date: today,
        departureTime: '17:00',
        status: 'confirmed'
      }
    ],
    mallPromos: SEED_MALL_PROMOS.slice(0, 6),
    mallEvents: SEED_MALL_EVENTS.slice(0, 4),
    logoPresets: TENANT_LOGO_PRESETS,
    inquiries: [
      {
        id: 'preview-inq-1',
        propertyName: 'Grand Basko Hotel — Grand Ballroom (1.200 Tamu)',
        notes: 'Rencana Rakernas BUMN Regional Sumatera Barat, 450 peserta + gala dinner Bajamba.',
        contactName: 'Ibu Rina Kusuma',
        contactPhone: '0811-6677-8899',
        contactEmail: 'rina.events@example.com',
        eventDate: in3Days,
        status: 'proposal_sent'
      }
    ]
  };
}
