// Contoh pesan pengingat. Hanya menyusun teks dan menghitung penerima; tidak ada pesan yang dikirim.
import { addDays, wibDate } from './wib.js';

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'Rina';
const angka = (n) => Number(n || 0).toLocaleString('id-ID');
const wibDay = (iso) => (iso ? wibDate(Date.parse(iso)) : '');

export function buildReminders({ bookings = [], mallReceipts = [], members = [] }, rewards = [], nowMs = Date.now()) {
  const today = wibDate(nowMs);
  const live = bookings.filter((b) => b.status === 'confirmed');
  const memberOf = new Map(members.map((m) => [m.uid || m.id, m]));
  const cheapest = [...rewards].sort((a, b) => a.points - b.points)[0];

  const arriving = live.filter((b) => b.checkIn === addDays(today, 1));
  const left = live.filter((b) => b.checkOut === today);
  const credited = mallReceipts.filter((r) => r.status === 'credited' && wibDay(r.reviewedAt) === today);
  const ready = cheapest ? members.filter((m) => m.active !== false && Number(m.points) >= cheapest.points) : [];

  const guest = arriving[0];
  const receipt = credited[0];
  const receiptMember = receipt && memberOf.get(receipt.ownerId);
  const rich = ready[0];

  return [
    {
      id: 'arriving', title: 'Sebelum menginap', when: 'Sehari sebelum check-in', count: arriving.length,
      text: `Halo ${firstName(guest?.guestName)}, kamar Anda di Grand Basko Hotel siap besok mulai 14.00.\n\nIsi check-in online supaya lebih cepat. Shuttle ke Basko City Mall gratis untuk tamu.`
    },
    {
      id: 'receipt', title: 'Struk disetujui', when: 'Saat petugas menyetujui', count: credited.length,
      text: `Halo ${firstName(receiptMember?.name)}, struk Anda dari ${receipt?.tenant || 'Tenant Contoh'} disetujui.\n\n+${angka(receipt?.pointsEarned ?? 25)} poin. Saldo sekarang ${angka(receiptMember?.points ?? 275)} poin.`
    },
    {
      id: 'reward', title: 'Poin bisa ditukar', when: 'Saat poin cukup', unit: 'member', count: ready.length,
      text: `Halo ${firstName(rich?.name)}, poin Anda ${angka(rich?.points ?? cheapest?.points)}.\n\nSudah cukup untuk ${cheapest?.title || 'hadiah'}. Tukar lewat kartu Basko Privilege.`
    },
    {
      id: 'left', title: 'Sesudah menginap', when: 'Hari check-out', count: left.length,
      text: `Halo ${firstName(left[0]?.guestName)}, terima kasih sudah menginap di Grand Basko Hotel.\n\nPoin menginap sudah masuk kartu Anda. Lihat jadwal padel dan event di Basko Lifestyle.`
    }
  ];
}
