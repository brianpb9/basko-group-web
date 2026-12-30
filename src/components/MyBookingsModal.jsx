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
import { IS_DEMO, ensureSignedIn } from '../firebase.js';
import { apiFetch } from '../lib/api.js';
import { formatIDR, formatDate, formatClockWib } from '../lib/format.js';
import { useDialog } from '../lib/useDialog.js';
import { eventWhen, hasEnded } from '../lib/events.js';
import { wibDate } from '../lib/wib.js';
import SignInError from './SignInError.jsx';
import QrBadge from './QrBadge.jsx';
import {
  bookingStatusView,
  formatPaymentBadge,
  buildWhatsAppVoucherUrl,
  downloadBookingCalendarIcs
} from '../lib/voucherUtils.js';

export default function MyBookingsModal({ user, account, loadError, onRefresh, onClose }) {
  const { bookings, inquiries, padelBookings, vouchers, shuttleReservations, eventRegistrations = [] } = account;
  useDialog(onClose);
  const [busyId, setBusyId] = useState(null);
  const [activeTab, setActiveTab] = useState(user ? 'bookings' : 'verify');
  const [authError, setAuthError] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [voucherId, setVoucherId] = useState(null);
  const [actionError, setActionError] = useState('');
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
    if (user) onRefresh?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSignIn() {
    setAuthError(null);
    try {
      if (await ensureSignedIn()) setActiveTab('bookings');
    } catch (err) {
      setAuthError(err);
    }
  }

  // Satu pintu untuk semua tindakan: jalankan, lalu muat ulang data dari server.
  async function act(id, path, options = { method: 'POST' }) {
    setActionError('');
    setConfirmId(null);
    setBusyId(id);
    try {
      await apiFetch(path, { requireAuth: true, ...options });
    } catch (err) {
      setActionError(err.message);
    } finally {
      await onRefresh?.();
      setBusyId(null);
    }
  }

  // Pembatalan selalu minta konfirmasi di tempat, supaya tidak terpencet di HP.
  function cancelButton(id, path, label) {
    if (confirmId !== id) {
      return (
        <button type="button" className="btn btn-outline btn-sm" disabled={busyId === id} onClick={() => setConfirmId(id)}>
          {busyId === id ? 'Memproses…' : label}
        </button>
      );
    }
    return (
      <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong style={{ color: 'var(--ink)' }}>Yakin?</strong>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => act(id, path)}>Ya, {label.toLowerCase()}</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirmId(null)}>Tidak</button>
      </span>
    );
  }

  function handleToggleCheckIn(booking) {
    if (openCheckInId === booking.id) {
      setOpenCheckInId(null);
      return;
    }
    const existing = booking.preCheckIn;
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
      await apiFetch(`/api/bookings/${encodeURIComponent(bookingId)}/checkin`, {
        method: 'POST',
        requireAuth: true,
        body: checkInForm
      });
      await onRefresh?.();
      setOpenCheckInId(null);
    } catch (err) {
      setActionError(err?.message || 'Gagal menyimpan Express Pre-Check-In.');
    } finally {
      setSavingCheckIn(false);
    }
  }

  async function handleVerifyVoucher(e) {
    e.preventDefault();
    setLookupError('');
    setVerifiedVoucher(null);
    if (!lookupCode.trim() || !lookupEmail.trim()) {
      setLookupError('Masukkan kode booking (contoh: BSK-2612-XXXXXX) dan email tamu.');
      return;
    }
    setLookupBusy(true);
    try {
      const data = await apiFetch('/api/bookings/lookup', {
        method: 'POST',
        body: { code: lookupCode.trim().toUpperCase(), email: lookupEmail.trim().toLowerCase() }
      });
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
            <h3>Pesanan Saya</h3>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>
              {user ? `Masuk sebagai ${user.email}` : 'Masuk untuk melihat pesanan, atau cek dengan kode'}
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
              Shuttle ({shuttleReservations.length})
            </button>
            <button type="button" className={`pill ${activeTab === 'events' ? 'active' : ''}`} onClick={() => setActiveTab('events')}>
              <Calendar size={12} style={{ display: 'inline', marginRight: 4 }} />
              Event ({eventRegistrations.length})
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
              Permintaan ({inquiries.length})
            </button>
            <button
              type="button"
              className={`pill ${activeTab === 'verify' ? 'active' : ''}`}
              onClick={() => setActiveTab('verify')}
            >
              <Search size={12} style={{ display: 'inline', marginRight: 4 }} />
              Cek dengan kode
            </button>
          </div>

          {loadError && user && <SignInError error={`Pesanan belum bisa dimuat. ${loadError}`} />}
          {actionError && (
            <div className="alert-box alert-error" role="alert" style={{ marginBottom: 14 }}>
              {actionError}
            </div>
          )}

          {activeTab === 'verify' && (
            <div style={{ display: 'grid', gap: 16 }}>
              <form onSubmit={handleVerifyVoucher} className="form-grid" style={{ marginBottom: 0 }}>
                <div className="form-field">
                  <label htmlFor="verify-code">Kode booking</label>
                  <input
                    id="verify-code"
                    type="text"
                    value={lookupCode}
                    onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
                    placeholder="BSK-2612-XXXXXX"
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
                    {lookupBusy ? 'Memeriksa…' : 'Cek status pesanan'}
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
                        <div style={{ fontSize: 12, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--gold-bright)', fontWeight: 700 }}>
                          Status pesanan
                        </div>
                        <div className="voucher-code">{verifiedVoucher.bookingCode}</div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                        <span className={`status-pill ${bookingStatusView(verifiedVoucher.status).className}`}>
                          {bookingStatusView(verifiedVoucher.status).label}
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
                        <strong>{formatDate(verifiedVoucher.checkIn)} – {formatDate(verifiedVoucher.checkOut)} ({verifiedVoucher.nights} malam)</strong>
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
              <h4 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 800 }}>Masuk untuk melihat pesanan</h4>
              <p style={{ margin: '0 0 20px', color: 'var(--muted)', fontSize: 14 }}>
                Kamar, jadwal padel, voucher mal, dan pengajuan acara Anda tersimpan di akun Google Anda.
              </p>
              <SignInError error={authError} />
              <button type="button" className="btn btn-primary btn-lg" onClick={handleSignIn}>
                Masuk dengan Google
              </button>
            </div>
          )}

          {activeTab === 'bookings' && user && (
            <div style={{ display: 'grid', gap: 14 }}>
              {bookings.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--muted)' }}>
                  Belum ada pesanan kamar. Pilih kamar di halaman Hotel untuk mulai memesan.
                </div>
              ) : (
                bookings.map((b) => {
                  const pay = b.payment || null;
                  const payBadge = formatPaymentBadge(pay, b.paymentMethod);
                  const preCheckIn = b.preCheckIn || null;
                  const view = bookingStatusView(b.status);
                  const active = b.status === 'confirmed' || b.status === 'pending_payment';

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
                          <span className={`status-pill ${view.className}`}>{view.label}</span>
                          {(b.status === 'confirmed' || ['refund_pending', 'refunded'].includes(pay?.status)) && (
                            <span
                              className={`pay-status-chip tone-${payBadge.tone}`}
                              style={payBadge.tone === 'hotel' ? { background: 'var(--gold-soft)', color: 'var(--brand)' } : undefined}
                            >
                              <CreditCard size={11} /> {payBadge.label}
                            </span>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, fontSize: 13.5, color: 'var(--ink-2)' }}>
                        <span>
                          <Calendar size={13} style={{ display: 'inline', marginRight: 5 }} />
                          {formatDate(b.checkIn)} – {formatDate(b.checkOut)} ({b.nights} malam · {b.roomsCount} kamar)
                        </span>
                        <strong className="tabular" style={{ fontSize: 16, color: 'var(--ink)' }}>
                          {formatIDR(b.totalPrice)}
                        </strong>
                      </div>

                      {b.status === 'pending_payment' && (
                        <div style={{ fontSize: 13, color: 'var(--brand)', fontWeight: 600 }}>
                          Bayar sebelum {formatClockWib(b.holdExpiresAt)}. Setelah itu kamar dilepas.
                        </div>
                      )}

                      {voucherId === b.id && b.status === 'confirmed' && (
                        <div className="voucher-card printable-voucher">
                          <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                            <QrBadge value={b.bookingCode} size={84} label={`QR ${b.bookingCode}`} />
                            <div>
                              <div style={{ fontSize: 12, color: 'var(--gold-bright)', fontWeight: 700 }}>E-Voucher {b.propertyName}</div>
                              <div className="voucher-code">{b.bookingCode}</div>
                              <div style={{ fontSize: 13 }}>{b.guestName} · {b.roomName}</div>
                              <div style={{ fontSize: 13 }}>{formatDate(b.checkIn)} – {formatDate(b.checkOut)} · {b.roomsCount} kamar</div>
                              <div style={{ fontSize: 13 }}>{formatIDR(b.totalPrice)} · {payBadge.label}</div>
                            </div>
                          </div>
                          <button type="button" className="btn btn-outline btn-sm no-print" style={{ marginTop: 12, background: 'rgba(255,255,255,0.1)', color: '#fff' }} onClick={() => window.print()}>Cetak / PDF</button>
                        </div>
                      )}

                      {preCheckIn && b.status === 'confirmed' && (
                        <div style={{ fontSize: 12, background: 'var(--emerald-bg)', border: '1px solid var(--emerald-line)', color: 'var(--emerald-ink)', borderRadius: 10, padding: '7px 11px', fontWeight: 600 }}>
                          <Clock size={12} style={{ display: 'inline', marginRight: 5, verticalAlign: 'text-bottom' }} />
                          Permintaan check-in tersimpan: tiba {preCheckIn.etaTime} · {preCheckIn.bedPreference} · {preCheckIn.floorPreference}
                          {preCheckIn.airportTransfer ? ' · Jemput Bandara BIM' : ''}
                        </div>
                      )}

                      {pay?.vaNumber && b.status === 'pending_payment' && (
                        <div style={{ fontSize: 12.5, background: 'var(--mist)', border: '1px dashed var(--border-strong)', borderRadius: 10, padding: '8px 12px' }}>
                          No. VA ({pay.channelLabel}): <strong className="tabular">{pay.vaNumber}</strong>
                        </div>
                      )}

                      {openCheckInId === b.id && b.status === 'confirmed' && (
                        <form onSubmit={(e) => handleSaveCheckIn(e, b.id)} className="promo-collapse-panel" style={{ marginTop: 4 }}>
                          <strong style={{ fontSize: 13 }}>Permintaan check-in (sesuai ketersediaan)</strong>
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
                                Minta dihubungi soal penjemputan bandara
                              </label>
                            </div>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpenCheckInId(null)}>
                              Tutup
                            </button>
                            <button type="submit" className="btn btn-primary btn-sm" disabled={savingCheckIn}>
                              {savingCheckIn ? 'Menyimpan…' : 'Simpan'}
                            </button>
                          </div>
                        </form>
                      )}

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingTop: 10, borderTop: '1px solid var(--border)', fontSize: 12.5, color: 'var(--muted)' }}>
                        <span>{b.ratePlanLabel} · {b.guestName}</span>
                        {active && (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {b.status === 'pending_payment' && pay?.invoiceUrl && (
                              <a href={pay.invoiceUrl} target="_blank" rel="noopener noreferrer" className="btn btn-gold btn-sm">Bayar <ExternalLink size={12} /></a>
                            )}
                            {b.status === 'pending_payment' && IS_DEMO && (
                              <button type="button" className="btn btn-gold btn-sm" disabled={busyId === b.id} onClick={() => act(b.id, `/api/payments/${encodeURIComponent(b.id)}/simulate-paid`)}>Demo: anggap lunas</button>
                            )}
                            {b.status === 'confirmed' && (
                              <>
                                <button type="button" className="btn btn-primary btn-sm" aria-expanded={voucherId === b.id} onClick={() => setVoucherId(voucherId === b.id ? null : b.id)}><Ticket size={12} /> {voucherId === b.id ? 'Tutup voucher' : 'E-voucher'}</button>
                                <button type="button" className="btn btn-outline btn-sm" onClick={() => handleToggleCheckIn(b)}><Clock size={12} /> {preCheckIn ? 'Ubah check-in' : 'Atur check-in'}</button>
                                <button type="button" className="btn btn-outline btn-sm" onClick={() => downloadBookingCalendarIcs(b)}><Calendar size={12} /> Kalender</button>
                                <a href={buildWhatsAppVoucherUrl(b, pay)} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm"><MessageCircle size={12} /> Bagikan</a>
                              </>
                            )}
                            {b.canCancel && cancelButton(b.id, `/api/bookings/${encodeURIComponent(b.id)}/cancel`, 'Batalkan')}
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
                  Belum ada jadwal padel. Buka halaman BPC Padel untuk memilih jam.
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
                        {pb.status === 'cancelled' ? 'Dibatalkan' : 'Terkonfirmasi'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, fontSize: 13.5 }}>
                      <span>{formatDate(pb.date)} · {pb.timeLabel} WIB</span>
                      <strong className="tabular">{formatIDR(pb.totalPrice)}</strong>
                    </div>
                    {pb.status === 'confirmed' && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTop: '1px solid var(--border)', fontSize: 12 }}>
                        <span style={{ color: 'var(--muted)' }}>{pb.paymentStatus === 'paid' ? 'Lunas' : pb.paymentChannelLabel}</span>
                        {pb.date >= wibDate() && cancelButton(pb.id, `/api/padel/bookings/${encodeURIComponent(pb.id)}/cancel`, 'Batalkan')}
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
                  Belum ada voucher. Voucher bisa diambil dari halaman mal saat ada promo.
                </div>
              ) : (
                vouchers.map((v) => (
                  <div key={v.id} className="booking-list-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                      <div>
                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--brand)', textTransform: 'uppercase' }}>
                          {v.mallName} · {v.tenant}
                        </span>
                        <strong style={{ display: 'block', fontSize: 15, marginTop: 2 }}>{v.title}</strong>
                      </div>
                      <button
                        type="button"
                        className="btn btn-gold btn-sm"
                        disabled={v.status !== 'active'}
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
                      {v.status === 'active' ? `Tunjukkan kode ini kepada petugas. Berlaku sampai ${formatDate(v.expiresAt)}.` : v.status === 'redeemed' ? 'Sudah dipakai.' : 'Masa berlaku habis.'}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'events' && user && (
            <div className="lf-stack">
              {eventRegistrations.length === 0 && <div className="lf-empty">Belum ada event yang diikuti.</div>}
              {eventRegistrations.map((reg) => {
                const live = reg.status === 'registered';
                return (
                  <div key={reg.id} className="lf-card lf-ticket">
                    {live && <QrBadge value={reg.code} size={74} label={`Kode event ${reg.code}`} />}
                    <div>
                      <b className={live ? 'lf-ok' : 'lf-danger'}>{live ? 'Terdaftar' : reg.status === 'event_cancelled' ? 'Event dibatalkan' : 'Dibatalkan'}</b>
                      <strong>{reg.title}</strong>
                      <small>{eventWhen(reg)} · {reg.location}</small>
                      <small className="tabular">{reg.code} · {reg.seats} orang</small>
                      {live && !hasEnded(reg) && cancelButton(reg.id, `/api/events/${encodeURIComponent(reg.eventId)}/cancel`, 'Batal daftar')}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'shuttle' && user && (
            <div style={{ display: 'grid', gap: 14 }}>
              {shuttleReservations.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--muted)' }}>
                  Belum ada kursi shuttle yang dipesan.
                </div>
              ) : (
                shuttleReservations.map((sh) => (
                  <div key={sh.id} className="booking-list-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <div>
                        <strong style={{ color: 'var(--brand)', fontSize: 15 }}>{sh.passCode}</strong>
                        <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 700, color: 'var(--emerald-ink)' }}>
                          {sh.seats} kursi
                        </span>
                      </div>
                      <span className={`status-pill ${sh.status === 'cancelled' ? 'status-cancelled' : 'status-confirmed'}`}>
                        {sh.status === 'cancelled' ? <Ban size={11} /> : <CheckCircle2 size={11} />}
                        {sh.status === 'cancelled' ? 'Dibatalkan' : 'Terdaftar'}
                      </span>
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ink)' }}>
                      {sh.routeLabel}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                      <Clock size={12} style={{ display: 'inline', marginRight: 4 }} />
                      {formatDate(sh.date)} pukul <strong>{sh.departureTime} WIB</strong> · {sh.passengerName}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                        Titik Jemput: {sh.pickupPoint}
                      </span>
                      {sh.status !== 'cancelled' && sh.date >= wibDate() && cancelButton(sh.id, `/api/shuttle/${encodeURIComponent(sh.id)}/cancel`, 'Batalkan')}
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
                  Belum ada pengajuan acara, sewa gerai, atau minat resort.
                </div>
              ) : (
                inquiries.map((inq) => (
                  <div key={inq.id} className="booking-list-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <strong>{inq.propertyName}</strong>
                      <span className="status-pill status-confirmed">Tersimpan</span>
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
                        onClick={() => act(inq.id, `/api/inquiries/${encodeURIComponent(inq.id)}`, { method: 'DELETE' })}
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
