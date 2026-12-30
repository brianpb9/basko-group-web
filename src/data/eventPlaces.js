// Tempat acara yang boleh dipakai kalender event. Dipakai server, dashboard admin, dan halaman event.
export const EVENT_PLACES = [
  { id: 'basko-city-mall', name: 'Basko City Mall', group: 'mal', area: 'Main Atrium Maroko · GF Basko City Mall', image: '/images/bcm-atrium-v9.jpg' },
  { id: 'basko-grand-mall', name: 'Basko Grand Mall', group: 'mal', area: 'Atrium GF · Basko Grand Mall', image: '/images/bgm-official-v10.jpg' },
  { id: 'grand-basko-hotel', name: 'Grand Basko Hotel', group: 'hotel', area: 'Grand Ballroom · Grand Basko Hotel', image: '/images/grand-ballroom.jpg' },
  { id: 'bpc-padel', name: 'BPC Padel', group: 'padel', area: 'Lt. 4 Grand Basko · BPC Padel', image: '/images/bpc-padel-court-v9.jpg' },
  { id: 'basko-city-resort', name: 'Basko Resort', group: 'resort', area: 'Lt. 3 & 4 Basko City Mall · Basko Resort', image: '/images/basko-resort.jpg' }
];

export const EVENT_GROUPS = [
  { id: 'all', label: 'Semua' },
  { id: 'mal', label: 'Mal' },
  { id: 'hotel', label: 'Hotel' },
  { id: 'padel', label: 'Padel' },
  { id: 'resort', label: 'Resort' }
];

export const eventPlace = (id) => EVENT_PLACES.find((p) => p.id === id) || EVENT_PLACES[0];
