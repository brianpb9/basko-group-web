import React from 'react';
import { BedDouble, Bus, ShoppingBag, Trophy } from 'lucide-react';
import { formatIDR } from '../lib/format.js';
import { Head, shortIDR } from './AdminParts.jsx';

const ICONS = { hotel: BedDouble, mall: ShoppingBag, padel: Trophy, shuttle: Bus };
const angka = (n) => Number(n || 0).toLocaleString('id-ID');

function Bars({ rows, max, value, note }) {
  return (
    <ul className="grp-bars">
      {rows.map((r) => {
        const Icon = ICONS[r.id];
        return (
          <li key={r.id} title={`${r.label}: ${note(r)}`}>
            <span className="adm-ico t-gold"><Icon size={20} aria-hidden="true" /></span>
            <div>
              <div className="grp-line"><b>{r.label}</b><strong className="tabular">{value(r)}</strong></div>
              <i className="grp-bar" aria-hidden="true"><i style={{ width: `${max ? (r.n / max) * 100 : 0}%` }} /></i>
              <small className="tabular">{note(r)}</small>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// Satu layar untuk pemilik. Semua angka dihitung server dari transaksi 30 hari terakhir.
export default function GroupSummary({ group, sample }) {
  if (!group) return <div className="adm-empty">Memuat ringkasan…</div>;
  const pct = group.hotelGuests ? Math.round((group.crossedGuests / group.hotelGuests) * 100) : 0;
  const units = group.units.map((u) => ({ ...u, n: u.amount }));
  const kinds = { hotel: 'pesanan aktif', mall: 'struk member', padel: 'sesi' };
  return (
    <div className="grp">
      <section className="adm-hero grp-hero" aria-label="Tamu hotel yang memakai unit lain">
        <div>
          <span>Tamu hotel ke unit lain</span>
          <strong className="tabular">{pct}%</strong>
          <span>{group.crossedGuests} dari {group.hotelGuests} tamu belanja atau main padel</span>
        </div>
        <em>{group.days} hari terakhir{sample && ' · Contoh'}</em>
      </section>

      <div className="grp-two">
        <section className="adm-row">
          <Head title="Transaksi per unit" info="Hotel dan padel adalah nilai pesanan yang aktif, termasuk yang dibayar di tempat. Yang masih menunggu bayar belum dihitung. Belanja mal adalah struk member yang disetujui; uangnya diterima tenant, bukan Basko." />
          <p className="grp-total tabular" title={formatIDR(group.total)}>{shortIDR(group.total)}</p>
          <Bars rows={units} max={Math.max(...units.map((u) => u.n))} value={(u) => shortIDR(u.amount)} note={(u) => `${angka(u.count)} ${kinds[u.id]}`} />
        </section>
        <section className="adm-row">
          <Head title="Ke mana tamu hotel" info="Satu tamu bisa dihitung di lebih dari satu baris." />
          <p className="grp-total tabular">{angka(group.hotelGuests)} <small>tamu hotel</small></p>
          <Bars rows={group.crossing.map((c) => ({ ...c, n: c.count }))} max={group.hotelGuests} value={(c) => angka(c.count)} note={(c) => `${group.hotelGuests ? Math.round((c.count / group.hotelGuests) * 100) : 0}% tamu hotel`} />
        </section>
      </div>

      <div className="grp-three">
        <div className="adm-stat"><span>Member bertransaksi</span><strong className="tabular">{angka(group.membersBuying)}</strong><small>dari {angka(group.members)} member</small></div>
        <div className="adm-stat"><span>Poin beredar</span><strong className="tabular">{angka(group.pointsHeld)}</strong><small>belum ditukar</small></div>
        <div className="adm-stat"><span>Poin ditukar</span><strong className="tabular">{angka(group.pointsSpent)}</strong><small>{group.days} hari terakhir</small></div>
      </div>
    </div>
  );
}
