// Mengisi demo online dengan data contoh lewat jalur API biasa. Semua nama karangan, data hanya di memori.
import { once } from 'node:events';
import { FREE_SHUTTLE_INFO } from '../data/shuttleSchedule.js';
import { addDays, wibDate } from '../lib/wib.js';
import { demoCookie } from './http/demoGate.js';

const day = (n) => addDays(wibDate(), n);

export async function seedDemo(app, password) {
  const inner = app.listen(0, '127.0.0.1');
  await once(inner, 'listening');
  try {
    const failed = await fill(`http://127.0.0.1:${inner.address().port}`, password);
    console.log(failed ? `Data contoh terisi, ${failed} bagian gagal.` : 'Data contoh siap.');
  } catch (err) {
    console.error('Data contoh gagal diisi:', err?.message || err);
  } finally {
    inner.closeAllConnections();
    inner.close();
  }
}

async function fill(B, password) {
  let gagal = 0;
  const c = async (p, as, body, method = 'POST') => {
    const r = await fetch(B + p, {
      method,
      headers: { 'content-type': 'application/json', cookie: demoCookie(password), authorization: 'Bearer demo:' + as },
      body: body ? JSON.stringify(body) : undefined
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      gagal += 1;
      console.log('Gagal:', p, r.status, j.error);
    }
    return j;
  };

  const names = ['Rina Contoh', 'Andi Contoh', 'Sari Contoh', 'Budi Contoh', 'Dewi Contoh', 'Fajar Contoh', 'Maya Contoh'];
  const rooms = ['gbh-superior', 'gbh-deluxe', 'gbh-junior-suite', 'gbh-superior', 'gbh-deluxe', 'gbh-vip-suite', 'gbh-superior'];
  const bk = [];
  for (let i = 0; i < 7; i++) {
    const u = 'tamu' + i;
    await c('/api/membership/register', u, { name: names[i] });
    const j = await c('/api/bookings', u, {
      roomId: rooms[i],
      ratePlan: 'breakfast',
      roomsCount: 1,
      adults: 2,
      children: 0,
      checkIn: day(1 + i),
      checkOut: day(3 + i),
      guestName: names[i],
      guestEmail: u + '@example.test',
      guestPhone: '08120000000' + i,
      paymentChannel: i % 3 === 1 ? 'qris' : 'pay_at_hotel'
    });
    bk.push(j.booking);
  }
  for (const i of [0, 2, 5]) await c(`/api/admin/bookings/${bk[i].id}/mark-paid`, 'admin');
  await c(`/api/bookings/${bk[5].id}/cancel`, 'tamu5');
  for (let i = 0; i < 3; i++)
    await c('/api/receipts/claim', 'tamu' + i, {
      mallId: 'basko-city-mall',
      tenant: 'Tenant Contoh ' + (i + 1),
      receiptNumber: 'INV-10' + i,
      amount: 250000 + i * 175000,
      purchaseDate: day(0)
    });
  for (let i = 0; i < 2; i++)
    await c('/api/padel/bookings', 'tamu' + i, {
      date: day(1),
      courtId: 'court-' + (i + 1),
      hours: [19],
      playerName: names[i],
      playerPhone: '08120000000' + i
    });

  const rt = FREE_SHUTTLE_INFO.routes[0];
  await c('/api/inquiries', 'tamu3', {
    inquiryType: 'ballroom_wedding',
    propertyName: 'Grand Basko Hotel — Grand Ballroom',
    contactName: 'Budi Contoh',
    contactEmail: 'tamu3@example.test',
    contactPhone: '081200000003',
    eventDate: day(60),
    estimatedGuests: 300,
    notes: 'Contoh permintaan resepsi untuk 300 tamu'
  });
  for (const i of [0, 1])
    await c('/api/shuttle/book', 'tamu' + i, {
      date: day(1),
      routeId: rt.id,
      departureTime: rt.departures[i],
      seats: 2,
      passengerName: ['Rina Contoh', 'Andi Contoh'][i],
      passengerPhone: '08120000000' + i
    });
  await c('/api/padel/waitlist', 'tamu4', {
    date: day(1),
    courtId: 'court-1',
    hour: 19,
    playerName: 'Dewi Contoh',
    playerPhone: '081200000004'
  });
  const o = await c('/api/admin/overview', 'admin', null, 'GET');
  await c('/api/vouchers/claim', 'tamu0', { promoId: o.mallPromos[0].id });
  await c('/api/bookings/' + o.bookings.find((b) => b.guestName === 'Sari Contoh').id + '/checkin', 'tamu2', {
    etaTime: '15:00',
    bedPreference: 'King',
    floorPreference: 'Lantai tinggi',
    airportTransfer: true
  });
  // Tamu A: sudah punya kartu, pesanan kamar, padel, shuttle, dan event. Tamu B sengaja kosong untuk dicoba.
  const A = 'tamu-a';
  await c('/api/membership/register', A, { name: 'Rina Contoh' });
  const kamar = await c('/api/bookings', A, {
    roomId: 'gbh-superior',
    ratePlan: 'member_rate',
    roomsCount: 1,
    adults: 2,
    children: 0,
    checkIn: day(3),
    checkOut: day(5),
    guestName: 'Rina Contoh',
    guestEmail: 'tamu-a@example.test',
    guestPhone: '081200000000',
    paymentChannel: 'pay_at_hotel'
  });
  await c(`/api/admin/bookings/${kamar.booking.id}/mark-paid`, 'admin', {});
  await c('/api/padel/bookings', A, {
    date: day(2),
    courtId: 'court-1',
    hours: [8],
    playerName: 'Rina Contoh',
    playerPhone: '081200000000'
  });
  await c('/api/events/contoh-event-3/register', A, { name: 'Rina Contoh', seats: 2 });
  await c('/api/shuttle/book', A, {
    date: day(1),
    routeId: rt.id,
    departureTime: rt.departures[3],
    seats: 2,
    passengerName: 'Rina Contoh',
    passengerPhone: '081200000000'
  });
  return gagal;
}
