import React, { useState, useMemo } from 'react';
import { X, Receipt, Award, Clock } from 'lucide-react';
import { ensureSignedIn } from '../firebase.js';
import { pointsForAmount } from '../data/membership.js';
import { apiFetch } from '../lib/api.js';
import { formatIDR } from '../lib/format.js';
import { useDialog } from '../lib/useDialog.js';
import { wibDate } from '../lib/wib.js';
import SignInError from './SignInError.jsx';

export default function ReceiptClaimModal({
  user,
  defaultMallId = 'basko-city-mall',
  memberProfile,
  tenants,
  onOpenMembership,
  onClose
}) {
  useDialog(onClose);
  const [mallId, setMallId] = useState(defaultMallId);
  const [tenant, setTenant] = useState('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(wibDate);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [successData, setSuccessData] = useState(null);

  const mallTenants = useMemo(
    () => tenants.filter((t) => t.mallId === mallId).sort((a, b) => a.name.localeCompare(b.name)),
    [tenants, mallId]
  );

  const numericAmount = Math.max(0, Math.trunc(Number(amount) || 0));
  const estimatedPoints = numericAmount >= 50000 ? pointsForAmount(numericAmount) : 0;

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      if (!(await ensureSignedIn())) return;
      const res = await apiFetch('/api/receipts/claim', {
        method: 'POST',
        requireAuth: true,
        body: {
          mallId,
          tenant,
          receiptNumber,
          amount: numericAmount,
          purchaseDate
        }
      });
      setSuccessData(res);
    } catch (err) {
      setErrorMsg(err);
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
        aria-label="Klaim poin dari struk belanja"
        style={{ maxWidth: 560 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ background: 'var(--night)', color: '#fff' }}>
          <div>
            <span className="section-kicker" style={{ color: 'var(--gold-bright)', marginBottom: 2 }}>
              Basko Privilege
            </span>
            <h3 style={{ color: '#fff' }}>Poin dari struk belanja</h3>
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
              <div style={{ display: 'inline-flex', justifyContent: 'center', color: 'var(--brand)' }}>
                <Clock size={42} />
              </div>
              <h4 style={{ margin: 0, fontSize: 21, fontWeight: 800 }}>
                Struk diterima, menunggu pemeriksaan
              </h4>
              <p style={{ margin: 0, fontSize: 14, color: 'var(--muted)', lineHeight: 1.6 }}>
                Struk <strong>{successData.receipt.tenant}</strong> senilai <strong>{formatIDR(successData.receipt.amount)}</strong> akan diperiksa petugas.
                Bila sesuai, {successData.pointsPending} poin masuk ke kartu Anda. Simpan struk aslinya.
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
                  Kirim struk lain
                </button>
                <button type="button" className="btn btn-outline" onClick={onClose}>
                  Selesai
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 14 }}>
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--muted)', lineHeight: 1.6 }}>
                Belanja minimal <strong>Rp 50.000</strong> di tenant Basko City Mall atau Basko Grand Mall mendapat 1 poin tiap Rp 10.000. Petugas memeriksa struk sebelum poin masuk.
              </p>

              <SignInError error={errorMsg} />
              {!memberProfile?.active && (
                <div className="alert-box alert-info" style={{ marginBottom: 0 }}>
                  Klaim poin khusus anggota Basko Privilege.{' '}
                  <button type="button" className="btn btn-gold btn-sm" onClick={onOpenMembership}>Daftar gratis</button>
                </div>
              )}

              <div className="form-grid">
                <div className="form-field">
                  <label htmlFor="receipt-mall">Lokasi Mall</label>
                  <select id="receipt-mall"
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
                  <label htmlFor="receipt-tenant">Tenant</label>
                  <select id="receipt-tenant"
                    required
                    value={tenant}
                    onChange={(e) => setTenant(e.target.value)}
                  >
                    <option value="">Pilih tenant</option>
                    {mallTenants.map((t) => (
                      <option key={t.id} value={t.name}>
                        {t.name} ({t.unit || t.floor})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="receipt-number">Nomor struk</label>
                  <input id="receipt-number"
                    type="text"
                    required
                    minLength={4}
                    value={receiptNumber}
                    onChange={(e) => setReceiptNumber(e.target.value.toUpperCase())}
                    placeholder="Contoh: INV-2026-8841"
                  />
                </div>

                <div className="form-field">
                  <label htmlFor="receipt-amount">Total Belanja (Rp)</label>
                  <input id="receipt-amount"
                    type="number"
                    required
                    min={50000}
                    max={100000000}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="receipt-date">Tanggal Transaksi</label>
                <input id="receipt-date"
                  type="date"
                  max={wibDate()}
                  required
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                />
              </div>

              <div className="receipt-points-preview tabular">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Award size={18} color="var(--gold)" />
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>Perkiraan poin</div>
                    <strong style={{ fontSize: 17, color: 'var(--ink)' }}>+{estimatedPoints.toLocaleString('id-ID')} Poin Basko Privilege</strong>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                className="btn btn-gold btn-lg btn-magnetic"
                style={{ width: '100%' }}
                disabled={submitting || estimatedPoints === 0 || !memberProfile?.active}
              >
                <Receipt size={16} />
                {submitting ? 'Mengirim…' : 'Kirim struk untuk diperiksa'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
