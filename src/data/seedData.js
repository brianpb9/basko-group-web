import { SCRAPED_TENANTS } from './scrapedTenants.js';
import { addDays, wibDate } from '../lib/wib.js';
import { MEMBER_TIERS, PADEL_MEMBER_DISCOUNT_PCT } from './membership.js';

export const MEDIA = {
  grandBaskoHero: {
    primary: '/images/hero-hotel-1600.webp',
    srcSet: '/images/hero-hotel-1600.webp 1600w, /images/hero-hotel-2600.webp 2600w',
    fallback: '/images/hero-hotel.jpg'
  },
  grandBaskoCard: {
    primary: '/images/grand-basko-card.jpg',
    fallback: '/images/hero-hotel.jpg'
  },
  grandBaskoExterior: {
    primary: '/images/hero-hotel.jpg',
    fallback: '/images/hero-hotel.jpg'
  },
  baskoCityResort: {
    primary: '/images/basko-resort.jpg',
    fallback: '/images/basko-resort.jpg'
  },
  baskoCityMall: {
    primary: '/images/bcm-official-v9.jpg',
    fallback: '/images/bcm-atrium-v9.jpg'
  },
  baskoCityMallAlt: {
    primary: '/images/bcm-atrium-v9.jpg',
    fallback: '/images/bcm-official-v9.jpg'
  },
  baskoGrandMall: {
    primary: '/images/bgm-official-v10.jpg',
    fallback: '/images/bgm-official-v10.jpg'
  },
  superiorRoom: {
    primary: '/images/superior-room.jpg',
    fallback: '/images/superior-room.jpg'
  },
  deluxeRoom: {
    primary: '/images/deluxe-room.jpg',
    fallback: '/images/deluxe-room.jpg'
  },
  juniorSuite: {
    primary: '/images/junior-suite.jpg',
    fallback: '/images/deluxe-room.jpg'
  },
  vipSuite: {
    primary: '/images/suite-vip.jpg',
    fallback: '/images/suite-vip.jpg'
  },
  presidentialSuite: {
    primary: '/images/suite-vip.jpg',
    fallback: '/images/junior-suite.jpg'
  },
  hotelPool: {
    primary: '/images/hotel-pool.jpg',
    fallback: '/images/hero-hotel.jpg'
  },
  bajambaDining: {
    primary: '/images/bajamba-dining.jpg',
    fallback: '/images/bajamba-dining.jpg'
  },
  grandBallroom: {
    primary: '/images/grand-ballroom.jpg',
    fallback: '/images/grand-ballroom.jpg'
  },
  bpcPadel: {
    primary: '/images/bpc-padel-indoor-v10.jpg',
    fallback: '/images/bpc-padel-court-v9.jpg'
  },
  bpcPadelAlt: {
    primary: '/images/bpc-padel-court-v9.jpg',
    fallback: '/images/bpc-padel-indoor-v10.jpg'
  },
  sumbarHeritage: {
    primary: '/images/sumbar-heritage.jpg',
    fallback: '/images/sumbar-heritage.jpg'
  },
  sumbarMandeh: {
    primary: '/images/sumbar-mandeh.jpg',
    fallback: '/images/sumbar-mandeh.jpg'
  },
  sumbarPadang: {
    primary: '/images/sumbar-padang.jpg',
    fallback: '/images/sumbar-padang.jpg'
  },
  sumbarHarau: {
    primary: '/images/sumbar-harau.jpg',
    fallback: '/images/sumbar-harau.jpg'
  },
  privilegeCard: {
    primary: '/images/basko-privilege-card-v20.jpg',
    fallback: '/images/basko-privilege-card-v20.jpg'
  }
};

export const HOTEL_POLICIES = {
  checkIn: '14.00 – 23.59 WIB',
  checkOut: 'Maksimal 12.00 WIB',
  breakfastHours: '06.00 – 10.00 WIB di Bajamba Restaurant',
  childrenPolicy: 'Usia 6 tahun ke atas dihitung sebagai tamu dewasa',
  airportDistance: '22,7 km (~30 menit) ke Bandara Internasional Minangkabau',
  landmarks: [
    { name: 'Basko Grand Mall (Akses Langsung)', dist: '45 m' },
    { name: 'BPC Padang Indoor Padel (Lt. 4)', dist: 'Di Dalam Hotel' },
    { name: 'Universitas Negeri Padang (UNP)', dist: '481 m' },
    { name: 'Pantai Parkit & Pantai Padang', dist: '5 – 9 menit' },
    { name: 'Museum Adityawarman Padang', dist: '15 menit' },
    { name: 'Bandara Internasional Minangkabau', dist: '22,7 km' }
  ]
};

