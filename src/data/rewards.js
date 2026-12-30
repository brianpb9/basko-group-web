// Pilihan tukar poin. Semuanya CONTOH untuk demo: hadiah dan nilai poin asli ditentukan Basko.
// Situs asli tidak menampilkan daftar ini (lihat rewardsFor).
export const REWARD_VALID_DAYS = 30;

export const SAMPLE_REWARDS = [
  { id: 'makan-50', unit: 'mall', title: 'Voucher makan Rp\u00a050.000', place: 'Basko City Mall', points: 250, sample: true },
  { id: 'padel-100', unit: 'padel', title: 'Potongan padel Rp\u00a0100.000', place: 'BPC Padel', points: 500, sample: true },
  { id: 'kamar-200', unit: 'hotel', title: 'Potongan kamar Rp\u00a0200.000', place: 'Grand Basko Hotel', points: 1000, sample: true }
];

export const rewardsFor = (isDemo) => (isDemo ? SAMPLE_REWARDS : []);
