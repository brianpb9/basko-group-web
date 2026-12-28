import React, { useState } from 'react';
import { X, Calendar, Building2, CheckCircle2, Ban, ExternalLink, Search, Trash2 } from 'lucide-react';
import {
  signInWithGoogle,
  getStandaloneUrl,
  isEmbeddedPreview
} from '../firebase.js';
import { apiFetch } from '../lib/api.js';

function formatIDR(num) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(num || 0);
}

export default function MyBookingsModal({ user, bookings, inquiries, onBookingCancelled, onClose }) {
  const [busyId, setBusyId] = useState(null);
  const [activeTab, setActiveTab] = useState(user ? 'bookings' : 'verify');
  const [authError, setAuthError] = useState('');
  const [actionError, setActionError] = useState('');
  const [popupFallback, setPopupFallback] = useState(false);

  // Public E-Voucher verification state
  const [lookupCode, setLookupCode] = useState('');
  const [lookupEmail, setLookupEmail] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [verifiedVoucher, setVerifiedVoucher] = useState(null);

  async function handleSignIn() {
    setAuthError('');
    setPopupFallback(false);
    try {
      const signed = await signInWithGoogle();
      if (signed) setActiveTab('bookings');
    } catch (err) {
      const code = err?.code || '';
      if (
        isEmbeddedPreview() ||
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setPopupFallback(true);
        setAuthError('Pop-up login diblokir oleh jendela pratinjau. Buka di browser baru untuk masuk.');
      } else {
        setAuthError('Gagal masuk dengan Google.');
      }
    }
  }

  async function handleCancelBooking(booking) {
    setActionError('');
    setBusyId(booking.id);
    try {
      const res = await apiFetch(`/api/bookings/${encodeURIComponent(booking.id)}/cancel`, {
        method: 'POST',
        requireAuth: true
      });
      onBookingCancelled?.(res.booking, res.member);
    } catch (err) {
      setActionError(err?.message || 'Gagal membatalkan reservasi.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteInquiry(inq) {
    setActionError('');
    setBusyId(inq.id);
    try {
      await apiFetch(`/api/inquiries/${encodeURIComponent(inq.id)}`, {
        method: 'DELETE',
        requireAuth: true
      });
    } catch (err) {
      setActionError(err?.message || 'Gagal menghapus permintaan.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleVerifyVoucher(e) {
    e.preventDefault();
    setLookupError('');
    setVerifiedVoucher(null);
    if (!lookupCode.trim() || !lookupEmail.trim()) {
      setLookupError('Masukkan kode booking (mis. BSK-2612-1234) dan alamat email tamu.');
      return;
    }
    setLookupBusy(true);
    try {
      const qs = new URLSearchParams({ code: lookupCode.trim(), email: lookupEmail.trim() });
      const res = await apiFetch(`/api/bookings/verify?${qs.toString()}`);
      setVerifiedVoucher(res.booking);
    } catch (err) {
      setLookupError(err?.message || 'Reservasi tidak ditemukan.');
    } finally {
      setLookupBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <h3>Pesanan &amp; Cek E-Voucher</h3>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>
              {user ? `Masuk sebagai ${user.displayName || user.email}` : 'Kelola reservasi hotel atau verifikasi kode E-Voucher'}
            </div>
          </div>
          <button type="button" className="icon-close" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`pill ${activeTab === 'bookings' ? 'active' : ''}`}
              onClick={() => setActiveTab('bookings')}
            >
              Reservasi Kamar {user ? `(${bookings.length})` : ''}
            </button>
            <button
              type="button"
              className={`pill ${activeTab === 'inquiries' ? 'active' : ''}`}
              onClick={() => setActiveTab('inquiries')}
            >
              Ballroom &amp; Leasing {user ? `(${inquiries.length})` : ''}
            </button>
            <button
              type="button"
              className={`pill ${activeTab === 'verify' ? 'active' : ''}`}
              onClick={() => setActiveTab('verify')}
            >
              <Search size={13} style={{ display: 'inline', marginRight: 5 }} />
              Cek E-Voucher
            </button>
          </div>

          {actionError && (
            <div className="alert-box alert-error" role="alert" style={{ marginBottom: 14 }}>
              {actionError}
            </div>
          )}

          {activeTab === 'verify' && (
            <div style={{ display: 'grid', gap: 16 }}>
              <form onSubmit={handleVerifyVoucher} className="form-grid" style={{ marginBottom: 0 }}>
                <div className="form-field">
                  <label htmlFor="verify-code">Kode Booking Resmi</label>
                  <input
                    id="verify-code"
                    type="text"
                    value={lookupCode}
                    onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
                    placeholder="BSK-2612-XXXX"
                    required
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="verify-email">Email Tamu saat Booking</label>
                  <input
                    id="verify-email"
                    type="email"
                    value={lookupEmail}
                    onChange={(e) => setLookupEmail(e.target.value)}
                    placeholder="nama@email.com"
                    required
                  />
                </div>
                <div className="form-field full">
                  <button type="submit" className="btn btn-primary" disabled={lookupBusy} style={{ width: '100%' }}>
                    {lookupBusy ? 'Memverifikasi di Server...' : 'Verifikasi Status E-Voucher'}
                  </button>
                </div>
              </form>

              {lookupError && (
                <div className="alert-box alert-error" role="alert">
                  {lookupError}
                </div>
              )}

              {verifiedVoucher && (
                <div className="voucher-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <div style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--gold-bright)', fontWeight: 700 }}>
                        E-Voucher Terverifikasi Server
                      </div>
                      <div className="voucher-code">{verifiedVoucher.bookingCode}</div>
                    </div>
                    <span className={`status-pill ${verifiedVoucher.status === 'cancelled' ? 'status-cancelled' : 'status-confirmed'}`}>
                      {verifiedVoucher.status === 'cancelled' ? <Ban size={12} /> : <CheckCircle2 size={12} />}
                      {verifiedVoucher.status === 'cancelled' ? 'Dibatalkan' : 'Terkonfirmasi'}
                    </span>
                  </div>
                  <div className="voucher-grid">
                    <div>
                      <span>Properti &amp; Kamar</span>
                      <strong>{verifiedVoucher.propertyName} — {verifiedVoucher.roomName}</strong>
                    </div>
                    <div>
                      <span>Check-In / Check-Out</span>
                      <strong>{verifiedVoucher.checkIn} → {verifiedVoucher.checkOut} ({verifiedVoucher.nights} malam)</strong>
                    </div>
                    <div>
                      <span>Atas Nama</span>
                      <strong>{verifiedVoucher.guestName}</strong>
                    </div>
                    <div>
                      <span>Total Reservasi</span>
                      <strong className="tabular" style={{ color: 'var(--gold-bright)' }}>{formatIDR(verifiedVoucher.totalPrice)}</strong>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab !== 'verify' && !user && (
            <div style={{ textAlign: 'center', padding: '22px 12px' }}>
              <h4 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 800 }}>Masuk untuk Melihat Riwayat Pesanan</h4>
              <p style={{ margin: '0 0 20px', color: 'var(--muted)', fontSize: 14 }}>
                Gunakan akun Google Anda untuk melihat &amp; mengelola seluruh reservasi kamar, pembatalan, dan pengajuan Ballroom/Mall Leasing.
              </p>
              {authError && (
                <div className="alert-box alert-error" role="alert">
                  <div>{authError}</div>
                  {popupFallback && (
                    <a
                      href={getStandaloneUrl()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-outline btn-sm"
                      style={{ marginTop: 10 }}
                    >
                      <ExternalLink size={14} /> Open in Browser to Sign In
                    </a>
                  )}
                </div>
              )}
              <button type="button" className="btn btn-primary btn-lg" onClick={handleSignIn}>
                Sign in with Google
              </button>
            </div>
          )}

          {activeTab === 'bookings' && user && (
            <div style={{ display: 'grid', gap: 14 }}>
              {bookings.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--muted)' }}>
                  Belum ada reservasi kamar. Pilih kamar di Grand Basko Hotel atau Basko City Resort untuk mulai memesan.
                </div>
              ) : (
                bookings.map((b) => (
                  <div key={b.id} className="booking-list-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <div>
                        <strong style={{ fontSize: 16, letterSpacing: '0.04em', color: 'var(--brand)' }}>
                          {b.bookingCode}
                        </strong>
                        <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                          <Building2 size={13} style={{ display: 'inline', marginRight: 5 }} />
                          {b.propertyName} — {b.roomName}
                        </div>
                      </div>
                      <span className={`status-pill ${b.status === 'cancelled' ? 'status-cancelled' : 'status-confirmed'}`}>
                        {b.status === 'cancelled' ? <Ban size={12} /> : <CheckCircle2 size={12} />}
                        {b.status === 'cancelled' ? 'Dibatalkan' : 'Terkonfirmasi'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, fontSize: 13.5, color: 'var(--ink-2)' }}>
                      <span>
                        <Calendar size={13} style={{ display: 'inline', marginRight: 5 }} />
                        {b.checkIn} → {b.checkOut} ({b.nights} malam · {b.roomsCount} kamar)
                      </span>
                      <strong className="tabular" style={{ fontSize: 16, color: 'var(--ink)' }}>
                        {formatIDR(b.totalPrice)}
                      </strong>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingTop: 10, borderTop: '1px solid var(--border)', fontSize: 12.5, color: 'var(--muted)' }}>
                      <span>Paket: {b.ratePlanLabel} · Tamu: {b.guestName}</span>
                      {b.status === 'confirmed' && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={busyId === b.id}
                          onClick={() => handleCancelBooking(b)}
                        >
                          {busyId === b.id ? 'Membatalkan...' : 'Batalkan Reservasi'}
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'inquiries' && user && (
            <div style={{ display: 'grid', gap: 14 }}>
              {inquiries.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--muted)' }}>
                  Belum ada pengajuan Ballroom, MICE, atau Leasing Tenant Mall.
                </div>
              ) : (
                inquiries.map((inq) => (
                  <div key={inq.id} className="booking-list-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <strong>{inq.propertyName}</strong>
                      <span className="status-pill status-confirmed">Diterima Tim Sales</span>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--ink-2)' }}>{inq.notes}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontSize: 12, color: 'var(--muted)' }}>
                      <span>
                        Kontak: {inq.contactName} · {inq.contactPhone}
                        {inq.eventDate ? ` · Rencana Tanggal: ${inq.eventDate}` : ''}
                      </span>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={busyId === inq.id}
                        onClick={() => handleDeleteInquiry(inq)}
                      >
                        <Trash2 size={12} /> {busyId === inq.id ? 'Menghapus...' : 'Hapus'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
