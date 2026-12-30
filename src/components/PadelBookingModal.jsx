import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  X,
  Calendar,
  Trophy,
  Check,
  Sparkles,
  ExternalLink,
  Copy,
  Users,
  MessageCircle,
  Clock,
  Wind,
  Bus,
  Plus,
  Minus,
  Bell
} from 'lucide-react';
import { auth, signInWithGoogle, getStandaloneUrl, isEmbeddedPreview } from '../firebase.js';
import { apiFetch } from '../lib/api.js';
import QrBadge from './QrBadge.jsx';

const DEFAULT_PADEL_ADDONS = [
  { id: 'racket', label: 'Sewa Raket Padel Pro', unitLabel: 'raket', price: 45000, maxQty: 4 },
  { id: 'balls', label: 'Tabung Bola Padel Baru (3 Bola)', unitLabel: 'tabung', price: 85000, maxQty: 3 },
  { id: 'coach', label: 'Coach / Sparring Partner (1 Jam)', unitLabel: 'sesi', price: 180000, maxQty: 1 }
];

const TIME_FILTERS = [
  { id: 'all', label: 'Semua Jam' },
  { id: 'morning', label: 'Pagi (06–11)' },
  { id: 'midday', label: 'Siang (12–15)' },
  { id: 'prime', label: 'Prime Malam (16–22)' }
];

const DAY_NAMES_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTH_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function formatIDR(num) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(num || 0);
}

function getTodayIso(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function buildNextSevenDays() {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const iso = d.toISOString().slice(0, 10);
    return {
      iso,
      topLabel: i === 0 ? 'Hari Ini' : i === 1 ? 'Besok' : DAY_NAMES_ID[d.getDay()],
      dayNum: d.getDate(),
      monthLabel: MONTH_SHORT_ID[d.getMonth()]
    };
  });
}

function formatSelectedTimeRange(hours) {
  if (!hours.length) return '';
  const sorted = [...hours].sort((a, b) => a - b);
  const contiguous = sorted.every((h, idx) => idx === 0 || h === sorted[idx - 1] + 1);
  if (contiguous) {
    return `${String(sorted[0]).padStart(2, '0')}:00–${String(sorted[sorted.length - 1] + 1).padStart(2, '0')}:00 WIB`;
  }
  return `${sorted.map((h) => `${String(h).padStart(2, '0')}:00`).join(', ')} WIB`;
}

