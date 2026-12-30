export const SITE_ORIGIN = 'https://basko-group-816019241839.asia-southeast1.run.app';

export const PADANG_CORRIDORS = [
  {
    id: 'air-tawar',
    badge: 'KORIDOR 01 · AIR TAWAR · PADANG UTARA',
    title: 'Kawasan Jl. Prof. Dr. Hamka No. 2A',
    subtitle: '30 menit dari Bandara Internasional Minangkabau · 9 menit ke Pantai Padang',
    units: ['Grand Basko Hotel (Bintang 5)', 'Basko Grand Mall (Akses 45 m)', 'BPC Padang (2 Court Padel Indoor Full AC Lt. 4)'],
    ctaLabel: 'Lihat Hotel & Mall Air Tawar',
    targetRoute: '/grand-basko-hotel'
  },
  {
    id: 'bypass-km9',
    badge: 'KORIDOR 02 · BYPASS KM 9 · KALUMBUK',
    title: 'Kawasan Basko City · Bypass Padang',
    subtitle: 'Pusat gaya hidup modern terbesar di Sumatera Barat · 4 hektare terpadu',
    units: ['Basko City Mall (Uniqlo · Cinema XXI Premiere)', 'Basko Resort (Urban Resort Bintang 5 · Peresmian 29 Mei 2027)', 'Funworld Bowling, Hypermart, Informa & Sociolla'],
    ctaLabel: 'Jelajah Basko City Mall',
    targetRoute: '/basko-city-mall'
  }
];

export const PADANG_FAQS = [
  {
    q: 'Berapa jarak Grand Basko Hotel Padang dari Bandara Internasional Minangkabau (BIM)?',
    a: 'Grand Basko Hotel & Basko Grand Mall berada di Jl. Prof. Dr. Hamka No. 2A, sekitar 22,7 km atau ±30 menit berkendara dari Bandara Internasional Minangkabau, dan hanya 9 menit dari Pantai Padang.'
  },
  {
    q: 'Apa perbedaan Basko City Mall dan Basko Grand Mall di Kota Padang?',
    a: 'Basko City Mall (Jl. Bypass KM 9) adalah mall terbesar di Sumatera Barat dengan tenant antara lain Uniqlo, Cinema XXI The Premiere, Hypermart, Informa Electronics, dan Funworld Bowling. Basko Grand Mall (Jl. Prof. Dr. Hamka No. 2A) terhubung langsung 45 m ke Grand Basko Hotel & BPC Padel dengan tenant antara lain Matahari, Digimap, Foodmart Fresh, J.CO, dan Timezone.'
  },
  {
    q: 'Apakah BPC Padang memiliki lapangan padel indoor ber-AC di Padang?',
    a: 'Ya. BPC Padang (Basko Padel Club) di Lantai 4 Grand Basko Hotel & Mall memiliki dua lapangan padel indoor Full AC, buka setiap hari pukul 06.00–23.00 WIB dengan tarif mulai Rp 280.000 per jam.'
  },
  {
    q: 'Bagaimana cara daftar kartu member Basko Privilege dan apa manfaatnya?',
    a: 'Pendaftaran level Classic gratis langsung melalui tombol Daftar Gratis atau Masuk Member dengan akun Google. Anggota mendapat tarif kamar Grand Basko Hotel lebih hemat 5–12% sesuai level, potongan 10% lapangan BPC Padel, serta 1 poin setiap transaksi Rp 10.000.'
  },
  {
    q: 'Apakah tersedia transportasi gratis (Free Shuttle) dari Grand Basko Hotel / BGM ke Basko City Mall?',
    a: 'Ya. Basko Group menyediakan layanan Basko Free Shuttle ber-AC GRATIS (Rp 0) yang berangkat rutin setiap 90 menit: dari Lobby Grand Basko Hotel / Pintu Utama Basko Grand Mall menuju Basko City Mall (Jl. Bypass KM 9) pukul 10.00, 11.30, 13.00, 14.30, 16.00, 17.30, 19.00, dan 20.30 WIB, serta jadwal pulang dari Basko City Mall pukul 10.45 hingga 21.30 WIB (±15–20 menit). Cukup tunjukkan kunci kamar hotel, E-Voucher Booking, atau Kartu Digital Basko Privilege.'
  },
  {
    q: 'Apakah Grand Basko Hotel menyediakan panduan & concierge wisata Sumatera Barat?',
    a: 'Ya. Tamu dapat memanfaatkan Grand Basko Hotel sebagai basecamp strategis menuju Kawasan Bahari Mandeh (±1,5 jam), Istano Basa Pagaruyung (±2 jam), Lembah Harau & Bukittinggi (±2,5 jam), Pantai Padang (9 menit), hingga dermaga Mentawai Fast (15 menit).'
  }
];