export const BPC_PADEL = {
  name: 'BPC Padang — Basko Padel Club',
  badge: 'Padel Indoor Full AC di Atas Hotel & Mall',
  location: 'Lantai 4 Grand Basko Hotel & Basko Grand Mall, Jl. Prof. Dr. Hamka No. 2A, Padang',
  phone: '0822-8513-4179',
  bookingUrl: 'https://ayo.co.id/v/bpc-padang',
  hours: 'Setiap hari, 06.00 – 23.00 WIB',
  image: '/images/bpc-padel-indoor-v10.jpg',
  fallbackImage: '/images/bpc-padel-court-v9.jpg',
  metrics: [
    { value: '2 Courts', label: 'BPC 1 & BPC 2 Indoor Full AC' },
    { value: 'Lt. 4', label: 'Grand Basko Hotel & Mall' },
    { value: 'Rp 280 rb', label: 'Mulai per Jam' },
    { value: '06–23', label: 'Jam Buka WIB, Setiap Hari' }
  ],
  // Sama dengan harga yang dipakai server saat booking (lihat getPadelHourPrice).
  sessions: [
    { id: 'morning', label: 'Pagi', time: '06.00 – 12.00 WIB', price: 280000, note: 'Per jam, per lapangan' },
    { id: 'midday', label: 'Siang', time: '12.00 – 16.00 WIB', price: 290000, note: 'Per jam, per lapangan' },
    { id: 'prime', label: 'Sore & Malam', time: '16.00 – 23.00 WIB', price: 350000, note: 'Per jam, per lapangan' }
  ],
  promos: [
    {
      tag: 'TARIF',
      title: 'Mulai Rp 280.000 per Jam',
      desc: 'Lapangan BPC 1 atau BPC 2, bayar di lokasi.',
      validity: 'Berlaku Setiap Hari'
    },
    {
      tag: 'KOMUNITAS',
      title: 'Turnamen & Acara Kantor',
      desc: 'Mau memakai dua lapangan sekaligus? Hubungi petugas BPC untuk jadwal dan harga.',
      validity: 'Hubungi 0822-8513-4179'
    }
  ],
  facilities: [
    '2 Lapangan Padel Panoramic (Court BPC 1 & BPC 2) rumput pro-grade',
    'Sewa raket padel & bola 50% wool langsung di counter Lantai 4',
    'Rooftop clubhouse lounge, ruang ganti, shower & parkir gratis',
    'Terhubung langsung dengan kamar Grand Basko Hotel & Basko Grand Mall'
  ]
};

export const PROPERTIES = [
  {
    id: 'grand-basko-hotel',
    type: 'hotel',
    name: 'Grand Basko Hotel Padang',
    tagline: 'Hotel Bintang 5 Ikonik Terintegrasi Basko Grand Mall & BPC Padel',
    statusBadge: 'Buka · Bisa dipesan online',
    address: 'Jl. Prof. Dr. Hamka No. 2A, Air Tawar, Padang Utara, Padang 25132',
    phone: '(0751) 448-8888',
    rating: '4.3',
    reviews: '3.545 ulasan (Traveloka & Tiket.com)',
    stats: ['Kamar & Suite', '45 m ke Basko Grand Mall', 'Ballroom 1.200 Tamu', 'Rooftop Padel Lt. 4'],
    image: MEDIA.grandBaskoHero.primary,
    fallbackImage: MEDIA.grandBaskoHero.fallback,
    highlights: [
      'Akses langsung 45 m ke Basko Grand Mall & Lantai 4 BPC Padang Padel',
      'Sarapan prasmanan 06.00–10.00 WIB di Bajamba Restaurant (Western, Chinese, Minang)',
      'Kolam Renang Indoor & Outdoor, Kolam Anak, Nata Spa & Fitness Center',
      'Parkir gratis, Wi-Fi seluruh area, & antar-jemput Bandara Minangkabau (22,7 km)'
    ]
  },
  {
    id: 'basko-city-resort',
    type: 'resort',
    name: 'Basko Resort',
    tagline: 'Resort Baru di Lantai 3 & 4 Basko City Mall',
    statusBadge: 'Segera hadir · Peresmian 29 Mei 2027',
    address: 'Jl. Bypass KM 9, Kalumbuk, Kuranji, Kota Padang 25171',
    phone: '(0751) 448-8899',
    rating: 'NEW',
    reviews: 'Flagship Resort Basko Group',
    stats: ['Rooftop Infinity Pool', 'Arsitektur Maroko-Minang', 'Direct Access Basko City Mall', 'Resort Suites & Sky Villas'],
    image: MEDIA.baskoCityResort.primary,
    fallbackImage: MEDIA.baskoCityResort.fallback,
    highlights: [
      'Berlokasi di lantai 3 & 4 kawasan Basko City Mall',
      'Kolam renang infinity & taman tropis di ketinggian kota Padang',
      'Akses VIP langsung ke Cinema XXI The Premiere, Uniqlo & tenant lain di BCM',
      'Belum menerima pemesanan. Catat minat Anda untuk dikabari saat dibuka'
    ]
  }
];

