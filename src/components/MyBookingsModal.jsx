import React, { useState, useEffect } from 'react';
import {
  X,
  Calendar,
  Building2,
  CheckCircle2,
  Ban,
  ExternalLink,
  Search,
  Trash2,
  MessageCircle,
  CreditCard,
  Clock,
  Trophy,
  Ticket,
  Copy,
  Bus
} from 'lucide-react';
import {
  signInWithGoogle,
  getStandaloneUrl,
  isEmbeddedPreview
} from '../firebase.js';
import { apiFetch } from '../lib/api.js';
import {
  formatPaymentBadge,
  buildWhatsAppVoucherUrl,
  downloadBookingCalendarIcs
} from '../lib/voucherUtils.js';

function formatIDR(num) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(num || 0);
}

export default function MyBookingsModal({ user, bookings, inquiries, onBookingCancelled, onClose }) {
  const [busyId, setBusyId] = useState(null);
  const [payingId, setPayingId] = useState(null);
  const [activeTab, setActiveTab] = useState(user ? 'bookings' : 'verify');
  const [authError, setAuthError] = useState('');
  const [actionError, setActionError] = useState('');
  const [popupFallback, setPopupFallback] = useState(false);

  const [paymentsById, setPaymentsById] = useState({});
  const [checkinsById, setCheckinsById] = useState({});
  const [padelBookings, setPadelBookings] = useState([]);
  const [vouchers, setVouchers] = useState([]);
  const [shuttleReservations, setShuttleReservations] = useState([]);
  const [copiedVoucher, setCopiedVoucher] = useState('');

  // Express Digital Pre-Check-In inline drawer state
  const [openCheckInId, setOpenCheckInId] = useState(null);
  const [checkInForm, setCheckInForm] = useState({
    etaTime: '15:00 WIB',
    bedPreference: 'Sesuai Ketersediaan',
    floorPreference: 'Lantai Tinggi',
    pillowType: 'Standar',
    airportTransfer: false,
    notes: ''
  });
  const [savingCheckIn, setSavingCheckIn] = useState(false);

  // Public E-Voucher verification state
  const [lookupCode, setLookupCode] = useState('');
  const [lookupEmail, setLookupEmail] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [verifiedVoucher, setVerifiedVoucher] = useState(null);

  useEffect(() => {
    let active = true;
    if (!user) {
      setPaymentsById({});
      setCheckinsById({});
      setPadelBookings([]);
      setVouchers([]);
      setShuttleReservations([]);
      return;
    }
    apiFetch('/api/my-bookings', { requireAuth: true })
      .then((res) => {
        if (!active) return;
        const pMap = {};
        const cMap = {};
        for (const b of res?.bookings || []) {
          if (b.payment) pMap[b.id] = b.payment;
          if (b.preCheckIn) cMap[b.id] = b.preCheckIn;
        }
        setPaymentsById(pMap);
        setCheckinsById(cMap);
        setPadelBookings(Array.isArray(res?.padelBookings) ? res.padelBookings : []);
        setVouchers(Array.isArray(res?.vouchers) ? res.vouchers : []);
        setShuttleReservations(Array.isArray(res?.shuttleReservations) ? res.shuttleReservations : []);
      })
      .catch(() => {
        // fallback cleanly to Firestore bookings list
      });
    return () => {
      active = false;
    };
  }, [user, bookings.length]);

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
      if (res?.payment) {
        setPaymentsById((prev) => ({ ...prev, [booking.id]: res.payment }));
      }
      onBookingCancelled?.(res.booking, res.member);
    } catch (err) {
      setActionError(err?.message || 'Gagal membatalkan reservasi.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancelPadel(pb) {
    setActionError('');
    setBusyId(pb.id);
    try {
      await apiFetch(`/api/padel/bookings/${encodeURIComponent(pb.id)}/cancel`, {
        method: 'POST',
        requireAuth: true
      });
      setPadelBookings((prev) => prev.map((item) => (item.id === pb.id ? { ...item, status: 'cancelled' } : item)));
    } catch (err) {
      setActionError(err?.message || 'Gagal membatalkan booking BPC Padel.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancelShuttle(sh) {
    setActionError('');
    setBusyId(sh.id);
    try {
      await apiFetch(`/api/shuttle/${encodeURIComponent(sh.id)}/cancel`, {
        method: 'POST',
        requireAuth: true
      });
      setShuttleReservations((prev) => prev.map((item) => (item.id === sh.id ? { ...item, status: 'cancelled' } : item)));
    } catch (err) {
      setActionError(err?.message || 'Gagal membatalkan kursi shuttle.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSimulatePaid(bookingId) {
    setActionError('');
    setPayingId(bookingId);
    try {
      const res = await apiFetch(`/api/payments/${encodeURIComponent(bookingId)}/simulate-paid`, {
        method: 'POST',
        requireAuth: true
      });
      if (res?.payment) {
        setPaymentsById((prev) => ({ ...prev, [bookingId]: res.payment }));
      }
    } catch (err) {
      setActionError(err?.message || 'Gagal mengonfirmasi pembayaran.');
    } finally {
      setPayingId(null);
    }
  }

  function handleToggleCheckIn(booking) {
    if (openCheckInId === booking.id) {
      setOpenCheckInId(null);
      return;
    }
    const existing = checkinsById[booking.id];
    setCheckInForm({
      etaTime: existing?.etaTime || '15:00 WIB',
      bedPreference: existing?.bedPreference || 'Sesuai Ketersediaan',
      floorPreference: existing?.floorPreference || 'Lantai Tinggi',
      pillowType: existing?.pillowType || 'Standar',
      airportTransfer: Boolean(existing?.airportTransfer),
      notes: existing?.notes || ''
    });
    setOpenCheckInId(booking.id);
  }

  async function handleSaveCheckIn(e, bookingId) {
    e.preventDefault();
    setActionError('');
    setSavingCheckIn(true);
    try {
      const res = await apiFetch(`/api/bookings/${encodeURIComponent(bookingId)}/checkin`, {
        method: 'POST',
        requireAuth: true,
        body: checkInForm
      });
      if (res?.preCheckIn) {
        setCheckinsById((prev) => ({ ...prev, [bookingId]: res.preCheckIn }));
      }
      setOpenCheckInId(null);
    } catch (err) {
      setActionError(err?.message || 'Gagal menyimpan Express Pre-Check-In.');
    } finally {
      setSavingCheckIn(false);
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
      setActionError(err?.message || 'Gagal menghapus pengajuan.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleVerifyVoucher(e) {
    e.preventDefault();
    setLookupError('');
    setVerifiedVoucher(null);
    if (!lookupCode.trim() || !lookupEmail.trim()) {
      setLookupError('Masukkan kode booking (contoh: BSK-2612-xxxx) dan email tamu.');
      return;
    }
    setLookupBusy(true);
    try {
      const params = new URLSearchParams({
        code: lookupCode.trim().toUpperCase(),
        email: lookupEmail.trim().toLowerCase()
      });
      const data = await apiFetch(`/api/bookings/verify?${params.toString()}`);
      setVerifiedVoucher(data.booking);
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
            <h3>Pesanan &amp; Dompet Digital Basko Padang</h3>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>
              {user ? `Masuk sebagai ${user.email}` : 'Cek E-Voucher langsung atau masuk 1-klik dengan akun Google'}
            </div>
          </div>
          <button type="button" className="icon-close" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div style={{ display: 'flex', gap: 6, marginBottom: 18, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`pill ${activeTab === 'bookings' ? 'active' : ''}`}
              onClick={() => setActiveTab('bookings')}
            >
              Hotel ({bookings.length})
            </button>
            <button
              type="button"
              className={`pill ${activeTab === 'padel' ? 'active' : ''}`}
              onClick={() => setActiveTab('padel')}
            >
              <Trophy size={12} style={{ display: 'inline', marginRight: 4 }} />
              Padel ({padelBookings.length})
            </button>
            <button
              type="button"
              className={`pill ${activeTab === 'shuttle' ? 'active' : ''}`}
              onClick={() => setActiveTab('shuttle')}
            >
              <Bus size={12} style={{ display: 'inline', marginRight: 4 }} />
              Free Shuttle ({shuttleReservations.length})
            </button>
            <button
              type="button"
              className={`pill ${activeTab === 'vouchers' ? 'active' : ''}`}
              onClick={() => setActiveTab('vouchers')}
            >
              <Ticket size={12} style={{ display: 'inline', marginRight: 4 }} />
              Voucher Mall ({vouchers.length})
            </button>
            <button
              type="button"
              className={`pill ${activeTab === 'inquiries' ? 'active' : ''}`}
              onClick={() => setActiveTab('inquiries')}
            >
              Acara ({inquiries.length})
            </button>
            <button
              type="button"
              className={`pill ${activeTab === 'verify' ? 'active' : ''}`}
              onClick={() => setActiveTab('verify')}
            >
              <Search size={12} style={{ display: 'inline', marginRight: 4 }} />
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

              {verifiedVoucher && (() => {
                const vPayBadge = formatPaymentBadge(
                  { status: verifiedVoucher.paymentStatus, channelLabel: verifiedVoucher.paymentChannelLabel },
                  verifiedVoucher.paymentMethod
                );
                return (
                  <div className="voucher-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                      <div>
                        <div style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--gold-bright)', fontWeight: 700 }}>
                          E-Voucher Terverifikasi Server
                        </div>
                        <div className="voucher-code">{verifiedVoucher.bookingCode}</div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                        <span className={`status-pill ${verifiedVoucher.status === 'cancelled' ? 'status-cancelled' : 'status-confirmed'}`}>
                          {verifiedVoucher.status === 'cancelled' ? <Ban size={12} /> : <CheckCircle2 size={12} />}
                          {verifiedVoucher.status === 'cancelled' ? 'Dibatalkan' : 'Terkonfirmasi'}
                        </span>
                        <span className={`pay-status-chip tone-${vPayBadge.tone}`}>{vPayBadge.label}</span>
                      </div>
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
                );
              })()}
            </div>
          )}

          {activeTab !== 'verify' && !user && (
            <div style={{ textAlign: 'center', padding: '22px 12px' }}>
              <h4 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 800 }}>Masuk 1-Klik untuk Riwayat Pesanan</h4>
              <p style={{ margin: '0 0 20px', color: 'var(--muted)', fontSize: 14 }}>
                Gunakan akun Google Anda untuk melihat E-Voucher kamar, Express Pre-Check-In, slot BPC Padel, voucher Mall, dan pengajuan acara.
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
                      <ExternalLink size={14} /> Buka di Browser Baru untuk Masuk
                    </a>
                  )}
                </div>
              )}
              <button type="button" className="btn btn-primary btn-lg" onClick={handleSignIn}>
                Masuk dengan Google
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
                bookings.map((b) => {
                  const pay = paymentsById[b.id] || b.payment || null;
                  const payBadge = formatPaymentBadge(pay, b.paymentMethod);
                  const preCheckIn = checkinsById[b.id] || b.preCheckIn || null;

                  return (
                    <div key={b.id} className="booking-list-item">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                        <div>
                          <strong style={{ fontSize: 16, letterSpacing: '0.04em', color: 'var(--brand)' }}>
                            {b.bookingCode}
                          </strong>
                          <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                            <Building2 size={13} style={{ display: 'inline', marginRight: 5 }} />
                            {b.propertyName} — {b.roomName}
                          </div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                          <span className={`status-pill ${b.status === 'cancelled' ? 'status-cancelled' : 'status-confirmed'}`}>
                            {b.status === 'cancelled' ? <Ban size={12} /> : <CheckCircle2 size={12} />}
                            {b.status === 'cancelled' ? 'Dibatalkan' : 'Terkonfirmasi'}
                          </span>
                          {b.status !== 'cancelled' && (
                            <span
                              className={`pay-status-chip tone-${payBadge.tone}`}
                              style={payBadge.tone === 'hotel' ? { background: '#eef2ff', color: '#1e3a8a' } : undefined}
                            >
                              <CreditCard size={11} /> {payBadge.label}
                            </span>
                          )}
                        </div>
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

                      {preCheckIn && b.status === 'confirmed' && (
                        <div style={{ fontSize: 12, background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#065f46', borderRadius: 10, padding: '7px 11px', fontWeight: 600 }}>
                          <Clock size={12} style={{ display: 'inline', marginRight: 5, verticalAlign: 'text-bottom' }} />
                          Express Pre-Check-In Siap: Tiba {preCheckIn.etaTime} · {preCheckIn.bedPreference} · {preCheckIn.floorPreference}
                          {preCheckIn.airportTransfer ? ' · Jemput Bandara BIM' : ''}
                        </div>
                      )}

                      {pay?.vaNumber && pay?.status === 'pending' && b.status === 'confirmed' && (
                        <div style={{ fontSize: 12.5, background: '#f8fafc', border: '1px dashed var(--border-strong)', borderRadius: 10, padding: '8px 12px' }}>
                          No. VA ({pay.channelLabel}): <strong className="tabular">{pay.vaNumber}</strong>
                        </div>
                      )}

                      {openCheckInId === b.id && b.status === 'confirmed' && (
                        <form onSubmit={(e) => handleSaveCheckIn(e, b.id)} className="promo-collapse-panel" style={{ marginTop: 4 }}>
                          <strong style={{ fontSize: 13 }}>Express Digital Pre-Check-In (Ambil Kunci 30 Detik di Lobi)</strong>
                          <div className="form-grid" style={{ marginBottom: 0 }}>
                            <div className="form-field">
                              <label>Perkiraan Jam Tiba</label>
                              <select
                                value={checkInForm.etaTime}
                                onChange={(e) => setCheckInForm((p) => ({ ...p, etaTime: e.target.value }))}
                              >
                                <option value="14:00 WIB">14:00 WIB</option>
                                <option value="15:00 WIB">15:00 WIB</option>
                                <option value="16:00 WIB">16:00 WIB</option>
                                <option value="18:00 WIB">18:00 WIB</option>
                                <option value="20:00+ WIB">20:00+ WIB</option>
                              </select>
                            </div>
                            <div className="form-field">
                              <label>Preferensi Tempat Tidur</label>
                              <select
                                value={checkInForm.bedPreference}
                                onChange={(e) => setCheckInForm((p) => ({ ...p, bedPreference: e.target.value }))}
                              >
                                <option value="Sesuai Ketersediaan">Sesuai Ketersediaan</option>
                                <option value="King Bed">King Bed</option>
                                <option value="Twin Bed">Twin Bed</option>
                              </select>
                            </div>
                            <div className="form-field">
                              <label>Lokasi Lantai</label>
                              <select
                                value={checkInForm.floorPreference}
                                onChange={(e) => setCheckInForm((p) => ({ ...p, floorPreference: e.target.value }))}
                              >
                                <option value="Lantai Tinggi">Lantai Tinggi</option>
                                <option value="Dekat Lift">Dekat Lift</option>
                                <option value="Tenang / Jauh dari Lift">Tenang / Jauh dari Lift</option>
                              </select>
                            </div>
                            <div className="form-field">
                              <label>Pilihan Bantal</label>
                              <select
                                value={checkInForm.pillowType}
                                onChange={(e) => setCheckInForm((p) => ({ ...p, pillowType: e.target.value }))}
                              >
                                <option value="Standar">Standar</option>
                                <option value="Soft Feather">Soft Feather</option>
                                <option value="Firm Ergonomic">Firm Ergonomic</option>
                              </select>
                            </div>
                            <div className="form-field full">
                              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 12.5 }}>
                                <input
                                  type="checkbox"
                                  checked={checkInForm.airportTransfer}
                                  onChange={(e) => setCheckInForm((p) => ({ ...p, airportTransfer: e.target.checked }))}
                                />
                                Butuh koordinasi penjemputan Bandara Minangkabau (BIM)
                              </label>
                            </div>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpenCheckInId(null)}>
                              Tutup
                            </button>
                            <button type="submit" className="btn btn-primary btn-sm" disabled={savingCheckIn}>
                              {savingCheckIn ? 'Menyimpan...' : 'Simpan Pre-Check-In'}
                            </button>
                          </div>
                        </form>
                      )}

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingTop: 10, borderTop: '1px solid var(--border)', fontSize: 12.5, color: 'var(--muted)' }}>
                        <span>Paket: {b.ratePlanLabel} · Tamu: {b.guestName}</span>
                        {b.status === 'confirmed' && (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {pay?.status === 'pending' && pay?.invoiceUrl && (
                              <a href={pay.invoiceUrl} target="_blank" rel="noopener noreferrer" className="btn btn-gold btn-sm">
                                Bayar Sekarang <ExternalLink size={12} />
                              </a>
                            )}
                            {pay?.status === 'pending' && pay?.sandboxMode && (
                              <button
                                type="button"
                                className="btn btn-gold btn-sm"
                                disabled={payingId === b.id}
                                onClick={() => handleSimulatePaid(b.id)}
                              >
                                {payingId === b.id ? 'Memverifikasi...' : 'Simulasi Lunas'}
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => handleToggleCheckIn(b)}
                            >
                              <Clock size={12} /> {preCheckIn ? 'Edit Check-In' : 'Pre-Check-In'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => downloadBookingCalendarIcs(b)}
                              title="Simpan ke Kalender (.ics)"
                            >
                              <Calendar size={12} /> .ics
                            </button>
                            <a
                              href={buildWhatsAppVoucherUrl(b, pay)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-outline btn-sm"
                              title="Konfirmasi via WhatsApp"
                            >
                              <MessageCircle size={12} /> WA
                            </a>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              disabled={busyId === b.id}
                              onClick={() => handleCancelBooking(b)}
                            >
                              {busyId === b.id ? 'Membatalkan...' : 'Batalkan'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'padel' && user && (
            <div style={{ display: 'grid', gap: 14 }}>
              {padelBookings.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--muted)' }}>
                  Belum ada jadwal court BPC Padel. Buka menu BPC Padel untuk mengunci jam main Full AC Lt. 4.
                </div>
              ) : (
                padelBookings.map((pb) => (
                  <div key={pb.id} className="booking-list-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <div>
                        <strong style={{ color: 'var(--brand)', fontSize: 15 }}>{pb.bookingCode}</strong>
                        <div style={{ fontSize: 13, color: 'var(--muted)' }}>{pb.courtName}</div>
                      </div>
                      <span className={`status-pill ${pb.status === 'cancelled' ? 'status-cancelled' : 'status-confirmed'}`}>
                        {pb.status === 'cancelled' ? 'Dibatalkan' : 'Slot Terkunci'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, fontSize: 13.5 }}>
                      <span>{pb.date} · {pb.timeLabel} WIB</span>
                      <strong className="tabular">{formatIDR(pb.totalPrice)}</strong>
                    </div>
                    {pb.status === 'confirmed' && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTop: '1px solid var(--border)', fontSize: 12 }}>
                        <span style={{ color: 'var(--muted)' }}>{pb.paymentChannelLabel}</span>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={busyId === pb.id}
                          onClick={() => handleCancelPadel(pb)}
                        >
                          {busyId === pb.id ? 'Membatalkan...' : 'Batalkan Slot'}
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'vouchers' && user && (
            <div style={{ display: 'grid', gap: 14 }}>
              {vouchers.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--muted)' }}>
                  Belum ada voucher mall yang diklaim. Kunjungi Basko City Mall atau Basko Grand Mall untuk klaim promo aktif!
                </div>
              ) : (
                vouchers.map((v) => (
                  <div key={v.id} className="booking-list-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                      <div>
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--brand)', textTransform: 'uppercase' }}>
                          {v.mallName} · {v.tenant}
                        </span>
                        <strong style={{ display: 'block', fontSize: 15, marginTop: 2 }}>{v.title}</strong>
                      </div>
                      <button
                        type="button"
                        className="btn btn-gold btn-sm"
                        onClick={() => {
                          navigator.clipboard?.writeText(v.voucherCode).catch(() => {});
                          setCopiedVoucher(v.voucherCode);
                          setTimeout(() => setCopiedVoucher(''), 2000);
                        }}
                      >
                        <Copy size={12} /> {copiedVoucher === v.voucherCode ? 'Tersalin!' : v.voucherCode}
                      </button>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                      Tunjukkan kode ini di kasir tenant · Berlaku hingga {v.expiresAt}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'shuttle' && user && (
            <div style={{ display: 'grid', gap: 14 }}>
              {shuttleReservations.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--muted)' }}>
                  Belum ada Free Shuttle Boarding Pass. Pilih jam keberangkatan pada jadwal Basko Free Shuttle (GRATIS Rp 0).
                </div>
              ) : (
                shuttleReservations.map((sh) => (
                  <div key={sh.id} className="booking-list-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <div>
                        <strong style={{ color: 'var(--brand)', fontSize: 15 }}>{sh.passCode}</strong>
                        <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 700, color: '#065f46' }}>
                          {sh.seats} Kursi · GRATIS (Rp 0)
                        </span>
                      </div>
                      <span className={`status-pill ${sh.status === 'cancelled' ? 'status-cancelled' : 'status-confirmed'}`}>
                        {sh.status === 'cancelled' ? <Ban size={11} /> : <CheckCircle2 size={11} />}
                        {sh.status === 'cancelled' ? 'Dibatalkan' : 'Boarding Aktif'}
                      </span>
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ink)' }}>
                      {sh.routeLabel}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                      <Clock size={12} style={{ display: 'inline', marginRight: 4 }} />
                      {sh.date} pukul <strong>{sh.departureTime} WIB</strong> · {sh.passengerName}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                        Titik Jemput: {sh.pickupPoint}
                      </span>
                      {sh.status !== 'cancelled' && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={busyId === sh.id}
                          onClick={() => handleCancelShuttle(sh)}
                        >
                          {busyId === sh.id ? 'Membatalkan...' : 'Batalkan Kursi'}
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
