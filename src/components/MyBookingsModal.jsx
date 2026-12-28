import React, { useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { X, Calendar, Building2, CheckCircle2, Ban, ExternalLink } from 'lucide-react';
import {
  db,
  OperationType,
  handleFirestoreError,
  signInWithGoogle,
  getStandaloneUrl,
  isEmbeddedPreview
} from '../firebase.js';

function formatIDR(num) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(num || 0);
}

export default function MyBookingsModal({ user, bookings, inquiries, onClose }) {
  const [busyId, setBusyId] = useState(null);
  const [activeTab, setActiveTab] = useState('bookings');
  const [authError, setAuthError] = useState('');
  const [popupFallback, setPopupFallback] = useState(false);

  async function handleSignIn() {
    setAuthError('');
    setPopupFallback(false);
    try {
      await signInWithGoogle();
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
    setBusyId(booking.id);
    try {
      await updateDoc(doc(db, 'bookings', booking.id), {
        status: 'cancelled'
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `bookings/${booking.id}`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <h3>Pesanan & Permintaan Saya</h3>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>
              {user ? `Masuk sebagai ${user.displayName || user.email}` : 'Kelola reservasi hotel & permintaan event Anda'}
            </div>
          </div>
          <button type="button" className="icon-close" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {!user ? (
            <div style={{ textAlign: 'center', padding: '26px 12px' }}>
              <h4 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 800 }}>Masuk untuk Melihat E-Voucher Anda</h4>
              <p style={{ margin: '0 0 20px', color: 'var(--muted)', fontSize: 14 }}>
                Gunakan akun Google Anda untuk mengakses riwayat reservasi Grand Basko Hotel, Basko City Resort, dan pengajuan Ballroom/Mall Leasing.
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
          ) : (
            <div>
              <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
                <button
                  type="button"
                  className={`pill ${activeTab === 'bookings' ? 'active' : ''}`}
                  onClick={() => setActiveTab('bookings')}
                >
                  Reservasi Kamar ({bookings.length})
                </button>
                <button
                  type="button"
                  className={`pill ${activeTab === 'inquiries' ? 'active' : ''}`}
                  onClick={() => setActiveTab('inquiries')}
                >
                  Ballroom & Leasing ({inquiries.length})
                </button>
              </div>

              {activeTab === 'bookings' && (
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

              {activeTab === 'inquiries' && (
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
                        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                          Kontak: {inq.contactName} · {inq.contactPhone}
                          {inq.eventDate ? ` · Rencana Tanggal: ${inq.eventDate}` : ''}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
