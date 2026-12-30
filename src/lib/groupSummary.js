// Angka Ringkasan Grup: dihitung dari transaksi yang tercatat, bukan angka tempelan.
export const SUMMARY_DAYS = 30;

const sum = (list, field) => list.reduce((total, x) => total + (Number(x[field]) || 0), 0);
const owners = (list) => new Set(list.map((x) => x.ownerId).filter(Boolean));
const both = (a, b) => [...a].filter((id) => b.has(id)).length;

export function groupSummary({ bookings = [], padelBookings = [], mallReceipts = [], shuttleReservations = [], members = [], vouchers = [] }, nowMs = Date.now()) {
  const since = new Date(nowMs - SUMMARY_DAYS * 864e5).toISOString();
  const recent = (list, field = 'createdAt') => list.filter((x) => String(x[field] || '') >= since);

  const hotel = recent(bookings).filter((b) => b.status === 'confirmed');
  const padel = recent(padelBookings).filter((p) => p.status === 'confirmed');
  const mall = recent(mallReceipts).filter((r) => r.status === 'credited');
  const shuttle = recent(shuttleReservations).filter((s) => s.status !== 'cancelled');

  const units = [
    { id: 'hotel', label: 'Hotel', amount: sum(hotel, 'totalPrice'), count: hotel.length },
    { id: 'mall', label: 'Belanja mal', amount: sum(mall, 'amount'), count: mall.length },
    { id: 'padel', label: 'Padel', amount: sum(padel, 'totalPrice'), count: padel.length }
  ];

  const guests = owners(hotel);
  const inMall = owners(mall);
  const inPadel = owners(padel);
  const inShuttle = owners(shuttle);
  const crossed = [...guests].filter((id) => inMall.has(id) || inPadel.has(id)).length;

  const activeMembers = members.filter((m) => m.active !== false);
  const buyers = new Set([...guests, ...inMall, ...inPadel]);

  return {
    days: SUMMARY_DAYS,
    total: units.reduce((t, u) => t + u.amount, 0),
    units,
    hotelGuests: guests.size,
    crossedGuests: crossed,
    crossing: [
      { id: 'mall', label: 'Belanja di mal', count: both(guests, inMall) },
      { id: 'padel', label: 'Main padel', count: both(guests, inPadel) },
      { id: 'shuttle', label: 'Naik shuttle', count: both(guests, inShuttle) }
    ],
    members: activeMembers.length,
    membersBuying: activeMembers.filter((m) => buyers.has(m.uid || m.id)).length,
    pointsHeld: sum(activeMembers, 'points'),
    pointsSpent: sum(recent(vouchers, 'claimedAt').filter((v) => v.kind === 'reward'), 'pointsSpent')
  };
}