export const TENANT_LOGO_PRESETS = [
  { id: 'uniqlo', label: 'Uniqlo', mallIds: ['basko-city-mall'], logoUrl: '/images/logos/uniqlo.svg', websiteUrl: 'https://www.uniqlo.com/id/id/' },
  { id: 'cinema-xxi', label: 'Cinema XXI', mallIds: ['basko-city-mall'], logoUrl: '/images/logos/cinema-xxi.svg', websiteUrl: 'https://m.21cineplex.com/' },
  { id: 'hypermart', label: 'Hypermart', mallIds: ['basko-city-mall'], logoUrl: '/images/logos/hypermart.svg', websiteUrl: 'https://www.hypermart.co.id/' },
  { id: 'fore-coffee', label: 'Fore Coffee', mallIds: ['basko-city-mall'], logoUrl: '/images/logos/fore-coffee.svg', websiteUrl: 'https://fore.coffee/' },
  { id: 'sociolla', label: 'Sociolla', mallIds: ['basko-city-mall'], logoUrl: '/images/logos/sociolla.svg', websiteUrl: 'https://www.sociolla.com/' },
  { id: 'samsung', label: 'Samsung', mallIds: ['basko-city-mall'], logoUrl: '/images/logos/samsung.svg', websiteUrl: 'https://www.samsung.com/id/' },
  { id: 'adidas', label: 'Adidas', mallIds: ['basko-city-mall'], logoUrl: '/images/logos/adidas.svg', websiteUrl: 'https://www.adidas.co.id/' },
  { id: 'skechers', label: 'Skechers', mallIds: ['basko-city-mall'], logoUrl: '/images/logos/skechers.svg', websiteUrl: 'https://www.skechers.id/' },
  { id: 'crocs', label: 'Crocs', mallIds: ['basko-city-mall'], logoUrl: '/images/logos/crocs.svg', websiteUrl: 'https://www.crocs.co.id/' },
  { id: 'ohsome', label: 'Oh!Some', mallIds: ['basko-city-mall'], logoUrl: '/images/logos/ohsome.svg', websiteUrl: 'https://www.ohsome.com/' },
  { id: 'djournal', label: 'Djournal Coffee', mallIds: ['basko-city-mall'], logoUrl: '/images/logos/djournal.svg', websiteUrl: 'https://www.ismaya.com/eat-drink/djournal-coffee' },
  { id: 'ichiban-sushi', label: 'Ichiban Sushi', mallIds: ['basko-city-mall'], logoUrl: '/images/logos/ichiban-sushi.svg', websiteUrl: 'https://www.ichibansushi.co.id/' },
  { id: 'watsons', label: 'Watsons', mallIds: ['basko-city-mall'], logoUrl: '/images/logos/watsons.svg', websiteUrl: 'https://www.watsons.co.id/' },
  { id: 'funworld', label: 'Funworld Bowling', mallIds: ['basko-city-mall'], logoUrl: '/images/logos/funworld.svg', websiteUrl: 'https://www.funworld.co.id/' },
  { id: 'matahari', label: 'Matahari Department Store', mallIds: ['basko-grand-mall'], logoUrl: '/images/logos/matahari.svg', websiteUrl: 'https://www.matahari.com/' },
  { id: 'digimap', label: 'Digimap', mallIds: ['basko-grand-mall', 'basko-city-mall'], logoUrl: '/images/logos/digimap.svg', websiteUrl: 'https://www.digimap.co.id/' },
  { id: 'jco', label: 'JCO', mallIds: ['basko-grand-mall'], logoUrl: '/images/logos/jco.svg', websiteUrl: 'https://www.jcodonuts.com/id/' },
  { id: 'timezone', label: 'Timezone', mallIds: ['basko-grand-mall'], logoUrl: '/images/logos/timezone.svg', websiteUrl: 'https://www.timezonegames.com/en-id/' },
  { id: 'foodmart', label: 'Foodmart', mallIds: ['basko-grand-mall'], logoUrl: '/images/logos/foodmart.svg', websiteUrl: 'https://www.foodmart.co.id/' },
  { id: 'sport-station', label: 'Sport Station', mallIds: ['basko-grand-mall', 'basko-city-mall'], logoUrl: '/images/logos/sport-station.svg', websiteUrl: 'https://www.sportsstation.id/' },
  { id: 'the-body-shop', label: 'The Body Shop', mallIds: ['basko-grand-mall'], logoUrl: '/images/logos/the-body-shop.svg', websiteUrl: 'https://www.thebodyshop.co.id/' },
  { id: 'solaria', label: 'Solaria', mallIds: ['basko-grand-mall', 'basko-city-mall'], logoUrl: '/images/logos/solaria.svg', websiteUrl: 'https://www.solariaresto.co.id/' },
  { id: 'miniso', label: 'Miniso', mallIds: ['basko-grand-mall', 'basko-city-mall'], logoUrl: '/images/logos/miniso.svg', websiteUrl: 'https://www.miniso.com/' },
  { id: 'erafone', label: 'Erafone', mallIds: ['basko-grand-mall', 'basko-city-mall'], logoUrl: '/images/logos/erafone.svg', websiteUrl: 'https://www.erafone.com/' },
  { id: 'guardian', label: 'Guardian', mallIds: ['basko-grand-mall', 'basko-city-mall'], logoUrl: '/images/logos/guardian.svg', websiteUrl: 'https://guardianindonesia.co.id/' },
  { id: 'kfc', label: 'KFC', mallIds: ['basko-grand-mall'], logoUrl: '/images/logos/kfc.svg', websiteUrl: 'https://www.kfcku.com/' },
  { id: 'mcdonalds', label: 'Mc Donalds', mallIds: ['basko-grand-mall'], logoUrl: '/images/logos/mcdonalds.svg', websiteUrl: 'https://www.mcdonalds.co.id/' },
  { id: 'mr-diy', label: 'MR.DIY', mallIds: ['basko-grand-mall'], logoUrl: '/images/logos/mr-diy.svg', websiteUrl: 'https://www.mrdiy.com/id/' }
];