export const SEO_ROUTES = {
  '/': {
    view: 'group',
    title: 'Basko Lifestyle — Ekosistem Hotel Bintang 5, Mall, Padel & Wisata Sumatera Barat',
    description:
      'Portal resmi Basko Group di Padang, Sumatera Barat. Pesan kamar Grand Basko Hotel, direktori tenant Basko City Mall & Grand Mall, BPC Padel indoor Full AC, kartu member Basko Privilege, dan panduan Pariwisata Sumbar.',
    keywords:
      'Basko Padang, Basko Group Padang, hotel bintang 5 Padang, Grand Basko Hotel, Basko City Mall, Basko Grand Mall, BPC Padel Padang, Basko Resort, wisata Sumatera Barat, Basko Privilege',
    image: '/images/hero-hotel.jpg',
    priority: '1.0',
    changefreq: 'daily'
  },
  '/hotel-padang': {
    view: 'hospitality',
    propertyId: 'all',
    title: 'Hotel Bintang 5 Padang — Pesan Kamar Grand Basko Hotel',
    description:
      'Reservasi resmi kamar Grand Basko Hotel Padang mulai Rp 540 rb dan info Basko Resort (peresmian 29 Mei 2027). Terhubung langsung ke mall & BPC Padel, 30 menit dari Bandara Minangkabau.',
    keywords:
      'hotel bintang 5 Padang, booking hotel Padang, Grand Basko Hotel Padang, Basko Resort, hotel dekat mall Padang, hotel dekat Bandara Minangkabau',
    image: '/images/hero-hotel.jpg',
    priority: '0.95',
    changefreq: 'daily'
  },
  '/grand-basko-hotel': {
    view: 'hospitality',
    propertyId: 'grand-basko-hotel',
    title: 'Grand Basko Hotel Padang — Booking Online Resmi Mulai Rp 540 rb',
    description:
      'Grand Basko Hotel Padang bintang 5 di Jl. Prof. Dr. Hamka No. 2A: kamar & suite, Bajamba Restaurant, Grand Ballroom 1.200 tamu, akses 45 m ke Basko Grand Mall & BPC Padel Lt. 4.',
    keywords:
      'Grand Basko Hotel Padang, tarif Grand Basko Hotel, booking Grand Basko, hotel Jl Prof Dr Hamka Padang, ballroom Padang',
    image: '/images/grand-basko-card.jpg',
    priority: '0.95',
    changefreq: 'daily'
  },
  '/basko-city-resort': {
    view: 'hospitality',
    propertyId: 'basko-city-resort',
    title: 'Basko Resort Padang — Peresmian 29 Mei 2027',
    description:
      'Basko Resort hadir di Lantai 3 & 4 kawasan Basko City Mall Padang (peresmian 29 Mei 2027). Pemesanan kamar belum dibuka; daftarkan minat Anda untuk dikabari.',
    keywords:
      'Basko Resort Padang, resort baru Padang, urban resort Sumatera Barat, pembukaan Basko Resort',
    image: '/images/basko-resort.jpg',
    priority: '0.9',
    changefreq: 'weekly'
  },
  '/mall-padang': {
    view: 'malls',
    mallId: 'basko-city-mall',
    title: 'Mall di Padang — Direktori Tenant Basko City Mall & Basko Grand Mall',
    description:
      'Jelajahi tenant dan promo di dua mall utama Kota Padang: Basko City Mall (Bypass KM 9) dan Basko Grand Mall (Jl. Prof. Dr. Hamka No. 2A).',
    keywords:
      'mall di Padang, mall terbesar di Padang, Basko City Mall, Basko Grand Mall, tenant mall Padang, promo mall Padang',
    image: '/images/bcm-official-v9.jpg',
    priority: '0.9',
    changefreq: 'daily'
  },
  '/basko-city-mall': {
    view: 'malls',
    mallId: 'basko-city-mall',
    title: 'Basko City Mall Padang — Direktori Tenant, Uniqlo, Cinema XXI & Promo',
    description:
      'Basko City Mall Jl. Bypass KM 9 Padang adalah pusat perbelanjaan terbesar di Sumatera Barat: tenant antara lain Uniqlo, Cinema XXI The Premiere (913 kursi), Hypermart, Informa, Adidas, Sociolla & Funworld Bowling.',
    keywords:
      'Basko City Mall Padang, tenant Basko City Mall, Uniqlo Padang, Cinema XXI Premiere Padang, Funworld Bowling Padang, Bypass KM 9 Padang',
    image: '/images/bcm-official-v9.jpg',
    priority: '0.95',
    changefreq: 'daily'
  },
  '/basko-grand-mall': {
    view: 'malls',
    mallId: 'basko-grand-mall',
    title: 'Basko Grand Mall Padang — Direktori Tenant, Matahari, Digimap & Akses Hotel',
    description:
      'Basko Grand Mall Jl. Prof. Dr. Hamka No. 2A Padang terhubung langsung 45 m ke Grand Basko Hotel & BPC Padel Lt. 4. Tenant antara lain Matahari, Digimap, Foodmart Fresh, J.CO, Miniso, Solaria & Timezone.',
    keywords:
      'Basko Grand Mall Padang, Matahari Basko Padang, Digimap Padang, tenant Basko Grand Mall, mall dekat UNP Padang',
    image: '/images/bgm-official-v10.jpg',
    priority: '0.9',
    changefreq: 'daily'
  },
  '/padel-padang': {
    view: 'padel',
    title: 'BPC Padang — Lapangan Padel Indoor Full AC di Padang',
    description:
      'Booking BPC Padang (Basko Padel Club) di Lantai 4 Grand Basko Hotel & Mall. 2 lapangan padel indoor Full AC, tarif mulai Rp 280 rb per jam.',
    keywords:
      'lapangan padel Padang, BPC Padang, Basko Padel Club, padel indoor AC Padang, sewa lapangan padel Padang, AYO BPC Padang',
    image: '/images/bpc-padel-indoor-v10.jpg',
    priority: '0.9',
    changefreq: 'daily'
  },
  '/wisata-sumatera-barat': {
    view: 'tourism',
    title: 'Pariwisata Sumatera Barat — Panduan Mandeh, Pagaruyung, Harau & Itinerary 3H2M',
    description:
      'Eksplor destinasi unggulan Ranah Minang dari Grand Basko Hotel Padang: Kawasan Bahari Mandeh, Istano Basa Pagaruyung, Lembah Harau & Bukittinggi, Pantai Padang, Air Manis & Mentawai.',
    keywords:
      'wisata Sumatera Barat, pariwisata Sumbar, itinerary Padang 3 hari 2 malam, wisata Mandeh dari Padang, Istano Pagaruyung, Lembah Harau, hotel strategis wisata Padang',
    image: '/images/sumbar-heritage.jpg',
    priority: '0.9',
    changefreq: 'weekly'
  },
  '/event-padang': {
    view: 'events',
    title: 'Kalender Event Padang — Basko City Mall, Grand Mall, Hotel & Padel',
    description:
      'Jadwal event di Basko City Mall, Basko Grand Mall, Grand Basko Hotel, dan BPC Padel Padang. Daftar event, lalu pesan kamar, padel, dan shuttle untuk tanggal yang sama.',
    keywords: 'event Padang, acara Padang, kalender event Padang, event Basko City Mall, event Basko Grand Mall, turnamen padel Padang',
    image: '/images/bcm-atrium-v9.jpg',
    priority: '0.85',
    changefreq: 'daily'
  },
  '/sinergi-basko': {
    view: 'synergy',
    title: 'Satu Kartu untuk Semua Basko — Hotel, Mal, Padel & Shuttle | Basko Privilege',
    description:
      'Satu kartu Basko Privilege untuk Grand Basko Hotel, Basko City Mall, Basko Grand Mall, BPC Padel, dan shuttle gratis. Hitung poin dan hematnya.',
    keywords: 'Basko Privilege, kartu member Basko, poin Basko, member hotel Padang, member mall Padang',
    image: '/images/hero-hotel.jpg',
    priority: '0.8',
    changefreq: 'monthly'
  },
  '/basko-privilege': {
    view: 'group',
    openMembership: true,
    title: 'Basko Privilege Padang — 1 Kartu Member Diskon Hotel, Mall, Resto & Padel',
    description:
      'Daftar gratis kartu member Basko Privilege: diskon kamar 5–12%, Bajamba 15%, Nata Spa 20%, tenant mall 15%, BPC Padel 10%, poin 2% setiap Rp 10.000, dan Undangan Pembukaan Basko Resort Mei 2027.',
    keywords:
      'Basko Privilege, kartu member Basko Padang, diskon hotel Padang, member mall Padang, promo Basko Padang',
    image: '/images/hero-hotel.jpg',
    priority: '0.85',
    changefreq: 'weekly'
  },
  '/admin': {
    view: 'admin',
    noindex: true,
    title: 'Dashboard Operasional & Reservasi — Basko Lifestyle',
    description: 'Portal internal manajemen reservasi kamar, pembayaran Xendit/Duitku, BPC Padel, member Basko Privilege, dan inquiry Basko Lifestyle.',
    keywords: 'Basko Padang Admin, Operations Dashboard',
    image: '/images/hero-hotel.jpg',
    priority: '0.1',
    changefreq: 'never'
  }
};

