import React, { useEffect, useRef, useState } from 'react';
import { BedDouble, CheckCircle2, Trophy, Utensils } from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { formatDate } from '../lib/format.js';
import QrBadge from './QrBadge.jsx';

const ICONS = { hotel: BedDouble, mall: Utensils, padel: Trophy };
const angka = (n) => Number(n || 0).toLocaleString('id-ID');

export default function RewardsTab({ rewards, points, onRedeemed }) {
  const [chosen, setChosen] = useState(null);
  const [voucher, setVoucher] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef('');
  const top = useRef(null);
  useEffect(() => { if (voucher) top.current?.scrollIntoView({ block: 'start' }); }, [voucher]);

  function choose(reward) {
    requestId.current = `tukar-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    setError('');
    setChosen(reward);
  }

  async function redeem() {
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch('/api/rewards/redeem', { method: 'POST', requireAuth: true, body: { rewardId: chosen.id, requestId: requestId.current } });
      setVoucher(res.voucher);
      setChosen(null);
      onRedeemed?.(res.member);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lf-stack rw" ref={top}>
      <div className="lf-black lf-points">
        <small>Poin Anda</small>
        <div className="lf-points-top"><div><strong className="tabular">{angka(points)}</strong> poin</div></div>
      </div>

      {voucher && (
        <div className="lf-card lf-code" role="status">
          <b className="lf-gold"><CheckCircle2 size={16} aria-hidden="true" /> {voucher.title}</b>
          <QrBadge value={voucher.voucherCode} size={132} label={`Kode voucher ${voucher.voucherCode}`} />
          <strong className="tabular">{voucher.voucherCode}</strong>
          <small className="lf-muted">Berlaku sampai {formatDate(voucher.expiresAt)}. Tersimpan di Pesanan Saya.</small>
        </div>
      )}
      {error && <p className="rw-error" role="alert">{error}</p>}

      {rewards.map((r) => {
        const Icon = ICONS[r.unit];
        const short = r.points - points;
        return (
          <div key={r.id} className="lf-card rw-item">
            <div className="lf-row">
              <span className="lf-ico"><Icon size={20} aria-hidden="true" /></span>
              <span className="lf-row-text"><b>{r.title}</b><small className="rw-place">{r.place}{r.sample && <em className="lf-tag">Contoh</em>}</small></span>
              <span className="lf-side tabular">{angka(r.points)} poin</span>
            </div>
            {chosen?.id === r.id ? (
              <div className="rw-foot">
                <span>Sisa <b className="tabular">{angka(points - r.points)} poin</b></span>
                <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => setChosen(null)}>Batal</button>
                <button type="button" className="btn btn-gold btn-sm" disabled={busy} onClick={redeem}>{busy ? 'Menukar…' : `Tukar ${angka(r.points)} poin`}</button>
              </div>
            ) : short > 0 ? (
              <div className="rw-foot">
                <i className="rw-bar"><i style={{ width: `${Math.max(2, (points / r.points) * 100)}%` }} /></i>
                <span>Kurang <b className="tabular">{angka(short)}</b></span>
              </div>
            ) : (
              <div className="rw-foot"><span className="lf-gold">Poin cukup</span><button type="button" className="btn btn-gold btn-sm" onClick={() => choose(r)}>Tukar</button></div>
            )}
          </div>
        );
      })}
    </div>
  );
}