// Contoh isi untuk mode demo saja. Sengaja tidak memakai nama merek asli.
export const SEED_MALL_PROMOS = ['basko-city-mall', 'basko-grand-mall'].map((mallId, i) => ({
  id: `contoh-promo-${i + 1}`,
  mallId,
  tenantId: '',
  tenant: 'Tenant Contoh',
  floor: 'GF',
  unit: '',
  logoUrl: '',
  websiteUrl: '',
  tag: 'CONTOH',
  title: 'Contoh promo tenant',
  desc: 'Ini contoh tampilan. Promo asli diisi lewat dashboard admin.',
  period: 'Contoh periode',
  active: true,
  sample: true,
  sortOrder: i + 1
}));

// Promo karangan versi lama yang mungkin masih tersimpan di database. Disembunyikan dari publik.
export const LEGACY_SAMPLE_PROMO_IDS = new Set([
  'promo-bcm-uniqlo',
  'promo-bcm-cinema-xxi',
  'promo-bcm-hypermart',
  'promo-bcm-fore-coffee',
  'promo-bgm-matahari',
  'promo-bgm-digimap',
  'promo-bgm-jco',
  'promo-bgm-timezone'
]);

// Tidak ditampilkan di direktori publik.
export const INACTIVE_TENANT_IDS = new Set([
  'bgm-14',
  'bgm-15',
  'bgm-25',
  'bgm-27',
  'bgm-33',
  'bgm-37',
  'bcm-parking',
  'bcm-food-court',
  'bcm-office'
]);

export const SEED_TENANTS = SCRAPED_TENANTS.filter((t) => !INACTIVE_TENANT_IDS.has(t.id));
const tenantCount = (mallId) => String(SEED_TENANTS.filter((t) => t.mallId === mallId).length);

