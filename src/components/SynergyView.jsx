import React, { useState } from 'react';
import { ArrowRight, BedDouble, Bus, Check, Plus, ShoppingBag, Trophy } from 'lucide-react';
import { MEDIA } from '../data/seedData.js';
import { MEMBER_TIERS } from '../data/membership.js';
import { formatIDR } from '../lib/format.js';
import { synergyDay } from '../lib/synergy.js';
import SmartImage from './SmartImage.jsx';

const discounts = MEMBER_TIERS.map((t) => t.discountPct);
const UNITS = [
  ['hotel', 'Grand Basko Hotel', `Kamar hemat ${Math.min(...discounts)}–${Math.max(...discounts)}%`, MEDIA.grandBaskoCard.primary],
  ['cityMall', 'Basko City Mall', 'Struk jadi poin', MEDIA.baskoCityMall.primary],
  ['grandMall', 'Basko Grand Mall', 'Struk jadi poin', MEDIA.baskoGrandMall.primary],
  ['padel', 'BPC Padel', 'Lapangan hemat 10%', MEDIA.bpcPadel.primary],
  ['shuttle', 'Shuttle', 'Hotel ke mal, gratis', '/images/basko-free-shuttle.jpg'],
  ['resort', 'Basko Resort', 'Peresmian 29 Mei 2027', MEDIA.baskoCityResort.primary]
];
const ACTIVITY = {
  hotel: [BedDouble, 'Menginap 1 malam'],
  mall: [ShoppingBag, 'Belanja di mal'],
  padel: [Trophy, 'Padel 1 jam pagi'],
  shuttle: [Bus, 'Naik shuttle']
};
const number = (n) => n.toLocaleString('id-ID');

export default function SynergyView({ rooms, memberProfile, onCard, onOpen }) {
  const [chosen, setChosen] = useState({ hotel: true, mall: true, padel: true, shuttle: true });
  const rates = rooms.map((r) => Number(r.basePrice)).filter((n) => n > 0);
  const day = synergyDay(rates.length ? Math.min(...rates) : 0);
  const picked = day.filter((d) => chosen[d.id]);
  const sum = (key) => picked.reduce((total, d) => total + d[key], 0);

  return (
    <main id="top" className="lf-page syn-page">
      <section className="lf-black syn-hero">
        <div>
          <h1>Satu kartu, <span>semua Basko</span></h1>
          <p>Poin dari hotel, mal, dan padel terkumpul di satu tempat.</p>
          <button type="button" className="btn btn-gold" onClick={onCard}>{memberProfile?.active ? 'Lihat kartu saya' : 'Ambil kartu gratis'} <ArrowRight size={15} aria-hidden="true" /></button>
        </div>
        <img src={MEDIA.privilegeCard.primary} alt="Kartu Basko Privilege" />
      </section>

      <div className="syn-units">
        {UNITS.map(([id, name, benefit, image]) => (
          <button key={id} type="button" className="syn-unit" onClick={onOpen[id]}>
            <SmartImage src={image} alt="" />
            <span><b>{name}</b><small>{benefit}</small></span>
          </button>
        ))}
      </div>

      <section className="syn-day">
        <div>
          <div className="lf-title"><h2>Coba satu hari di Basko</h2><em className="lf-tag">Contoh</em></div>
          <div className="lf-card">
            {day.map((d) => {
              const [Icon, title] = ACTIVITY[d.id];
              const on = chosen[d.id];
              return (
                <button key={d.id} type="button" className="lf-row syn-pick" aria-pressed={on} onClick={() => setChosen((c) => ({ ...c, [d.id]: !c[d.id] }))}>
                  <span className="lf-ico"><Icon size={20} aria-hidden="true" /></span>
                  <span className="lf-row-text"><b>{title}</b><small>{d.amount ? formatIDR(d.amount) : 'Rp 0'}</small></span>
                  <span className="lf-side tabular">{d.points ? `+${number(d.points)} poin` : 'Gratis'}</span>
                  <span className="syn-check">{on ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="lf-black syn-total" aria-live="polite">
          <small>Poin terkumpul</small>
          <strong className="tabular">+{number(sum('points'))}</strong>
          <div><small>Hemat harga member</small><b className="tabular">{formatIDR(sum('saved'))}</b></div>
          <div><small>Total belanja</small><b className="tabular">{formatIDR(sum('amount'))}</b></div>
          <small>Level Classic. Poin masuk setelah lunas atau struk disetujui.</small>
        </div>
      </section>
    </main>
  );
}