export default function PadelBookingModal({ user, memberProfile, onClose, onBooked }) {
  const sevenDays = useMemo(() => buildNextSevenDays(), []);
  const [step, setStep] = useState(1); // 1: Schedule & Add-ons (Courtside), 2: Player & Pay, 3: E-Ticket
  const [date, setDate] = useState(sevenDays[0].iso);
  const [courts, setCourts] = useState([]);
  const [addonsCatalog, setAddonsCatalog] = useState(DEFAULT_PADEL_ADDONS);
  const [activeCourtId, setActiveCourtId] = useState('court-1');
  const [timeFilter, setTimeFilter] = useState('all');
  const [selectedHours, setSelectedHours] = useState([]);
  const [addonQty, setAddonQty] = useState({ racket: 0, balls: 0, coach: 0 });
  const [showSplit4, setShowSplit4] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [playerName, setPlayerName] = useState(memberProfile?.name || user?.displayName || '');
  const [playerPhone, setPlayerPhone] = useState(memberProfile?.whatsapp || '');
  const [notes, setNotes] = useState('');
  const [paymentChannel, setPaymentChannel] = useState('qris');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [popupFallback, setPopupFallback] = useState(false);
  const [confirmed, setConfirmed] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [waitlistSlot, setWaitlistSlot] = useState(null);
  const [waitlistPhone, setWaitlistPhone] = useState(memberProfile?.whatsapp || '');
  const [waitlistMsg, setWaitlistMsg] = useState('');
  const [waitlistBusy, setWaitlistBusy] = useState(false);

  const loadSlots = useCallback(async (targetDate) => {
    setLoadingSlots(true);
    setErrorMsg('');
    try {
      const res = await apiFetch(`/api/padel/slots?date=${encodeURIComponent(targetDate)}`);
      setCourts(res.courts || []);
      if (Array.isArray(res.addons) && res.addons.length) {
        setAddonsCatalog(res.addons);
      }
      setSelectedHours([]);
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
  const isMember = Boolean(user || memberProfile?.active);

  const filteredSlots = useMemo(() => {
    const all = activeCourt?.slots || [];
    if (timeFilter === 'morning') return all.filter((s) => s.hour >= 6 && s.hour < 12);
    if (timeFilter === 'midday') return all.filter((s) => s.hour >= 12 && s.hour < 16);
    if (timeFilter === 'prime') return all.filter((s) => s.hour >= 16);
    return all;
  }, [activeCourt, timeFilter]);

  function toggleHourSlot(hour) {
    setErrorMsg('');
    setSelectedHours((prev) => {
      if (prev.includes(hour)) {
        return prev.filter((h) => h !== hour);
      }
      if (prev.length >= 4) {
        setErrorMsg('Maksimal 4 jam per transaksi booking (gaya keranjang Courtside).');
        return prev;
      }
      return [...prev, hour].sort((a, b) => a - b);
    });
  }

  function updateAddon(id, delta, maxQty) {
    setAddonQty((prev) => {
      const next = Math.max(0, Math.min(maxQty, (prev[id] || 0) + delta));
      return { ...prev, [id]: next };
    });
  }

  const quote = useMemo(() => {
    const slots = activeCourt?.slots || [];
    let courtSubtotal = 0;
    for (const h of selectedHours) {
      const found = slots.find((s) => s.hour === h);
      if (found) courtSubtotal += found.price;
    }
    const memberDiscount = isMember ? Math.round(courtSubtotal * 0.1) : 0;
    const addonsTotal = addonsCatalog.reduce(
      (sum, item) => sum + (addonQty[item.id] || 0) * item.price,
      0
    );
    const totalPrice = Math.max(0, courtSubtotal - memberDiscount + addonsTotal);
    const perPlayer4 = Math.ceil(totalPrice / 4);
    const estPoints = Math.floor(totalPrice / 10000);
    return { courtSubtotal, memberDiscount, addonsTotal, totalPrice, perPlayer4, estPoints };
  }, [activeCourt, selectedHours, isMember, addonsCatalog, addonQty]);

  async function handleJoinWaitlist(e) {
    e.preventDefault();
    if (!waitlistSlot) return;
    setErrorMsg('');
    setWaitlistMsg('');
    setWaitlistBusy(true);
    try {
      let currentUser = auth.currentUser;
      if (!currentUser) {
        currentUser = await signInWithGoogle();
        if (!currentUser) {
          setWaitlistBusy(false);
          return;
        }
      }
      await apiFetch('/api/padel/waitlist', {
        method: 'POST',
        requireAuth: true,
        body: {
          date,
          courtId: activeCourt.id,
          hour: waitlistSlot.hour,
          playerName: playerName.trim() || currentUser.displayName || 'Pemain Basko',
          playerPhone: waitlistPhone.trim() || playerPhone.trim()
        }
      });
      setWaitlistMsg(`Notifikasi aktif! Staf BPC akan menghubungi WhatsApp Anda jika ${waitlistSlot.timeLabel} WIB kosong.`);
      setWaitlistSlot(null);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal mendaftar antrean slot.');
    } finally {
      setWaitlistBusy(false);
    }
  }

  async function handleConfirm(e) {
    e.preventDefault();
    setErrorMsg('');
    setPopupFallback(false);
    if (selectedHours.length === 0) {
      setErrorMsg('Pilih minimal 1 jam bermain yang tersedia.');
      return;
    }
    if (!playerName.trim() || !playerPhone.trim()) {
      setErrorMsg('Lengkapi nama pemain/tim dan nomor WhatsApp aktif.');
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
          hour: selectedHours[0],
          hours: selectedHours,
          addons: addonQty,
          playerName: playerName.trim(),
          playerPhone: playerPhone.trim(),
          paymentChannel,
          notes: notes.trim()
        }
      });
      setConfirmed(res);
      setStep(3);
      onBooked?.(res.booking, res.member);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal mengunci slot lapangan.');
    } finally {
      setSubmitting(false);
    }
  }

  const inviteFriendsWaUrl = useMemo(() => {
    if (!confirmed?.booking) return '#';
    const b = confirmed.booking;
    const per4 = b.perPlayer4 || Math.ceil((b.totalPrice || 0) / 4);
    const msg = [
      `🎾 *Ayo Main Padel di BPC Padang!*`,
      `Kode Booking: *${b.bookingCode}*`,
      `Lapangan: ${b.courtName}`,
      `Jadwal: ${b.date} · ${b.timeLabel} WIB (${b.durationHours || 1} Jam)`,
      `Lokasi: Lt. 4 Grand Basko Hotel & Mall, Padang (Indoor Full AC)`,
      `Estimasi Patungan (4 Orang): *${formatIDR(per4)} / orang*`,
      `Sudah termasuk 2 dus air mineral + akses gym + Free Shuttle ke Basko City Mall!`
    ].join('\n');
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }, [confirmed]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card booking-modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <h3>Booking Court · BPC Padel Padang</h3>
            <div style={{ fontSize: 12.5, color: 'var(--muted)', display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 2 }}>
              <span><Wind size={12} style={{ display: 'inline', verticalAlign: 'middle' }} /> Lt. 4 Indoor Full AC</span>
              <span>· Free 2 Dus Air &amp; Gym</span>
              <span>· <Bus size={12} style={{ display: 'inline', verticalAlign: 'middle' }} /> Free Shuttle ke BCM</span>
            </div>
          </div>
          <button type="button" className="icon-close" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="step-indicator">
            <div className={`step-pill ${step === 1 ? 'active' : step > 1 ? 'done' : ''}`}>1. Jadwal &amp; Court</div>
            <div className={`step-pill ${step === 2 ? 'active' : step > 2 ? 'done' : ''}`}>2. Pemain &amp; Bayar</div>
            <div className={`step-pill ${step === 3 ? 'active' : ''}`}>3. E-Ticket &amp; Undang</div>
          </div>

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

          {waitlistMsg && (
            <div className="alert-box" style={{ background: '#ecfdf5', borderColor: '#a7f3d0', color: '#065f46', marginBottom: 12 }}>
              <Bell size={14} style={{ display: 'inline', marginRight: 6, verticalAlign: 'text-bottom' }} />
              {waitlistMsg}
            </div>
          )}

          {/* STEP 1: COURTSIDE-STYLE DATE STRIP, MULTI-SLOT CART & EQUIPMENT ADD-ONS */}
          {step === 1 && (
            <div style={{ display: 'grid', gap: 16 }}>
              {/* 7-Day Horizontal Quick Date Strip (Courtside UX) */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 13.5 }}>Pilih Tanggal Bermain</strong>
                  <label style={{ fontSize: 12, color: 'var(--brand)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Calendar size={12} />
                    <input
                      type="date"
                      aria-label="Pilih tanggal kalender"
                      min={getTodayIso(0)}
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      style={{ border: '1px solid var(--border-strong)', borderRadius: 8, padding: '3px 8px', fontSize: 12, fontWeight: 700 }}
                    />
                  </label>
                </div>

                <div className="courtside-date-strip" role="listbox" aria-label="Pilih cepat 7 hari ke depan">
                  {sevenDays.map((d) => (
                    <button
                      key={d.iso}
                      type="button"
                      className={`courtside-date-pill ${date === d.iso ? 'active' : ''}`}
                      onClick={() => setDate(d.iso)}
                    >
                      <span className="courtside-date-top">{d.topLabel}</span>
                      <strong className="courtside-date-num tabular">{d.dayNum}</strong>
                      <span className="courtside-date-mon">{d.monthLabel}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Court Selector Cards with Live Open Slot Counter */}
              <div className="courtside-court-grid">
                {(courts.length ? courts : [
                  { id: 'court-1', name: 'Court 1 · Panoramic Indoor Full AC', slots: [] },
                  { id: 'court-2', name: 'Court 2 · Panoramic Indoor Full AC', slots: [] }
                ]).map((c) => {
                  const openCount = (c.slots || []).filter((s) => s.available).length;
                  const active = activeCourtId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`courtside-court-card ${active ? 'active' : ''}`}
                      onClick={() => {
                        setActiveCourtId(c.id);
                        setSelectedHours([]);
                        setWaitlistSlot(null);
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <strong style={{ fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <Trophy size={13} /> {c.id === 'court-1' ? 'Court BPC 1' : 'Court BPC 2'}
                        </strong>
                        <span className="courtside-avail-badge tabular">{openCount} slot kosong</span>
                      </div>
                      <span style={{ fontSize: 11.5, color: active ? 'rgba(255,255,255,0.82)' : 'var(--muted)' }}>
                        Panoramic Glass · Indoor Full AC · Pro WPT Turf
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Time Period Filter + Multi-Slot Grid */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <strong style={{ fontSize: 13.5 }}>Tap Jam Bermain (Bisa Pilih 1–4 Jam Sekaligus)</strong>
                    <div style={{ fontSize: 11.5, color: 'var(--emerald-ink)', fontWeight: 700 }}>
                      {isMember ? 'Diskon Member Basko -10% Aktif Otomatis' : 'Login Member Basko otomatis hemat 10%'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {TIME_FILTERS.map((tf) => (
                      <button
                        key={tf.id}
                        type="button"
                        className={`pill ${timeFilter === tf.id ? 'active' : ''}`}
                        style={{ padding: '5px 10px', fontSize: 11.5 }}
                        onClick={() => setTimeFilter(tf.id)}
                      >
                        {tf.label}
                      </button>
                    ))}
                  </div>
                </div>

                {loadingSlots ? (
                  <div style={{ padding: 20, textAlign: 'center', fontSize: 13, color: 'var(--muted)' }}>
                    Mengecek ketersediaan court real-time...
                  </div>
                ) : (
                  <div className="padel-slot-grid tabular">
                    {filteredSlots.map((slot) => {
                      const active = selectedHours.includes(slot.hour);
                      const isPrime = slot.hour >= 16;
                      return (
                        <button
                          key={slot.hour}
                          type="button"
                          className={`padel-slot-btn ${active ? 'selected' : ''} ${!slot.available ? 'booked' : ''}`}
                          onClick={() => {
                            if (slot.available) {
                              setWaitlistSlot(null);
                              toggleHourSlot(slot.hour);
                            } else {
                              setWaitlistSlot(slot);
                            }
                          }}
                          title={slot.available ? 'Tap untuk pilih jam ini' : 'Terisi — tap untuk aktifkan notifikasi waitlist'}
                        >
                          <span className="padel-slot-time">
                            {slot.timeLabel}
                            {isPrime && slot.available && !active && <em className="padel-prime-dot" title="Prime Night">★</em>}
                          </span>
                          <span className="padel-slot-price">
                            {slot.available ? (
                              formatIDR(isMember ? slot.memberPrice : slot.price)
                            ) : (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                <Bell size={10} /> Waitlist
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {waitlistSlot && (
                  <form className="padel-waitlist-bar" onSubmit={handleJoinWaitlist}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink)' }}>
                      <Bell size={13} style={{ display: 'inline', marginRight: 5, color: 'var(--gold)' }} />
                      Slot {waitlistSlot.timeLabel} WIB penuh — kabari saya via WhatsApp jika ada yang batal:
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                      <input
                        type="tel"
                        required
                        placeholder="No. WhatsApp (0812-xxxx-xxxx)"
                        value={waitlistPhone}
                        onChange={(e) => setWaitlistPhone(e.target.value)}
                        style={{ flex: '1 1 180px', border: '1px solid var(--border-strong)', borderRadius: 9, padding: '7px 10px', fontSize: 13 }}
                      />
                      <button type="submit" className="btn btn-primary btn-sm" disabled={waitlistBusy}>
                        {waitlistBusy ? 'Menyimpan...' : 'Aktifkan Bel Waitlist'}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Courtside Equipment Rental & Coaching Add-ons */}
              <div className="courtside-addons-box">
                <strong style={{ fontSize: 13.5, display: 'block', marginBottom: 8 }}>
                  Perlengkapan &amp; Coach (Opsional · Ambil di Counter BPC Lt. 4)
                </strong>
                <div style={{ display: 'grid', gap: 8 }}>
                  {addonsCatalog.map((item) => {
                    const qty = addonQty[item.id] || 0;
                    return (
                      <div key={item.id} className="courtside-addon-row">
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>{item.label}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--muted)' }} className="tabular">
                            {formatIDR(item.price)} / {item.unitLabel}
                          </div>
                        </div>
                        <div className="stepper-controls">
                          <button
                            type="button"
                            aria-label={`Kurangi ${item.label}`}
                            disabled={qty <= 0}
                            onClick={() => updateAddon(item.id, -1, item.maxQty)}
                          >
                            <Minus size={13} />
                          </button>
                          <strong className="tabular" style={{ minWidth: 20, textAlign: 'center' }}>{qty}</strong>
                          <button
                            type="button"
                            aria-label={`Tambah ${item.label}`}
                            disabled={qty >= item.maxQty}
                            onClick={() => updateAddon(item.id, 1, item.maxQty)}
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Live Cart Summary + Split Bill 4 Players (Signature Courtside Feature) */}
              {selectedHours.length > 0 && (
                <div className="price-box tabular" style={{ marginTop: 0 }}>
                  <div className="price-row">
                    <span>
                      {activeCourt?.id === 'court-1' ? 'Court BPC 1' : 'Court BPC 2'} · {formatSelectedTimeRange(selectedHours)} ({selectedHours.length} Jam)
                    </span>
                    <strong>{formatIDR(quote.courtSubtotal)}</strong>
                  </div>
                  {quote.memberDiscount > 0 && (
                    <div className="price-row" style={{ color: 'var(--emerald-ink)' }}>
                      <span>Diskon Member Basko Privilege (-10%)</span>
                      <strong>-{formatIDR(quote.memberDiscount)}</strong>
                    </div>
                  )}
                  {quote.addonsTotal > 0 && (
                    <div className="price-row">
                      <span>Sewa Perlengkapan / Coach</span>
                      <strong>+{formatIDR(quote.addonsTotal)}</strong>
                    </div>
                  )}
                  <div className="price-row total">
                    <span>Total Booking</span>
                    <span>{formatIDR(quote.totalPrice)}</span>
                  </div>

                  <div className="courtside-split-bar">
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={showSplit4}
                        onChange={(e) => setShowSplit4(e.target.checked)}
                        style={{ accentColor: 'var(--gold)' }}
                      />
                      <Users size={13} /> Patungan 4 Pemain
                    </label>
                    {showSplit4 && (
                      <strong style={{ fontSize: 13, color: 'var(--brand)' }}>
                        ≈ {formatIDR(quote.perPlayer4)} / orang
                      </strong>
                    )}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                  {selectedHours.length
                    ? `Siap kunci ${selectedHours.length} jam · +${quote.estPoints} poin Basko Privilege`
                    : 'Pilih minimal 1 jam bermain di atas'}
                </span>
                <button
                  type="button"
                  className="btn btn-gold btn-lg"
                  disabled={selectedHours.length === 0}
                  onClick={() => setStep(2)}
                >
                  Lanjut ke Pembayaran ({selectedHours.length} Jam)
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: PLAYER DETAILS & PAYMENT */}
          {step === 2 && (
            <form onSubmit={handleConfirm} style={{ display: 'grid', gap: 16 }}>
              <div className="alert-box alert-info" style={{ marginBottom: 0 }}>
                <strong>Ringkasan Slot:</strong> {activeCourt?.id === 'court-1' ? 'Court BPC 1' : 'Court BPC 2'} · {date} ·{' '}
                <strong>{formatSelectedTimeRange(selectedHours)}</strong> ({selectedHours.length} Jam) —{' '}
                <strong>{formatIDR(quote.totalPrice)}</strong> ({formatIDR(quote.perPlayer4)}/orang)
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
                    placeholder="Contoh: Raka & Tim Padang"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="padel-phone">No. WhatsApp Aktif</label>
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
                  <label htmlFor="padel-pay">Metode Pembayaran (Instan)</label>
                  <select id="padel-pay" value={paymentChannel} onChange={(e) => setPaymentChannel(e.target.value)}>
                    <option value="qris">QRIS Instant (GoPay, OVO, DANA, m-Banking)</option>
                    <option value="va_bca">BCA Virtual Account</option>
                    <option value="va_mandiri">Mandiri Virtual Account</option>
                    <option value="pay_at_hotel">Bayar di Counter BPC Lt. 4 (Tanpa DP)</option>
                  </select>
                </div>
                <div className="form-field full">
                  <label htmlFor="padel-notes">Catatan / Nama Teman Main (Opsional)</label>
                  <input
                    id="padel-notes"
                    type="text"
                    maxLength={250}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Contoh: 4 pemain, butuh Free Shuttle ke Basko City Mall setelah main"
                  />
                </div>
              </div>

              <div className="price-box tabular" style={{ marginTop: 0 }}>
                <div className="price-row total" style={{ borderTop: 'none', paddingTop: 0, marginTop: 0 }}>
                  <span>Total ({selectedHours.length} Jam + Add-ons)</span>
                  <span>{formatIDR(quote.totalPrice)}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--emerald-ink)', fontWeight: 700, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                  <span>Patungan 4 Pemain: {formatIDR(quote.perPlayer4)}/org</span>
                  <span>+{quote.estPoints} poin Basko Privilege</span>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-outline" onClick={() => setStep(1)}>
                  Ubah Jam / Court
                </button>
                <button type="submit" className="btn btn-gold btn-lg" disabled={submitting}>
                  {submitting ? 'Mengunci Slot...' : user ? 'Kunci Slot Court Sekarang' : 'Masuk Google & Kunci Slot'}
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: E-TICKET + QR BADGE + INVITE FRIENDS VIA WHATSAPP */}
          {step === 3 && confirmed && (
            <div style={{ display: 'grid', gap: 16 }}>
              <div className="voucher-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                    <QrBadge value={confirmed.booking.bookingCode} size={74} label={`QR E-Ticket ${confirmed.booking.bookingCode}`} />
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
                  </div>
                  <span className="status-pill status-confirmed">
                    <Check size={12} /> {confirmed.booking.durationHours || 1} Jam Terkunci
                  </span>
                </div>

                <div className="voucher-grid">
                  <div>
                    <span>Lapangan</span>
                    <strong>{confirmed.booking.courtName}</strong>
                  </div>
                  <div>
                    <span>Tanggal &amp; Jam</span>
                    <strong>
                      <Clock size={12} style={{ display: 'inline', marginRight: 4 }} />
                      {confirmed.booking.date} · {confirmed.booking.timeLabel} WIB
                    </strong>
                  </div>
                  <div>
                    <span>Atas Nama</span>
                    <strong>{confirmed.booking.playerName} ({confirmed.booking.playerPhone})</strong>
                  </div>
                  <div>
                    <span>Total · Patungan 4 Org</span>
                    <strong className="tabular" style={{ color: 'var(--gold-bright)' }}>
                      {formatIDR(confirmed.booking.totalPrice)} ({formatIDR(confirmed.booking.perPlayer4 || Math.ceil(confirmed.booking.totalPrice / 4))}/org)
                    </strong>
                  </div>
                </div>

                {Array.isArray(confirmed.booking.addons) && confirmed.booking.addons.length > 0 && (
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.14)', fontSize: 12.5, color: 'rgba(255,255,255,0.88)' }}>
                    <strong>Perlengkapan:</strong>{' '}
                    {confirmed.booking.addons.map((a) => `${a.qty}× ${a.label}`).join(' · ')}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <span style={{ fontSize: 13, color: 'var(--emerald-ink)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Sparkles size={14} /> +{confirmed.pointsEarned || 0} Poin Basko Privilege masuk!
                </span>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <a
                    href={inviteFriendsWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-gold btn-sm"
                  >
                    <MessageCircle size={14} /> Ajak Teman via WhatsApp
                  </a>
                  <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
                    Selesai
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