export const MALLS = [
  {
    id: 'basko-city-mall',
    name: 'Basko City Mall',
    badge: 'Terbesar di Sumatera Barat',
    opened: 'Dibuka 29 Mei 2025',
    address: 'Jl. Bypass KM 9, Kalumbuk, Kec. Kuranji, Kota Padang 25171',
    hours: 'Setiap hari, 10.00 – 22.00 WIB',
    email: 'info@baskocitymall.com',
    architect: 'Arete Arsitek · Arsitektur Modern-Maroko · 4 Hektare',
    image: MEDIA.baskoCityMall.primary,
    fallbackImage: MEDIA.baskoCityMall.fallback,
    metrics: [
      { value: tenantCount('basko-city-mall'), label: 'Tenant di Direktori' },
      { value: '5 Studio', label: 'Cinema XXI & The Premiere' },
      { value: '25.000 m²', label: 'Area Sewa · 3 Lantai Ritel' }
    ],
    promos: [],
    floors: [
      { code: 'GF', name: 'Lantai Dasar (GF)', desc: 'Uniqlo, Hypermart, Adidas, Skechers, Fore Coffee, Djournal Coffee, Ichiban Sushi, Crocs, Samsung, Digimap & Oh!Some.' },
      { code: '1F', name: 'Lantai 1 (1F)', desc: 'Selma, Sociolla, Watsons, Erafone, Funworld, Miniso, Cardinal, Celcius, Bakso Lapangan Tembak & Cabe Merah.' },
      { code: '2F', name: 'Lantai 2 (2F)', desc: 'Cinema XXI & The Premiere (5 studio, 913 kursi), Funworld Bowling, FuniFun!, Elzatta, Blibli & Gabino.' }
    ]
  },
  {
    id: 'basko-grand-mall',
    name: 'Basko Grand Mall',
    badge: 'Terhubung Grand Basko Hotel & BPC Padel',
    opened: 'Ikon Belanja & Keluarga Kota Padang',
    address: 'Jl. Prof. Dr. Hamka No. 2A, Air Tawar Timur, Padang Utara 25173',
    hours: 'Setiap hari, 10.00 – 22.00 WIB',
    email: 'info@baskograndmall.com',
    architect: 'Terintegrasi Grand Basko Hotel & BPC Padel Lt. 4 · 3 Lantai Ritel',
    image: MEDIA.baskoGrandMall.primary,
    fallbackImage: MEDIA.baskoGrandMall.fallback,
    metrics: [
      { value: tenantCount('basko-grand-mall'), label: 'Tenant di Direktori' },
      { value: '45 m', label: 'Akses Langsung dari Hotel' },
      { value: '3 Lantai', label: 'Area Ritel' },
      { value: 'Lt. 4', label: 'Akses BPC Padel Full AC' }
    ],
    promos: [],
    floors: [
      { code: 'GF', name: 'Lantai Dasar', desc: 'Foodmart, JCO, Mako, Miniso, Erafone, Guardian, The Body Shop, Solaria, Roti\'O & Mixue.' },
      { code: '1F', name: 'Lantai 1', desc: 'Matahari Department Store, Digimap (Apple Authorized), Sport Station, KFC, MR.DIY & Giordano.' },
      { code: '2F', name: 'Lantai 2 & Akses Lt. 4', desc: 'Timezone, Fun Station, Wacoal & akses langsung menuju BPC Padel Padang di Lantai 4.' }
    ]
  }
];

