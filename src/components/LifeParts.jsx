import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { eventPlace } from '../data/eventPlaces.js';
import { eventWhen } from '../lib/events.js';
import { formatIDR } from '../lib/format.js';

export function useWide(query = '(min-width: 961px)') {
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setWide(mq.matches);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return wide;
}

// Satu baris: ikon, judul, satu keterangan, nominal. Bisa ditekan bila ada onClick atau href.
export function LifeRow({ icon: Icon, title, sub, side, onClick, disabled, ...rest }) {
  const body = (
    <>
      <span className="lf-ico"><Icon size={20} aria-hidden="true" /></span>
      <span className="lf-row-text"><b>{title}</b>{sub && <small>{sub}</small>}</span>
      {side && <span className="lf-side tabular">{side}</span>}
      {onClick && !disabled && <ChevronRight size={18} className="lf-chev" aria-hidden="true" />}
    </>
  );
  return onClick ? <button type="button" className="lf-row" onClick={onClick} disabled={disabled} {...rest}>{body}</button> : <div className="lf-row">{body}</div>;
}

export function EventRow({ event, onOpen, selected }) {
  const place = eventPlace(event.mallId);
  return (
    <button type="button" className={`lf-event ${selected ? 'on' : ''}`} onClick={() => onOpen(event)}>
      <img src={place.image} alt="" loading="lazy" />
      <span className="lf-row-text">
        <b>{event.title}</b>
        <small>{eventWhen(event)} · {place.name}</small>
        <span className="lf-event-foot">
          {event.sample && <em className="lf-tag">Contoh</em>}
          {event.ctaNote && <strong>{event.ctaNote}</strong>}
        </span>
      </span>
      <ChevronRight size={18} className="lf-chev" aria-hidden="true" />
    </button>
  );
}

export function RoomRow({ room, onOpen }) {
  return (
    <button type="button" className="lf-event" onClick={() => onOpen(room)}>
      <img src={room.image} alt="" loading="lazy" />
      <span className="lf-row-text">
        <b>{room.name}</b>
        <small>{room.propertyName}</small>
        <span className="lf-event-foot"><strong>{formatIDR(room.basePrice)} / malam</strong></span>
      </span>
      <ChevronRight size={18} className="lf-chev" aria-hidden="true" />
    </button>
  );
}

// Di HP isinya terlipat dan terbuka saat ditekan; di laptop langsung tampil.
export function Fold({ icon: Icon, title, sub, id, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`fold ${open ? 'open' : ''}`} id={id}>
      <button type="button" className="fold-head" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="lf-ico"><Icon size={20} aria-hidden="true" /></span>
        <span className="lf-row-text"><b>{title}</b>{sub && <small>{sub}</small>}</span>
        <ChevronDown size={18} className="lf-chev" aria-hidden="true" />
      </button>
      <div className="fold-body">{children}</div>
    </div>
  );
}
