import React, { useState, useMemo } from 'react';
import { X, Receipt, Award, CheckCircle2, Sparkles, ExternalLink } from 'lucide-react';
import { SEED_TENANTS } from '../data/seedData.js';
import { signInWithGoogle, getStandaloneUrl, isEmbeddedPreview } from '../firebase.js';
import { apiFetch } from '../lib/api.js';

export default function ReceiptClaimModal({
  user,
  defaultMallId = 'basko-city-mall',
  onClaimed,
  onClose
}) {
  const [mallId, setMallId] = useState(defaultMallId);
  const [tenant, setTenant] = useState('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [amount, setAmount] = useState('250000');
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [popupFallback, setPopupFallback] = useState(false);
  const [successData, setSuccessData] = useState(null);

  const mallTenants = useMemo(
    () => SEED_TENANTS.filter((t) => t.mallId === mallId),
    [mallId]
  );

  const numericAmount = Math.max(0, Math.trunc(Number(amount) || 0));
  const estimatedPoints = numericAmount >= 50000 ? Math.max(5, Math.floor(numericAmount / 10000)) : 0;

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    setPopupFallback(false);
    setSubmitting(true);
    try {
      let activeUser = user;
      if (!activeUser) {
        activeUser = await signInWithGoogle();
      }
      if (!activeUser) {
        setSubmitting(false);
        return;
      }
      const res = await apiFetch('/api/receipts/claim', {
        method: 'POST',
        requireAuth: true,
        body: {
          mallId,
          tenant: tenant || mallTenants[0]?.name || '',
          receiptNumber,
          amount: numericAmount,
          purchaseDate
        }
      });
      setSuccessData(res);
      onClaimed?.(res.member, res.receipt);
    } catch (err) {
      const code = err?.code || '';
      if (
        isEmbeddedPreview() ||
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/unauthorized-domain'
      ) {
        setPopupFallback(true);
        setErrorMsg('Pop-up Google Sign-In diblokir browser. Buka di tab baru untuk klaim poin struk.');
      } else {
        setErrorMsg(err?.message || 'Gagal memproses klaim struk belanja.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Tukar Struk Belanja Jadi Poin Hotel"
        style={{ maxWidth: 560 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ background: 'var(--night)', color: '#fff' }}>
          <div>
            <span className="section-kicker" style={{ color: 'var(--gold-bright)', marginBottom: 2 }}>
              Sinergi Mall × Hotel · Basko Privilege
            </span>
            <h3 style={{ color: '#fff' }}>Tukar Struk Belanja Jadi Poin Hotel</h3>
          </div>
          <button
            type="button"
            className="icon-close"
            style={{ background: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.2)', color: '#fff' }}
            onClick={onClose}
            aria-label="Tutup"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {successData ? (
            <div style={{ textAlign: 'center', padding: '12px 4px', display: 'grid', gap: 14 }}>
              <div style={{ display: 'inline-flex', justifyContent: 'center', color: '#059669' }}>
                <CheckCircle2 size={46} />
              </div>
              <h4 style={{ margin: 0, fontSize: 21, fontWeight: 800 }}>
                +{successData.pointsEarned} Poin Basko Privilege Masuk!
              </h4>
              <p style={{ margin: 0, fontSize: 14, color: 'var(--muted)', lineHeight: 1.6 }}>
                Struk belanja <strong>{successData.receipt.tenant}</strong> ({successData.receipt.mallName}) senilai{' '}
                <strong>Rp {Number(successData.receipt.amount).toLocaleString('id-ID')}</strong> berhasil dikreditkan.
                Saldo poin Anda sekarang: <strong>{Number(successData.member?.points || 0).toLocaleString('id-ID')} poin</strong>.
              </p>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-gold"
                  onClick={() => {
                    setSuccessData(null);
                    setReceiptNumber('');
                  }}
                >
                  Klaim Struk Lainnya
                </button>
                <button type="button" className="btn btn-outline" onClick={onClose}>
                  Selesai
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 14 }}>
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--muted)', lineHeight: 1.6 }}>
                Setiap belanja minimal <strong>Rp 50.000</strong> di tenant resmi Basko City Mall atau Basko Grand Mall menghasilkan <strong>1 Poin / Rp 10.000</strong> untuk potongan menginap di Grand Basko Hotel &amp; Basko City Resort.
              </p>

              {errorMsg && (
                <div className="alert-box alert-error" role="alert">
                  {errorMsg}
                  {popupFallback && (
                    <div style={{ marginTop: 8 }}>
                      <a href={getStandaloneUrl()} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">
                        Buka di Tab Baru <ExternalLink size={12} />
                      </a>
                    </div>
                  )}
                </div>
              )}

              <div className="form-grid">
                <div className="form-field">
                  <label>Lokasi Mall</label>
                  <select
                    value={mallId}
                    onChange={(e) => {
                      setMallId(e.target.value);
                      setTenant('');
                    }}
                  >
                    <option value="basko-city-mall">Basko City Mall</option>
                    <option value="basko-grand-mall">Basko Grand Mall</option>
                  </select>
                </div>

                <div className="form-field">
                  <label>Tenant Tempat Belanja</label>
                  <select
                    required
                    value={tenant}
                    onChange={(e) => setTenant(e.target.value)}
                  >
                    <option value="">-- Pilih Tenant Resmi --</option>
                    {mallTenants.map((t) => (
                      <option key={t.id} value={t.name}>
                        {t.name} ({t.unit || t.floor})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label>Nomor Struk / Invoice Kasir</label>
                  <input
                    type="text"
                    required
                    minLength={4}
                    value={receiptNumber}
                    onChange={(e) => setReceiptNumber(e.target.value.toUpperCase())}
                    placeholder="Contoh: INV-2026-8841"
                  />
                </div>

                <div className="form-field">
                  <label>Total Belanja (Rp)</label>
                  <input
                    type="number"
                    required
                    min={50000}
                    max={100000000}
                    step={1000}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-field">
                <label>Tanggal Transaksi</label>
                <input
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                />
              </div>

              <div className="receipt-points-preview tabular">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Award size={18} color="var(--gold)" />
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>Estimasi Poin Didapat</div>
                    <strong style={{ fontSize: 17, color: 'var(--ink)' }}>+{estimatedPoints.toLocaleString('id-ID')} Poin Basko Privilege</strong>
                  </div>
                </div>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--brand)' }}>
                  Setara Rp {(estimatedPoints * 200).toLocaleString('id-ID')}
                </span>
              </div>

              <button
                type="submit"
                className="btn btn-gold btn-lg btn-magnetic"
                style={{ width: '100%' }}
                disabled={submitting || estimatedPoints === 0}
              >
                <Receipt size={16} />
                {submitting
                  ? 'Memverifikasi & Mengkreditkan Poin...'
                  : user
                  ? 'Klaim Poin Struk Sekarang'
                  : 'Masuk Google & Klaim Poin'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