export const SEED_ROOMS = [
  {
    id: 'gbh-superior',
    propertyId: 'grand-basko-hotel',
    propertyName: 'Grand Basko Hotel Padang',
    name: 'Superior Room',
    category: 'Kamar Eksekutif',
    sizeSqm: 26,
    maxGuests: 2,
    bedType: '1 King Bed atau 2 Twin Bed',
    viewType: 'Pemandangan Kota Padang',
    basePrice: 540000,
    memberPrice: 475200,
    breakfastPrice: 675000,
    stayShopPrice: 790000,
    image: MEDIA.superiorRoom.primary,
    fallbackImage: MEDIA.superiorRoom.fallback,
    badge: 'Tarif Mulai Rp 540 rb · Favorit Bisnis',
    description: 'Kamar 26 m² berkarpet lembut dengan AC, TV LCD satelit, brankas pribadi, minibar, fasilitas pembuat kopi/teh, dan Wi-Fi gratis.',
    amenities: ['Wi-Fi Gratis', 'TV LCD Satelit', 'Kopi & Teh', 'Akses Kolam Renang', '45 m ke Basko Mall', 'Brankas Pribadi'],
    availableUnits: 14,
    sortOrder: 1
  },
  {
    id: 'gbh-deluxe',
    propertyId: 'grand-basko-hotel',
    propertyName: 'Grand Basko Hotel Padang',
    name: 'Deluxe Room',
    category: 'Kamar Signature · Dilengkapi Bathtub',
    sizeSqm: 36,
    maxGuests: 2,
    bedType: '1 King Bed atau 2 Twin Bed',
    viewType: 'Pemandangan Kota & Garis Pantai',
    basePrice: 820000,
    memberPrice: 721600,
    breakfastPrice: 965000,
    stayShopPrice: 1090000,
    image: MEDIA.deluxeRoom.primary,
    fallbackImage: MEDIA.deluxeRoom.fallback,
    badge: 'Paling Banyak Dipesan · Bathtub',
    description: 'Kamar lapang 36 m² dengan kamar mandi dilengkapi bathtub & shower, area duduk santai, minibar, serta akses mudah ke BPC Padel & mall.',
    amenities: ['Bathtub & Shower', 'Minibar', 'Area Duduk Santai', 'Wi-Fi Gratis', 'Gym & Pool', 'Bebas Asap Rokok'],
    availableUnits: 9,
    sortOrder: 2
  },
  {
    id: 'gbh-junior-suite',
    propertyId: 'grand-basko-hotel',
    propertyName: 'Grand Basko Hotel Padang',
    name: 'Junior Business Suite',
    category: 'Suite Eksekutif',
    sizeSqm: 42,
    maxGuests: 3,
    bedType: '1 King Bed',
    viewType: 'Panorama Kota Padang',
    basePrice: 1350000,
    memberPrice: 1188000,
    breakfastPrice: 1520000,
    stayShopPrice: 1650000,
    image: MEDIA.juniorSuite.primary,
    fallbackImage: MEDIA.juniorSuite.fallback,
    badge: 'Ideal Perjalanan Dinas',
    description: 'Dirancang untuk eksekutif dan keluarga kecil, menghadirkan ruang tamu semi-terpisah, meja kerja luas, serta prioritas layanan concierge.',
    amenities: ['Ruang Tamu Nyaman', 'Bathtub Marmer', 'Mesin Kopi', 'Priority Check-In', 'Welcome Fruit Basket', 'Antar-Jemput Bandara'],
    availableUnits: 5,
    sortOrder: 3
  },
  {
    id: 'gbh-vip-suite',
    propertyId: 'grand-basko-hotel',
    propertyName: 'Grand Basko Hotel Padang',
    name: 'VIP Suite',
    category: 'Suite Mewah · Bathtub & Minibar',
    sizeSqm: 48,
    maxGuests: 4,
    bedType: '1 King Bed + Sofa Lounge',
    viewType: 'Panorama Laut & Kota Senja',
    basePrice: 2150000,
    memberPrice: 1892000,
    breakfastPrice: 2350000,
    stayShopPrice: 2520000,
    image: MEDIA.vipSuite.primary,
    fallbackImage: MEDIA.vipSuite.fallback,
    badge: 'Lantai Atas · VIP Access',
    description: 'VIP Suite 48 m² sesuai standar bintang lima Grand Basko dengan jendela panorama, ruang tamu terpisah, soaking bathtub, dan minibar lengkap.',
    amenities: ['Ruang Tamu & Makan', 'Soaking Bathtub', 'Minibar Premium', 'VIP Airport Shuttle', 'Voucher Nata Spa', 'Late Check-Out 14:00'],
    availableUnits: 3,
    sortOrder: 4
  },
  {
    id: 'gbh-presidential',
    propertyId: 'grand-basko-hotel',
    propertyName: 'Grand Basko Hotel Padang',
    name: 'Presidential Suite',
    category: 'Koleksi Tertinggi',
    sizeSqm: 85,
    maxGuests: 4,
    bedType: '1 Super King Bed',
    viewType: 'Panorama 180° Kota Padang',
    basePrice: 4250000,
    memberPrice: 3740000,
    breakfastPrice: 4450000,
    stayShopPrice: 4700000,
    image: MEDIA.presidentialSuite.primary,
    fallbackImage: MEDIA.presidentialSuite.fallback,
    badge: 'Hanya 1 Suite Eksklusif',
    description: 'Suite termewah di Grand Basko Hotel dengan foyer pribadi, ruang rapat & jamuan privat, Jacuzzi, serta layanan butler pribadi 24 jam.',
    amenities: ['Private Butler 24 Jam', 'Jacuzzi & Spa Bath', 'Private Dining Area', 'VIP Bandara Sedan', 'Sarapan Privat Suite', 'Akses BPC Padel'],
    availableUnits: 1,
    sortOrder: 5
  }
];


