import React, { useState, useEffect, useCallback } from 'react';
import { X, Calendar, Trophy, Check, Sparkles, ExternalLink, Copy } from 'lucide-react';
import { auth, signInWithGoogle, getStandaloneUrl, isEmbeddedPreview } from '../firebase.js';
import { apiFetch } from '../lib/api.js';

function formatIDR(num) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(num || 0);
}

function getTodayIso() {
  return new Date().toISOString().slice(0, 10);
}

export default function PadelBookingModal({ user, memberProfile, onClose, onBooked }) {
  const [date, setDate] = useState(getTodayIso());
  const [courts, setCourts] = useState([]);
  const [activeCourtId, setActiveCourtId] = useState('court-1');
  const [selectedHour, setSelectedHour] = useState(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [playerName, setPlayerName] = useState(memberProfile?.name || user?.displayName || '');
  const [playerPhone, setPlayerPhone] = useState(memberProfile?.whatsapp || '');
  const [paymentChannel, setPaymentChannel] = useState('qris');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [popupFallback, setPopupFallback] = useState(false);
  const [confirmed, setConfirmed] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const loadSlots = useCallback(async (targetDate) => {
    setLoadingSlots(true);
    setErrorMsg('');
    try {
      const res = await apiFetch(`/api/padel/slots?date=${encodeURIComponent(targetDate)}`);
      setCourts(res.courts || []);
      setSelectedHour(null);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal memuat jadwal lapangan.');
    } finally {
      setLoadingSlots(false);
    }
  }, []);

  useEffect(() => {
    loadSlots(date);
  }, [date, loadSlots]);

  const activeCourt = courts.find((c) => c.id === activeCourtId) || courts[0];
  const selectedSlot = (activeCourt?.slots || []).find((s) => s.hour === selectedHour) || null;
  const isMember = Boolean(user || memberProfile?.active);
  const displayPrice = selectedSlot ? (isMember ? selectedSlot.memberPrice : selectedSlot.price) : 0;

  async function handleConfirm(e) {
    e.preventDefault();
    setErrorMsg('');
    setPopupFallback(false);
    if (!selectedSlot) {
      setErrorMsg('Pilih salah satu jam bermain yang tersedia.');
      return;
    }
    if (!playerName.trim() || !playerPhone.trim()) {
      setErrorMsg('Lengkapi nama pemain dan nomor WhatsApp aktif.');
      return;
    }
    setSubmitting(true);
    try {
      let currentUser = auth.currentUser;
      if (!currentUser) {
        try {
          currentUser = await signInWithGoogle();
          if (!currentUser) {
            setSubmitting(false);
            return;
          }
        } catch (authErr) {
          const code = authErr?.code || '';
          if (isEmbeddedPreview() || code === 'auth/popup-blocked' || code === 'auth/popup-closed-by-user') {
            setPopupFallback(true);
            setErrorMsg('Masuk 1-klik Google diperlukan untuk mengunci slot court. Buka di tab baru jika pop-up terblokir.');
          } else {
            setErrorMsg('Gagal masuk dengan Google.');
          }
          setSubmitting(false);
          return;
        }
      }

      const res = await apiFetch('/api/padel/bookings', {
        method: 'POST',
        requireAuth: true,
        body: {
          date,
          courtId: activeCourt.id,
          hour: selectedSlot.hour,
          playerName: playerName.trim(),
          playerPhone: playerPhone.trim(),
          paymentChannel
        }
      });
      setConfirmed(res);
      onBooked?.(res.booking, res.member);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal mengunci slot lapangan.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <h3>Booking Court · BPC Padel Padang</h3>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>
              Lt. 4 Grand Basko Hotel &amp; Mall · Indoor Full AC · Free 2 Dus Air &amp; Gym
            </div>
          </div>
          <button type="button" className="icon-close" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {errorMsg && (
            <div className="alert-box alert-error" role="alert">
              <div>{errorMsg}</div>
              {popupFallback && (
                <a href={getStandaloneUrl()} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm" style={{ marginTop: 10 }}>
                  <ExternalLink size={14} /> Buka di Tab Baru
                </a>
              )}
            </div>
          )}

          {confirmed ? (
            <div style={{ display: 'grid', gap: 16 }}>
              <div className="voucher-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--gold-bright)', fontWeight: 700 }}>
                      E-Ticket Resmi BPC Padel Padang
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <div className="voucher-code">{confirmed.booking.bookingCode}</div>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.24)' }}
                        onClick={() => {
                          navigator.clipboard?.writeText(confirmed.booking.bookingCode).catch(() => {});
                          setCopiedCode(true);
                          setTimeout(() => setCopiedCode(false), 2000);
                        }}
                      >
                        <Copy size={13} /> {copiedCode ? 'Tersalin!' : 'Salin'}
                      </button>
                    </div>
                  </div>
                  <span className="status-pill status-confirmed">
                    <Check size={12} /> Slot Terkunci
                  </span>
                </div>

                <div className="voucher-grid">
                  <div>
                    <span>Lapangan</span>
                    <strong>{confirmed.booking.courtName}</strong>
                  </div>
                  <div>
                    <span>Tanggal &amp; Jam</span>
                    <strong>{confirmed.booking.date} · {confirmed.booking.timeLabel} WIB</strong>
                  </div>
                  <div>
                    <span>Atas Nama</span>
                    <strong>{confirmed.booking.playerName} ({confirmed.booking.playerPhone})</strong>
                  </div>
                  <div>
                    <span>Total ({confirmed.booking.paymentChannelLabel})</span>
                    <strong className="tabular" style={{ color: 'var(--gold-bright)' }}>
                      {formatIDR(confirmed.booking.totalPrice)}
                    </strong>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <span style={{ fontSize: 13, color: 'var(--emerald-ink)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Sparkles size={14} /> +{confirmed.pointsEarned || 0} Poin Basko Privilege ditambahkan!
                </span>
                <button type="button" className="btn btn-primary" onClick={onClose}>
                  Selesai
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleConfirm} style={{ display: 'grid', gap: 16 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <div className="form-field" style={{ flex: '1 1 160px' }}>
                  <label htmlFor="padel-date"><Calendar size={12} style={{ display: 'inline', marginRight: 4 }} /> Tanggal Main</label>
                  <input
                    id="padel-date"
                    type="date"
                    min={getTodayIso()}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {(courts.length ? courts : [{ id: 'court-1', name: 'Court 1' }, { id: 'court-2', name: 'Court 2' }]).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`pill ${activeCourtId === c.id ? 'active' : ''}`}
                      onClick={() => {
                        setActiveCourtId(c.id);
                        setSelectedHour(null);
                      }}
                    >
                      <Trophy size={12} /> {c.id === 'court-1' ? 'Court 1 (AC)' : 'Court 2 (AC)'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
                  <strong style={{ fontSize: 13.5 }}>Pilih Jam Bermain (1 Sesi = 1 Jam)</strong>
                  <span style={{ fontSize: 12, color: 'var(--emerald-ink)', fontWeight: 700 }}>
                    {isMember ? 'Diskon Member -10% Aktif' : 'Member Basko Hemat 10%'}
                  </span>
                </div>
                {loadingSlots ? (
                  <div style={{ padding: 20, textAlign: 'center', fontSize: 13, color: 'var(--muted)' }}>
                    Mengecek slot kosong real-time...
                  </div>
                ) : (
                  <div className="padel-slot-grid tabular">
                    {(activeCourt?.slots || []).map((slot) => {
                      const active = selectedHour === slot.hour;
                      return (
                        <button
                          key={slot.hour}
                          type="button"
                          disabled={!slot.available}
                          className={`padel-slot-btn ${active ? 'selected' : ''} ${!slot.available ? 'booked' : ''}`}
                          onClick={() => setSelectedHour(slot.hour)}
                        >
                          <span className="padel-slot-time">{slot.timeLabel}</span>
                          <span className="padel-slot-price">
                            {slot.available
                              ? formatIDR(isMember ? slot.memberPrice : slot.price)
                              : 'Penuh'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="form-grid" style={{ marginBottom: 0 }}>
                <div className="form-field">
                  <label htmlFor="padel-name">Nama Pemain / Tim</label>
                  <input
                    id="padel-name"
                    type="text"
                    required
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder="Contoh: Raka & Tim"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="padel-phone">No. WhatsApp</label>
                  <input
                    id="padel-phone"
                    type="tel"
                    required
                    value={playerPhone}
                    onChange={(e) => setPlayerPhone(e.target.value)}
                    placeholder="0812-xxxx-xxxx"
                  />
                </div>
                <div className="form-field full">
                  <label htmlFor="padel-pay">Metode Pembayaran</label>
                  <select id="padel-pay" value={paymentChannel} onChange={(e) => setPaymentChannel(e.target.value)}>
                    <option value="qris">QRIS Instant (Xendit / Duitku Ready)</option>
                    <option value="va_bca">BCA Virtual Account</option>
                    <option value="pay_at_hotel">Bayar di Counter BPC Lt. 4</option>
                  </select>
                </div>
              </div>

              {selectedSlot && (
                <div className="price-box tabular" style={{ marginTop: 0 }}>
                  <div className="price-row total" style={{ borderTop: 'none', paddingTop: 0, marginTop: 0 }}>
                    <span>{activeCourt?.id === 'court-1' ? 'Court 1' : 'Court 2'} · {selectedSlot.timeLabel} WIB</span>
                    <span>{formatIDR(displayPrice)}</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                    Termasuk 2 dus air mineral + akses gym Grand Basko Hotel · +{Math.floor(displayPrice / 10000)} poin Basko Privilege
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="btn btn-outline" onClick={onClose}>
                  Batal
                </button>
                <button type="submit" className="btn btn-gold btn-lg" disabled={submitting || !selectedSlot}>
                  {submitting ? 'Mengunci Slot...' : user ? 'Kunci Slot Court Sekarang' : 'Masuk Google & Kunci Slot'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
