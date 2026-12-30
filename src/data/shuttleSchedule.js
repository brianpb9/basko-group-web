// Free Scheduled Shuttle Service connecting Corridor 01 (Grand Basko Hotel / Basko Grand Mall) <-> Corridor 02 (Basko City Mall)

export const FREE_SHUTTLE_CAPACITY = 14;

export const FREE_SHUTTLE_INFO = {
  serviceName: 'Basko Free Shuttle',
  fareLabel: 'GRATIS · Rp 0',
  durationLabel: '±15–20 menit',
  fleetNote: 'HiAce / Minibus Executive Full AC · Kapasitas 14 Kursi',
  eligibility: 'Gratis untuk Tamu Grand Basko Hotel, Pengunjung Basko Grand Mall & Basko City Mall, Pemain BPC Padel, dan Member Basko Privilege.',
  boardingNote: 'Hadir di titik jemput 10 menit sebelum keberangkatan. Tunjukkan kunci kamar hotel, E-Voucher Booking, atau Kartu Digital Basko Privilege.',
  conciergeWa: '628117084100',
  routes: [
    {
      id: 'hotel-to-bcm',
      directionLabel: 'Grand Basko Hotel / BGM → Basko City Mall',
      shortFrom: 'Hotel & BGM (Air Tawar)',
      shortTo: 'Basko City Mall (Bypass)',
      pickupPoint: 'Lobby Utama Grand Basko Hotel & Pintu Utama Basko Grand Mall (Jl. Prof. Dr. Hamka No. 2A)',
      dropoffPoint: 'Drop-Off Lobby Utama Basko City Mall (Jl. Bypass KM 9, Kalumbuk)',
      departures: ['10:00', '11:30', '13:00', '14:30', '16:00', '17:30', '19:00', '20:30']
    },
    {
      id: 'bcm-to-hotel',
      directionLabel: 'Basko City Mall → Grand Basko Hotel / BGM',
      shortFrom: 'Basko City Mall (Bypass)',
      shortTo: 'Hotel & BGM (Air Tawar)',
      pickupPoint: 'Drop-Off Lobby Utama Basko City Mall (Jl. Bypass KM 9, Kalumbuk)',
      dropoffPoint: 'Lobby Utama Grand Basko Hotel & Basko Grand Mall (Jl. Prof. Dr. Hamka No. 2A)',
      departures: ['10:45', '12:15', '13:45', '15:15', '16:45', '18:15', '19:45', '21:30']
    }
  ]
};

/**
 * Returns the next scheduled departure in WIB (UTC+7) for a given list of "HH:MM" strings.
 */
export function getNextShuttleDeparture(departures = [], nowDate = new Date()) {
  if (!Array.isArray(departures) || departures.length === 0) {
    return { time: '10:00', isTomorrow: false };
  }
  // Convert current instant to WIB (UTC+7)
  const utcMs = nowDate.getTime() + nowDate.getTimezoneOffset() * 60000;
  const wib = new Date(utcMs + 7 * 3600 * 1000);
  const currentMins = wib.getHours() * 60 + wib.getMinutes();

  for (const t of departures) {
    const [hh, mm] = String(t).split(':').map(Number);
    if (hh * 60 + mm > currentMins) {
      return { time: t, isTomorrow: false };
    }
  }
  return { time: departures[0], isTomorrow: true };
}