export const BOOKING_ADDONS = [
  {
    id: 'bundle_stay_play',
    label: 'Paket Stay + BPC Padel (1 Jam Lapangan Full AC)',
    price: 220000,
    regularPrice: 280000,
    isBundle: true,
    badge: 'HEMAT RP 60 RB · STAY + PLAY'
  },
  {
    id: 'bundle_ultimate',
    label: 'Ultimate Ecosystem Bundle (Voucher Mall Rp 200 rb + 2 Tiket XXI + 1 Jam Padel)',
    price: 340000,
    regularPrice: 450000,
    isBundle: true,
    badge: 'HEMAT RP 110 RB · STAY + SHOP + PLAY'
  },
  { id: 'airport_pickup', label: 'Antar-Jemput Bandara Minangkabau (VIP Sedan)', price: 250000 },
  { id: 'nata_spa', label: 'Voucher Relaksasi Nata Spa (60 Menit)', price: 320000 },
  { id: 'extra_bed', label: 'Tambahan Extra Bed + Sarapan 1 Orang', price: 350000 },
  { id: 'mall_voucher', label: 'Voucher Belanja & Kuliner Basko Malls (Senilai Rp 250 rb)', price: 200000 }
];

// Hanya untuk mode demo; tanggalnya dihitung dari hari ini supaya kalender ada isinya.
const demoEvent = (id, mallId, title, day, from, to, location, ctaNote, sortOrder) => ({
  id: `contoh-event-${id}`,
  mallId,
  title,
  category: 'CONTOH',
  location,
  dateLabel: `${from}–${to} WIB`,
  startIso: new Date(`${addDays(wibDate(), day)}T${from}:00+07:00`).toISOString(),
  endIso: new Date(`${addDays(wibDate(), day)}T${to}:00+07:00`).toISOString(),
  desc: 'Ini contoh tampilan. Event asli diisi lewat dashboard admin.',
  ctaNote,
  quota: 0,
  active: true,
  sample: true,
  sortOrder
});

export const SEED_MALL_EVENTS = [
  demoEvent(1, 'basko-city-mall', 'Festival Kopi Minang', 5, '11:00', '21:00', 'Main Atrium Maroko · GF Basko City Mall', 'Gratis masuk', 1),
  demoEvent(2, 'bpc-padel', 'Turnamen Padel Pemula', 5, '15:00', '18:00', 'Lt. 4 Grand Basko · BPC Padel', '', 2),
  demoEvent(3, 'grand-basko-hotel', 'Pameran Pernikahan', 12, '10:00', '18:00', 'Grand Ballroom · Grand Basko Hotel', '', 3),
  demoEvent(4, 'basko-grand-mall', 'Lomba Mewarnai Anak', 19, '10:00', '13:00', 'Atrium GF · Basko Grand Mall', 'Gratis masuk', 4)
];

export const LEGACY_SAMPLE_EVENT_IDS = new Set([
  'evt-bcm-minang-fest',
  'evt-bcm-xxi-premiere',
  'evt-bgm-padel-open',
  'evt-bgm-family-carnival'
]);

const TIER_PERKS = {
  Classic: 'Kartu digital & 1 poin tiap Rp 10 rb yang dibayar',
  Silver: 'Tarif kamar member lebih hemat',
  Gold: 'Tarif kamar member lebih hemat',
  Platinum: 'Tarif kamar member paling hemat'
};

export const BASKO_PRIVILEGE = {
  // Hanya keuntungan yang benar-benar dihitung sistem. Diskon restoran, spa, dan tenant
  // ditambahkan setelah kerja samanya dikonfirmasi manajemen.
  discounts: [
    { category: 'Hotel', rate: '5–12%', tone: 'crimson', title: 'Kamar Grand Basko Hotel', detail: MEMBER_TIERS.map((t) => `${t.name} ${t.discountPct}%`).join(' · ') + ' dari tarif kamar saja' },
    { category: 'Padel', rate: `${PADEL_MEMBER_DISCOUNT_PCT}%`, tone: 'emerald', title: 'Lapangan BPC Padel', detail: 'Potongan otomatis dari tarif lapangan saat booking' }
  ],
  // Persentase dan syarat level: lihat membership.js
  tiers: MEMBER_TIERS.map((t) => ({
    name: t.name,
    requirement: t.minNights ? `${t.minNights} malam atau Rp ${(t.minSpend / 1e6).toLocaleString('id-ID')} jt` : 'Daftar gratis',
    roomDiscount: `${t.discountPct}%`,
    perk: TIER_PERKS[t.name],
    highlight: t.name === 'Gold'
  }))
};

