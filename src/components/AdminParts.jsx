import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Info } from 'lucide-react';

// Satu baris daftar: judul, satu keterangan, status, nominal, tombol. Sisanya terbuka saat ditekan.
export function Row({ icon: Icon, media, tone = 'gold', title, sub, state, amount, actions, children }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="adm-row">
      <div className="adm-row-main">
        {media || <span className={`adm-ico t-${tone}`}><Icon size={20} aria-hidden="true" /></span>}
        <div className="adm-row-text">
          <strong>{title}</strong>
          <span>{sub}{sub && state ? ' · ' : ''}{state && <b className={`c-${tone}`}>{state}</b>}</span>
        </div>
        {amount && <strong className="adm-amount tabular">{amount}</strong>}
        {actions && <div className="adm-actions">{actions}</div>}
        {children && (
          <button type="button" className="adm-round" aria-expanded={open} aria-label={`${open ? 'Tutup' : 'Buka'} rincian ${title}`} onClick={() => setOpen((v) => !v)}>
            {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>
        )}
      </div>
      {children && <div className={`adm-detail ${open ? '' : 'closed'}`}>{children}</div>}
    </article>
  );
}

export function Fact({ label, children }) {
  return <div className="adm-fact"><small>{label}</small><span>{children || '-'}</span></div>;
}

export function Head({ title, count, info, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="adm-head">
      <div className="adm-head-line">
        <h2>{title}{count !== undefined && <em>{count}</em>}</h2>
        {info && (
          <button type="button" className="adm-round ghost" aria-expanded={open} aria-label={`Keterangan ${title}`} onClick={() => setOpen((v) => !v)}>
            <Info size={17} />
          </button>
        )}
        <div className="adm-head-actions">{children}</div>
      </div>
      {info && open && <p>{info}</p>}
    </div>
  );
}

// "Rp 12,2 jt" untuk kartu angka; nominal penuh ada di rinciannya.
export function shortIDR(value) {
  const n = Number(value) || 0;
  const f = (x) => x.toLocaleString('id-ID', { maximumFractionDigits: 1 });
  if (n >= 1e9) return `Rp ${f(n / 1e9)} M`;
  if (n >= 1e6) return `Rp ${f(n / 1e6)} jt`;
  return `Rp ${n.toLocaleString('id-ID')}`;
}

// "6–8 Jan" atau "31 Des–2 Jan"
export function shortStay(from, to) {
  const d = (iso, opt) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('id-ID', { timeZone: 'UTC', ...opt });
  if (!from || !to) return '-';
  const end = d(to, { day: 'numeric', month: 'short' });
  return from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))}–${end}` : `${d(from, { day: 'numeric', month: 'short' })}–${end}`;
}

// "31 Des"
export function shortDay(iso) {
  return iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('id-ID', { timeZone: 'UTC', day: 'numeric', month: 'short' }) : '-';
}
