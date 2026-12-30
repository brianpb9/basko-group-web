import React from 'react';
import { Award, BedDouble, CalendarDays, House, Ticket } from 'lucide-react';

export default function BottomNav({ activeView, count, onView, onOrders, onMember }) {
  const items = [
    ['Beranda', House, activeView === 'group', () => onView('group')],
    ['Event', CalendarDays, activeView === 'events', () => onView('events')],
    ['Pesan', BedDouble, activeView === 'hospitality', () => onView('hospitality')],
    ['Pesanan', Ticket, false, onOrders],
    ['Member', Award, false, onMember]
  ];
  return (
    <nav className="lf-nav" aria-label="Menu bawah">
      {items.map(([label, Icon, active, go]) => (
        <button key={label} type="button" className={active ? 'on' : ''} aria-current={active ? 'page' : undefined} onClick={go}>
          <span><Icon size={21} aria-hidden="true" />{label === 'Pesanan' && count > 0 && <i className="tabular">{count}</i>}</span>
          {label}
        </button>
      ))}
    </nav>
  );
}