export function normalizePathname(pathname) {
  const clean = (pathname || '/').split('?')[0].replace(/\/+$/, '') || '/';
  return SEO_ROUTES[clean] ? clean : '/';
}

export function routeForView(view, opts = {}) {
  if (view === 'hospitality') {
    if (opts.propertyId === 'grand-basko-hotel') return '/grand-basko-hotel';
    if (opts.propertyId === 'basko-city-resort') return '/basko-city-resort';
    return '/hotel-padang';
  }
  if (view === 'malls') {
    if (opts.mallId === 'basko-grand-mall') return '/basko-grand-mall';
    return '/basko-city-mall';
  }
  if (view === 'padel') return '/padel-padang';
  if (view === 'tourism') return '/wisata-sumatera-barat';
  if (view === 'events') return '/event-padang';
  if (view === 'synergy') return '/sinergi-basko';
  if (view === 'admin') return '/admin';
  return '/';
}

export function buildJsonLd(pathname, origin = SITE_ORIGIN) {
  const route = normalizePathname(pathname);
  const meta = SEO_ROUTES[route] || SEO_ROUTES['/'];
  const fullUrl = `${origin}${route === '/' ? '' : route}`;
  const fullImage = `${origin}${meta.image}`;

  const baseOrg = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Basko Lifestyle (Basko Group Sumatera Barat)',
    alternateName: ['Basko Padang', 'Basko Group Padang', 'PT Basko Minang Plaza'],
    url: origin,
    logo: `${origin}/images/basko-logo.png`,
    telephone: '+62-751-4488888',
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Jl. Prof. Dr. Hamka No. 2A, Air Tawar',
      addressLocality: 'Padang',
      addressRegion: 'Sumatera Barat',
      postalCode: '25132',
      addressCountry: 'ID'
    },
    areaServed: {
      '@type': 'AdministrativeArea',
      name: 'Sumatera Barat, Indonesia'
    }
  };

  const graphs = [baseOrg];

  if (route === '/' || route === '/basko-privilege') {
    graphs.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: PADANG_FAQS.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.a
        }
      }))
    });
  }

  if (route === '/hotel-padang' || route === '/grand-basko-hotel' || route === '/basko-city-resort') {
    graphs.push({
      '@context': 'https://schema.org',
      '@type': 'Hotel',
      name: route === '/basko-city-resort' ? 'Basko Resort Padang' : 'Grand Basko Hotel Padang',
      description: meta.description,
      url: fullUrl,
      image: fullImage,
      telephone: '+62-751-4488888',
      ...(route === '/basko-city-resort' ? {} : { priceRange: 'Rp 540.000 - Rp 4.250.000', starRating: { '@type': 'Rating', ratingValue: '5' } }),
      address: {
        '@type': 'PostalAddress',
        streetAddress:
          route === '/basko-city-resort'
            ? 'Jl. Bypass KM 9, Kalumbuk, Kuranji'
            : 'Jl. Prof. Dr. Hamka No. 2A, Air Tawar, Padang Utara',
        addressLocality: 'Padang',
        addressRegion: 'Sumatera Barat',
        postalCode: route === '/basko-city-resort' ? '25171' : '25132',
        addressCountry: 'ID'
      },
      geo: {
        '@type': 'GeoCoordinates',
        latitude: route === '/basko-city-resort' ? -0.9242 : -0.9022,
        longitude: route === '/basko-city-resort' ? 100.3915 : 100.3508
      }
    });
  }

  if (route === '/mall-padang' || route === '/basko-city-mall' || route === '/basko-grand-mall') {
    const isGrand = route === '/basko-grand-mall';
    graphs.push({
      '@context': 'https://schema.org',
      '@type': 'ShoppingCenter',
      name: isGrand ? 'Basko Grand Mall Padang' : 'Basko City Mall Padang',
      description: meta.description,
      url: fullUrl,
      image: fullImage,
      openingHours: 'Mo-Su 10:00-22:00',
      address: {
        '@type': 'PostalAddress',
        streetAddress: isGrand ? 'Jl. Prof. Dr. Hamka No. 2A, Air Tawar Timur' : 'Jl. Bypass KM 9, Kalumbuk, Kuranji',
        addressLocality: 'Padang',
        addressRegion: 'Sumatera Barat',
        postalCode: isGrand ? '25173' : '25171',
        addressCountry: 'ID'
      }
    });
  }

  if (route === '/padel-padang') {
    graphs.push({
      '@context': 'https://schema.org',
      '@type': 'SportsActivityLocation',
      name: 'BPC Padang — Basko Padel Club',
      description: meta.description,
      url: fullUrl,
      image: fullImage,
      telephone: '+62-822-8513-4179',
      openingHours: 'Mo-Su 06:00-23:00',
      priceRange: 'Rp 280.000 - Rp 350.000',
      address: {
        '@type': 'PostalAddress',
        streetAddress: 'Lantai 4 Grand Basko Hotel & Mall, Jl. Prof. Dr. Hamka No. 2A',
        addressLocality: 'Padang',
        addressRegion: 'Sumatera Barat',
        postalCode: '25132',
        addressCountry: 'ID'
      }
    });
  }

  if (route === '/wisata-sumatera-barat') {
    graphs.push({
      '@context': 'https://schema.org',
      '@type': 'TouristDestination',
      name: 'Pariwisata Sumatera Barat dari Basko Padang',
      description: meta.description,
      url: fullUrl,
      image: fullImage,
      touristType: ['Leisure', 'Cultural Tourism', 'Marine Tourism', 'Family Holiday'],
      includesAttraction: [
        { '@type': 'TouristAttraction', name: 'Kawasan Bahari Mandeh' },
        { '@type': 'TouristAttraction', name: 'Istano Basa Pagaruyung' },
        { '@type': 'TouristAttraction', name: 'Lembah Harau & Ngarai Sianok' },
        { '@type': 'TouristAttraction', name: 'Pantai Padang & Kota Tua' },
        { '@type': 'TouristAttraction', name: 'Kepulauan Mentawai' }
      ]
    });
  }

  if (route !== '/') {
    graphs.push({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Basko Lifestyle', item: origin },
        { '@type': 'ListItem', position: 2, name: meta.title.split(' — ')[0], item: fullUrl }
      ]
    });
  }

  return graphs;
}