export const SUMBAR_TOURISM = {
  eyebrow: 'Pariwisata Sumatera Barat',
  headline: 'Gerbang Wisata Ranah Minang dari Basko Group',
  desc: 'Hanya 30 menit dari Bandara Internasional Minangkabau — satu titik awal menuju Mandeh, Istano Pagaruyung, Ngarai Sianok, Pantai Padang & Mentawai.',
  metrics: [
    { value: '30 Mnt', label: 'Dari Bandara Minangkabau' },
    { value: '6 Ikon', label: 'Destinasi Unggulan Sumbar' },
    { value: '1 Pintu', label: 'Concierge Hotel & Transport' },
    { value: '3H2M', label: 'Paket Stay & Explore' }
  ],
  destinations: [
    {
      id: 'mandeh',
      name: 'Kawasan Bahari Mandeh',
      region: 'Pesisir Selatan',
      category: 'Bahari & Pulau',
      distance: '~1,5 Jam dari Hotel',
      badge: 'Raja Ampat Sumbar',
      image: '/images/sumbar-mandeh.jpg',
      desc: 'Gugusan pulau tropis berair toska (Pulau Cubadak, Sironjong & Teluk Mandeh) untuk island hopping dan snorkeling.',
      baskoTip: 'Berangkat pagi usai sarapan Bajamba dengan mobil concierge hotel.'
    },
    {
      id: 'pagaruyung',
      name: 'Istano Basa Pagaruyung',
      region: 'Tanah Datar',
      category: 'Budaya & Sejarah',
      distance: '~2 Jam dari Padang',
      badge: 'Warisan Minangkabau',
      image: '/images/sumbar-heritage.jpg',
      desc: 'Istana megah Rumah Gadang bertingkat tiga berpadu panorama Danau Singkarak & kuliner ikan bilih.',
      baskoTip: 'Favorit wisata budaya keluarga & rombongan MICE Grand Basko.'
    },
    {
      id: 'bukittinggi',
      name: 'Lembah Harau & Ngarai Sianok',
      region: 'Bukittinggi · 50 Kota',
      category: 'Dataran Tinggi',
      distance: '~2,5 Jam via Lembah Anai',
      badge: 'Tebing & Air Terjun',
      image: '/images/sumbar-harau.jpg',
      desc: 'Udara sejuk dataran tinggi, Jam Gadang, tebing Ngarai Sianok, hingga air terjun granit Lembah Harau.',
      baskoTip: 'Kembali sore ke hotel untuk relaksasi di Nata Spa & Bajamba.'
    },
    {
      id: 'pantai-padang',
      name: 'Pantai Padang & Kota Tua',
      region: 'Kota Padang',
      category: 'Kota & Sunset',
      distance: '9 Menit dari Hotel',
      badge: 'Sunset Samudra Hindia',
      image: '/images/sumbar-padang.jpg',
      desc: 'Jembatan Siti Nurbaya, Kota Tua Padang, Masjid Raya Sumbar & panorama sunset berlatar Gunung Padang.',
      baskoTip: 'Dekat hotel — mudah digabung dengan BPC Padel & Basko Grand Mall.'
    },
    {
      id: 'air-manis',
      name: 'Pantai Air Manis',
      region: 'Padang Selatan',
      category: 'Bahari & Legenda',
      distance: '~25 Menit dari Hotel',
      badge: 'Batu Malin Kundang',
      image: '/images/sumbar-airmanis-v12.jpg',
      desc: 'Pantai landai berombak tenang dengan situs legenda Batu Malin Kundang dan panorama Pulau Pisang.',
      baskoTip: 'Cocok wisata setengah hari sebelum Cinema XXI di Basko City Mall.'
    },
    {
      id: 'mentawai',
      name: 'Kepulauan Mentawai',
      region: 'Via Pelabuhan Muaro',
      category: 'Surfing Dunia',
      distance: '15 Menit ke Dermaga',
      badge: 'Akses Kapal Cepat',
      image: '/images/sumbar-mentawai-v12.jpg',
      desc: 'Gerbang ombak kelas dunia & ekowisata Mentawai melalui Mentawai Fast dari Pelabuhan Muaro Padang.',
      baskoTip: 'Transit bintang 5 ternyaman sebelum & sesudah pelayaran.'
    }
  ],
  itinerary: [
    {
      day: 'HARI 01',
      title: 'Check-in · Sunset & Padel',
      desc: 'Bandara Minangkabau → Grand Basko Hotel → BPC Padel Lt. 4 atau sunset Pantai Padang → Basko Grand Mall.'
    },
    {
      day: 'HARI 02',
      title: 'Day-Trip Mandeh / Pagaruyung',
      desc: 'Sarapan Bajamba → Eksplor Bahari Mandeh atau Istano Pagaruyung & Harau → Relaksasi Nata Spa.'
    },
    {
      day: 'HARI 03',
      title: 'Basko City Mall & Oleh-Oleh',
      desc: 'Uniqlo, Cinema XXI The Premiere & oleh-oleh khas Minang di Basko City Mall → Transfer Bandara.'
    }
  ]
};


