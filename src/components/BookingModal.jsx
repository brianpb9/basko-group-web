import React, { useState, useMemo } from 'react';
import {
  X,
  Check,
  ShieldCheck,
  Calendar,
  Users,
  Sparkles,
  ExternalLink,
  Copy,
  QrCode,
  Building2,
  CreditCard,
  Wallet,
  MessageCircle,
  Printer,
  MapPin,
  Clock,
  CheckCircle2,
  Bus
} from 'lucide-react';
import {
  auth,
  signInWithGoogle,
  getStandaloneUrl,
  isEmbeddedPreview
} from '../firebase.js';
import { BOOKING_ADDONS } from '../data/seedData.js';
import { apiFetch } from '../lib/api.js';
import {
  formatPaymentBadge,
  getPropertyMapsUrl,
  buildWhatsAppVoucherUrl,
  downloadBookingCalendarIcs
} from '../lib/voucherUtils.js';
import QrBadge from './QrBadge.jsx';

const RATE_PLANS = [
  { id: 'room_only', label: 'Room Only · Tarif Fleksibel', desc: 'Pembatalan gratis hingga H-1 check-in · Tanpa DP hari ini', badge: 'Batal Gratis H-1', key: 'basePrice' },
  { id: 'member_rate', label: 'Basko Privilege Member (-12%)', desc: 'Tarif khusus member + prioritas late check-out s.d. 14:00 WIB', badge: 'Hemat 12%', key: 'memberPrice' },
  { id: 'breakfast', label: 'Termasuk Sarapan Bajamba', desc: 'Sarapan prasmanan 2 tamu + akses kolam & gym + Free Shuttle BCM', badge: 'Terpopuler', key: 'breakfastPrice' },
  { id: 'stay_shop', label: 'Paket Stay & Shop Basko Mall', desc: 'Sarapan 2 tamu + voucher belanja & kuliner Basko Mall + Free Shuttle BCM', badge: 'Best Value', key: 'stayShopPrice' }
];

const QUICK_SPECIAL_REQUESTS = [
  'Bebas Asap Rokok',
  'Lantai Tinggi',
  'Ranjang King',
  'Ranjang Twin',
  'Check-in Awal',
  'Pesan Kursi Free Shuttle ke Basko City Mall'
];

const PAYMENT_OPTIONS = [
  {
    id: 'qris',
    label: 'QRIS Instant',
    sub: 'GoPay, OVO, DANA, ShopeePay, m-Banking',
    badge: 'Paling Cepat',
    bookingMethod: 'virtual_account',
    icon: 'qris'
  },
  {
    id: 'va_bca',
    label: 'BCA Virtual Account',
    sub: 'Verifikasi otomatis via m-BCA / KlikBCA',
    badge: 'Populer',
    bookingMethod: 'virtual_account',
    icon: 'bank'
  },
  {
    id: 'va_mandiri',
    label: 'Mandiri Virtual Account',
    sub: "Verifikasi otomatis via Livin' Mandiri",
    badge: null,
    bookingMethod: 'virtual_account',
    icon: 'bank'
  },
  {
    id: 'va_bni',
    label: 'BNI Virtual Account',
    sub: 'Verifikasi otomatis via wondr / BNI Mobile',
    badge: null,
    bookingMethod: 'virtual_account',
    icon: 'bank'
  },
  {
    id: 'va_bri',
    label: 'BRI Virtual Account',
    sub: 'Verifikasi otomatis via BRImo',
    badge: null,
    bookingMethod: 'virtual_account',
    icon: 'bank'
  },
  {
    id: 'ewallet_dana',
    label: 'E-Wallet (DANA / OVO)',
    sub: 'Bayar langsung dari aplikasi dompet digital',
    badge: null,
    bookingMethod: 'virtual_account',
    icon: 'wallet'
  },
  {
    id: 'credit_card',
    label: 'Kartu Kredit / Debit',
    sub: 'Visa, Mastercard, JCB · 3D Secure',
    badge: null,
    bookingMethod: 'credit_card',
    icon: 'card'
  },
  {
    id: 'pay_at_hotel',
    label: 'Bayar di Hotel (Check-In)',
    sub: 'Tanpa DP hari ini · Batal gratis H-1',
    badge: 'Fleksibel',
    bookingMethod: 'pay_at_hotel',
    icon: 'hotel'
  }
];

function formatIDR(num) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(num || 0);
}

function renderChannelIcon(icon) {
  if (icon === 'qris') return <QrCode size={16} />;
  if (icon === 'wallet') return <Wallet size={16} />;
  if (icon === 'card') return <CreditCard size={16} />;
  if (icon === 'hotel') return <ShieldCheck size={16} />;
  return <Building2 size={16} />;
}

export default function BookingModal({
  room,
  initialRatePlan,
  searchParams,
  nights,
  user,
  memberProfile,
  onClose,
  onBookingCreated,
  onUpdateSearchParams
}) {
  const [step, setStep] = useState(1);
  const [ratePlan, setRatePlan] = useState(initialRatePlan || 'breakfast');
  const [selectedAddons, setSelectedAddons] = useState([]);
  const [guestName, setGuestName] = useState(memberProfile?.name || user?.displayName || '');
  const [guestEmail, setGuestEmail] = useState(memberProfile?.email || user?.email || '');
  const [guestPhone, setGuestPhone] = useState(memberProfile?.whatsapp || '');
  const [specialRequest, setSpecialRequest] = useState('');
  const [paymentChannel, setPaymentChannel] = useState('qris');
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [promoError, setPromoError] = useState('');
  const [promoBusy, setPromoBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [simulatingPay, setSimulatingPay] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [popupFallback, setPopupFallback] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState(null);
  const [paymentInfo, setPaymentInfo] = useState(null);
  const [earnedPoints, setEarnedPoints] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedVa, setCopiedVa] = useState(false);

  const selectedPlanObj = RATE_PLANS.find((r) => r.id === ratePlan) || RATE_PLANS[0];
  const selectedChannelObj = PAYMENT_OPTIONS.find((p) => p.id === paymentChannel) || PAYMENT_OPTIONS[0];
  const nightlyRate = Math.round(Number(room[selectedPlanObj.key] || room.basePrice));

  const pricing = useMemo(() => {
    const roomSubtotal = Math.round(nightlyRate * nights * searchParams.roomsCount);
    const addonsTotal = selectedAddons.reduce((acc, id) => {
      const found = BOOKING_ADDONS.find((a) => a.id === id);
      return acc + (found ? Math.round(found.price) : 0);
    }, 0);
    let promoDiscount = 0;
    if (appliedPromo?.promo && nights >= (appliedPromo.promo.minNights || 1)) {
      const raw =
        appliedPromo.promo.type === 'percent'
          ? Math.round((roomSubtotal * appliedPromo.promo.value) / 100)
          : Math.trunc(appliedPromo.promo.value);
      promoDiscount = Math.min(raw, appliedPromo.promo.maxDiscount || raw, Math.max(0, roomSubtotal - 50000));
    }
    const subtotal = Math.max(50000, Math.round(roomSubtotal + addonsTotal - promoDiscount));
    const discount =
      ratePlan === 'member_rate'
        ? Math.round(Math.round(Number(room.basePrice)) * nights * searchParams.roomsCount * 0.12)
        : 0;
    const taxAndService = Math.round(subtotal * 0.11);
    const totalPrice = subtotal + taxAndService;
    const estPoints = Math.floor(totalPrice / 10000);
    return { roomSubtotal, addonsTotal, promoDiscount, subtotal, discount, taxAndService, totalPrice, estPoints };
  }, [nightlyRate, nights, searchParams.roomsCount, selectedAddons, ratePlan, room.basePrice, appliedPromo]);

  function toggleQuickRequest(label) {
    setSpecialRequest((prev) => {
      const parts = prev
        .split(' · ')
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.includes(label)) {
        return parts.filter((s) => s !== label).join(' · ');
      }
      return [...parts, label].join(' · ');
    });
  }

  async function handleApplyPromo(codeArg) {
    const codeToTry = String(codeArg ?? promoInput).trim().toUpperCase();
    setPromoError('');
    if (!codeToTry) {
      setAppliedPromo(null);
      return;
    }
    setPromoInput(codeToTry);
    setPromoBusy(true);
    try {
      const roomSubtotal = Math.round(nightlyRate * nights * searchParams.roomsCount);
      const res = await apiFetch('/api/promo/validate', {
        method: 'POST',
        body: { code: codeToTry, roomSubtotal, nights }
      });
      setAppliedPromo(res);
    } catch (err) {
      setAppliedPromo(null);
      setPromoError(err?.message || 'Kode promo tidak valid.');
    } finally {
      setPromoBusy(false);
    }
  }

  function toggleAddon(id) {
    setSelectedAddons((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function handleCopyCode() {
    if (!confirmedBooking?.bookingCode) return;
    navigator.clipboard?.writeText(confirmedBooking.bookingCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  }

  function handleCopyVa() {
    const val = paymentInfo?.vaNumber || paymentInfo?.reference;
    if (!val) return;
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedVa(true);
    setTimeout(() => setCopiedVa(false), 2000);
  }

  async function handleSimulatePaid() {
    if (!confirmedBooking?.id) return;
    setErrorMsg('');
    setSimulatingPay(true);
    try {
      const res = await apiFetch(`/api/payments/${encodeURIComponent(confirmedBooking.id)}/simulate-paid`, {
        method: 'POST',
        requireAuth: true
      });
      if (res?.payment) {
        setPaymentInfo(res.payment);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal memproses konfirmasi pembayaran.');
    } finally {
      setSimulatingPay(false);
    }
  }

  async function handleConfirmBooking(e) {
    e.preventDefault();
    setErrorMsg('');
    setPopupFallback(false);

    if (!guestName.trim() || !guestEmail.trim() || !guestPhone.trim()) {
      setErrorMsg('Mohon lengkapi nama lengkap, email, dan nomor WhatsApp aktif.');
      return;
    }

    if (searchParams.checkOut <= searchParams.checkIn) {
      setErrorMsg('Tanggal check-out harus setelah tanggal check-in.');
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
          if (
            isEmbeddedPreview() ||
            code === 'auth/popup-blocked' ||
            code === 'auth/popup-closed-by-user' ||
            code === 'auth/cancelled-popup-request' ||
            code === 'auth/unauthorized-domain'
          ) {
            setPopupFallback(true);
            setErrorMsg('Login Google 1-klik diperlukan agar E-Voucher & poin Anda tersimpan aman. Jika pop-up terblokir, buka di tab baru.');
          } else {
            setErrorMsg('Gagal masuk dengan Google. Silakan coba lagi.');
          }
          setSubmitting(false);
          return;
        }
      }

      const res = await apiFetch('/api/bookings', {
        method: 'POST',
        requireAuth: true,
        body: {
          roomId: room.id,
          ratePlan,
          checkIn: searchParams.checkIn,
          checkOut: searchParams.checkOut,
          roomsCount: Math.trunc(searchParams.roomsCount),
          adults: Math.trunc(searchParams.adults),
          children: Math.trunc(searchParams.children),
          addons: selectedAddons,
          promoCode: appliedPromo?.promo?.code || '',
          guestName: guestName.trim(),
          guestEmail: guestEmail.trim(),
          guestPhone: guestPhone.trim(),
          specialRequest: specialRequest.trim(),
          paymentMethod: selectedChannelObj.bookingMethod,
          paymentChannel: selectedChannelObj.id
        }
      });

      setConfirmedBooking(res.booking);
      setPaymentInfo(res.payment || null);
      setEarnedPoints(res.pointsEarned || pricing.estPoints);
      setStep(3);
      onBookingCreated?.(res.booking, res.member, res.payment);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menyimpan reservasi. Silakan coba lagi.');
    } finally {
      setSubmitting(false);
    }
  }

  const payBadge = formatPaymentBadge(paymentInfo, confirmedBooking?.paymentMethod);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card booking-modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <h3>Reservasi · {room.name}</h3>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>
              {room.propertyName} · {searchParams.checkIn} s/d {searchParams.checkOut} ({nights} malam)
            </div>
          </div>
          <button type="button" className="icon-close" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="step-indicator">
            <div className={`step-pill ${step === 1 ? 'active' : step > 1 ? 'done' : ''}`}>1. Tarif</div>
            <div className={`step-pill ${step === 2 ? 'active' : step > 2 ? 'done' : ''}`}>2. Tamu &amp; Bayar</div>
            <div className={`step-pill ${step === 3 ? 'active' : ''}`}>3. E-Voucher</div>
          </div>

          {errorMsg && (
            <div className="alert-box alert-error" role="alert">
              <div>{errorMsg}</div>
              {popupFallback && (
                <a
                  href={getStandaloneUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-outline btn-sm"
                  style={{ marginTop: 10 }}
                >
                  <ExternalLink size={14} /> Buka di Tab Browser Baru
                </a>
              )}
            </div>
          )}

          {step === 1 && (
            <div>
              {/* Inline Stay Summary & Quick-Edit Bar (IHG / Accor / Traveloka Flow) */}
              {onUpdateSearchParams && (
                <div className="booking-inline-stay-bar">
                  <div className="booking-inline-field">
                    <label htmlFor="modal-checkin">Check-In</label>
                    <input
                      id="modal-checkin"
                      type="date"
                      value={searchParams.checkIn}
                      min={new Date().toISOString().slice(0, 10)}
                      onChange={(e) => {
                        const nextIn = e.target.value;
                        if (!nextIn) return;
                        const nextOut =
                          nextIn >= searchParams.checkOut
                            ? new Date(new Date(`${nextIn}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10)
                            : searchParams.checkOut;
                        onUpdateSearchParams({ checkIn: nextIn, checkOut: nextOut });
                      }}
                    />
                  </div>
                  <div className="booking-inline-field">
                    <label htmlFor="modal-checkout">Check-Out</label>
                    <input
                      id="modal-checkout"
                      type="date"
                      value={searchParams.checkOut}
                      min={searchParams.checkIn}
                      onChange={(e) => {
                        if (e.target.value && e.target.value > searchParams.checkIn) {
                          onUpdateSearchParams({ checkOut: e.target.value });
                        }
                      }}
                    />
                  </div>
                  <div className="booking-inline-field">
                    <label htmlFor="modal-rooms">Kamar</label>
                    <select
                      id="modal-rooms"
                      value={searchParams.roomsCount}
                      onChange={(e) => onUpdateSearchParams({ roomsCount: Number(e.target.value) })}
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>{n} Kamar</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Policy & Complimentary Shuttle Assurance Bar */}
              <div className="booking-policy-strip">
                <span><Check size={12} color="var(--emerald-ink)" /> Check-In 14:00 · Check-Out 12:00 WIB</span>
                <span><ShieldCheck size={12} color="var(--emerald-ink)" /> Batal Gratis H-1</span>
                <span><Bus size={12} color="var(--brand)" /> <strong>Gratis Free Shuttle</strong> Hotel/BGM ⇄ Basko City Mall</span>
              </div>

              {memberProfile?.active && ratePlan !== 'member_rate' && (
                <div className="member-quick-nudge">
                  <span>
                    <Sparkles size={14} color="var(--gold)" /> Member <strong>{memberProfile.tier || 'Classic'}</strong> aktif — hemat 12% dengan tarif Member!
                  </span>
                  <button
                    type="button"
                    className="btn btn-gold btn-sm"
                    onClick={() => setRatePlan('member_rate')}
                  >
                    Pakai Tarif -12%
                  </button>
                </div>
              )}

              <h4 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800 }}>Pilih Paket Tarif</h4>
              <div className="rate-options" style={{ marginBottom: 20 }}>
                {RATE_PLANS.map((plan) => {
                  const p = Math.round(Number(room[plan.key] || room.basePrice));
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      className={`rate-option ${ratePlan === plan.id ? 'selected' : ''}`}
                      onClick={() => setRatePlan(plan.id)}
                    >
                      <div>
                        <span className="rate-option-name" style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                          {plan.label}
                          {plan.badge && <em className="rate-policy-pill">{plan.badge}</em>}
                        </span>
                        <span className="rate-option-sub">{plan.desc}</span>
                      </div>
                      <span className="rate-option-price tabular">{formatIDR(p)} / malam</span>
                    </button>
                  );
                })}
              </div>

              <h4 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={15} color="var(--gold)" /> Paket Bundling Ekosistem (Stay + Shop + Play)
              </h4>
              <div style={{ display: 'grid', gap: 10, marginBottom: 18 }}>
                {BOOKING_ADDONS.filter((a) => a.isBundle).map((addon) => {
                  const checked = selectedAddons.includes(addon.id);
                  return (
                    <label
                      key={addon.id}
                      className={`addon-row bundle-addon-row ${checked ? 'selected' : ''}`}
                    >
                      <span style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13.5, fontWeight: 700, minWidth: 0 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAddon(addon.id)}
                          style={{ width: 16, height: 16, marginTop: 2, accentColor: 'var(--gold)', flexShrink: 0 }}
                        />
                        <span style={{ display: 'grid', gap: 3 }}>
                          {addon.badge && <span className="bundle-save-badge">{addon.badge}</span>}
                          <span>{addon.label}</span>
                        </span>
                      </span>
                      <span className="addon-row-price tabular" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {addon.regularPrice && (
                          <span style={{ display: 'block', fontSize: 11, color: 'var(--muted)', textDecoration: 'line-through', fontWeight: 600 }}>
                            {formatIDR(addon.regularPrice)}
                          </span>
                        )}
                        <strong style={{ fontSize: 13.5, color: 'var(--ink)' }}>+{formatIDR(addon.price)}</strong>
                      </span>
                    </label>
                  );
                })}
              </div>

              <h4 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 800 }}>Tambahan Opsional (Per Menginap)</h4>
              <div style={{ display: 'grid', gap: 10, marginBottom: 20 }}>
                {BOOKING_ADDONS.filter((a) => !a.isBundle).map((addon) => {
                  const checked = selectedAddons.includes(addon.id);
                  return (
                    <label
                      key={addon.id}
                      className="addon-row"
                      style={{
                        borderColor: checked ? 'var(--brand)' : 'var(--border)',
                        background: checked ? 'var(--brand-soft)' : '#fff'
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, fontWeight: 600 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAddon(addon.id)}
                          style={{ width: 16, height: 16, accentColor: 'var(--brand)', flexShrink: 0 }}
                        />
                        {addon.label}
                      </span>
                      <span className="addon-row-price tabular" style={{ fontSize: 13.5, fontWeight: 700, whiteSpace: 'nowrap' }}>
                        +{formatIDR(addon.price)}
                      </span>
                    </label>
                  );
                })}
              </div>

              {/* Discreet Collapsible Promo / Corporate Code (Clean by default) */}
              <div className="promo-collapse-wrap">
                <button
                  type="button"
                  className="promo-collapse-trigger"
                  onClick={() => setPromoOpen((v) => !v)}
                >
                  <Sparkles size={13} />
                  {appliedPromo?.promo
                    ? `Promo Aktif: ${appliedPromo.promo.code} (-${formatIDR(pricing.promoDiscount)})`
                    : promoOpen
                    ? 'Tutup Kode Promo / Instansi'
                    : 'Punya kode promo atau tarif instansi?'}
                </button>

                {promoOpen && (
                  <div className="promo-collapse-panel">
                    <div className="promo-input-row">
                      <input
                        type="text"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                        placeholder="Masukkan kode (cth: PADANG10)"
                        aria-label="Kode promo"
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={promoBusy}
                        onClick={() => handleApplyPromo()}
                      >
                        {promoBusy ? 'Cek...' : 'Pakai'}
                      </button>
                    </div>
                    <div className="promo-chip-row">
                      {['PADANG10', 'BASKOWEEKEND', 'CORPSUMBAR', 'PADELSTAY'].map((c) => (
                        <button
                          key={c}
                          type="button"
                          className="promo-mini-chip"
                          onClick={() => handleApplyPromo(c)}
                        >
                          {c}
                        </button>
                      ))}
                      {appliedPromo && (
                        <button
                          type="button"
                          className="promo-mini-chip"
                          style={{ color: '#b91c1c', borderColor: '#fecaca' }}
                          onClick={() => {
                            setAppliedPromo(null);
                            setPromoInput('');
                            setPromoError('');
                          }}
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                    {promoError && <div style={{ fontSize: 12, color: '#b91c1c', fontWeight: 600 }}>{promoError}</div>}
                    {appliedPromo?.promo && (
                      <div style={{ fontSize: 12, color: 'var(--emerald-ink)', fontWeight: 700 }}>
                        ✓ {appliedPromo.promo.label} — hemat {formatIDR(pricing.promoDiscount)}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="price-box tabular">
                <div className="price-row">
                  <span>
                    {room.name} ({searchParams.roomsCount} kamar × {nights} malam)
                  </span>
                  <strong>{formatIDR(pricing.roomSubtotal)}</strong>
                </div>
                {pricing.addonsTotal > 0 && (
                  <div className="price-row">
                    <span>Tambahan Opsional ({selectedAddons.length})</span>
                    <strong>{formatIDR(pricing.addonsTotal)}</strong>
                  </div>
                )}
                {pricing.promoDiscount > 0 && (
                  <div className="price-row" style={{ color: 'var(--emerald-ink)' }}>
                    <span>Diskon Promo ({appliedPromo?.promo?.code})</span>
                    <strong>-{formatIDR(pricing.promoDiscount)}</strong>
                  </div>
                )}
                {pricing.discount > 0 && (
                  <div className="price-row" style={{ color: 'var(--emerald-ink)' }}>
                    <span>Hemat Tarif Member Basko (12%)</span>
                    <strong>-{formatIDR(pricing.discount)}</strong>
                  </div>
                )}
                <div className="price-row">
                  <span>Pajak &amp; Layanan Hotel (11%)</span>
                  <strong>{formatIDR(pricing.taxAndService)}</strong>
                </div>
                <div className="price-row total">
                  <span>Total Pembayaran</span>
                  <span>{formatIDR(pricing.totalPrice)}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--emerald-ink)', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Sparkles size={13} /> Estimasi Poin Basko Privilege
                  </span>
                  <strong>+{pricing.estPoints.toLocaleString('id-ID')} poin</strong>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
                <button type="button" className="btn btn-primary btn-lg" onClick={() => setStep(2)}>
                  Lanjut ke Data Tamu &amp; Pembayaran
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <form onSubmit={handleConfirmBooking}>
              {!user && (
                <div className="alert-box alert-info" style={{ marginBottom: 16 }}>
                  <strong>Cepat &amp; Tanpa Password:</strong> Saat menekan tombol konfirmasi, cukup 1-klik <strong>Masuk Google</strong> agar E-Voucher, status pembayaran, &amp; poin Basko Privilege langsung tersimpan.
                </div>
              )}

              <h4 style={{ margin: '0 0 10px', fontSize: 14.5, fontWeight: 800 }}>Data Tamu</h4>
              <div className="form-grid" style={{ marginBottom: 18 }}>
                <div className="form-field">
                  <label htmlFor="guest-name">Nama Lengkap Tamu (Sesuai KTP/Paspor)</label>
                  <input
                    id="guest-name"
                    type="text"
                    required
                    maxLength={120}
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="Contoh: Budi Santoso"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="guest-phone">Nomor WhatsApp Aktif</label>
                  <input
                    id="guest-phone"
                    type="tel"
                    required
                    maxLength={32}
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="0812-xxxx-xxxx"
                  />
                </div>
                <div className="form-field full">
                  <label htmlFor="guest-email">Alamat Email untuk E-Voucher &amp; Kwitansi</label>
                  <input
                    id="guest-email"
                    type="email"
                    required
                    maxLength={160}
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                    placeholder="nama@email.com"
                  />
                </div>
                <div className="form-field full">
                  <label htmlFor="special-req">Permintaan Khusus &amp; Preferensi Check-In (Opsional — Tap Cepat)</label>
                  <div className="quick-req-chips" style={{ marginBottom: 8 }}>
                    {QUICK_SPECIAL_REQUESTS.map((chip) => {
                      const active = specialRequest.includes(chip);
                      return (
                        <button
                          key={chip}
                          type="button"
                          className={`quick-req-chip ${active ? 'active' : ''}`}
                          onClick={() => toggleQuickRequest(chip)}
                        >
                          {active && <Check size={11} />} {chip}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    id="special-req"
                    type="text"
                    maxLength={500}
                    value={specialRequest}
                    onChange={(e) => setSpecialRequest(e.target.value)}
                    placeholder="Contoh: Lantai tinggi bebas asap rokok, connecting room, tiba jam 16:00 WIB"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                <h4 style={{ margin: 0, fontSize: 14.5, fontWeight: 800 }}>Pilih Metode Pembayaran</h4>
                <span className="gateway-pill">Gateway Xendit · Duitku Ready</span>
              </div>

              <div className="payment-channel-grid" role="radiogroup" aria-label="Pilih metode pembayaran">
                {PAYMENT_OPTIONS.map((opt) => {
                  const selected = paymentChannel === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`payment-channel-card ${selected ? 'selected' : ''}`}
                      onClick={() => setPaymentChannel(opt.id)}
                    >
                      <span className="payment-channel-icon">{renderChannelIcon(opt.icon)}</span>
                      <span className="payment-channel-text">
                        <span className="payment-channel-title">
                          {opt.label}
                          {opt.badge && <em className="payment-channel-badge">{opt.badge}</em>}
                        </span>
                        <span className="payment-channel-sub">{opt.sub}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="price-box tabular" style={{ marginTop: 18 }}>
                <div className="price-row total" style={{ borderTop: 'none', paddingTop: 0, marginTop: 0 }}>
                  <span>Total ({nights} Malam · {selectedChannelObj.label})</span>
                  <span>{formatIDR(pricing.totalPrice)}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--emerald-ink)', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Sparkles size={13} /> Poin Basko Privilege yang akan diterima
                  </span>
                  <strong>+{pricing.estPoints.toLocaleString('id-ID')} poin</strong>
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ShieldCheck size={15} color="var(--emerald-ink)" />
                  Transaksi terenkripsi · Pembatalan fleksibel hingga H-1 · E-Voucher terbit instan
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 20, gap: 12, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-outline" onClick={() => setStep(1)}>
                  Kembali
                </button>
                <button type="submit" className="btn btn-gold btn-lg" disabled={submitting}>
                  {submitting
                    ? 'Memproses Reservasi...'
                    : selectedChannelObj.id === 'pay_at_hotel'
                    ? user
                      ? 'Terbitkan E-Voucher (Bayar di Hotel)'
                      : 'Masuk Google & Terbitkan E-Voucher'
                    : user
                    ? `Lanjut Bayar via ${selectedChannelObj.label}`
                    : `Masuk Google & Bayar (${selectedChannelObj.label})`}
                </button>
              </div>
            </form>
          )}

          {step === 3 && confirmedBooking && (
            <div style={{ display: 'grid', gap: 16 }}>
              {/* Live Payment Checkout Box for Online Payment Channels */}
              {paymentInfo && paymentInfo.status === 'pending' && (
                <div className="payment-invoice-box">
                  <div className="payment-invoice-head">
                    <div>
                      <span className="payment-invoice-kicker">
                        <Clock size={12} /> Menunggu Pembayaran · {paymentInfo.channelLabel}
                      </span>
                      <div className="payment-invoice-amount tabular">{formatIDR(paymentInfo.amount)}</div>
                    </div>
                    <span className="gateway-pill">
                      {paymentInfo.provider === 'xendit'
                        ? 'Xendit Live'
                        : paymentInfo.provider === 'duitku'
                        ? 'Duitku Live'
                        : 'Sandbox Xendit / Duitku'}
                    </span>
                  </div>

                  {paymentInfo.vaNumber && (
                    <div className="payment-va-row">
                      <div>
                        <span style={{ fontSize: 11.5, color: 'var(--muted)', display: 'block' }}>Nomor Virtual Account</span>
                        <strong className="tabular" style={{ fontSize: 18, letterSpacing: '0.06em' }}>
                          {paymentInfo.vaNumber}
                        </strong>
                      </div>
                      <button type="button" className="btn btn-outline btn-sm" onClick={handleCopyVa}>
                        <Copy size={13} /> {copiedVa ? 'Tersalin!' : 'Salin VA'}
                      </button>
                    </div>
                  )}

                  {paymentInfo.channelId === 'qris' && (
                    <div className="payment-qris-box">
                      <QrBadge
                        value={paymentInfo.qrString || paymentInfo.reference || confirmedBooking.bookingCode}
                        size={76}
                        label={`QRIS ${paymentInfo.reference}`}
                      />
                      <div>
                        <strong style={{ display: 'block', fontSize: 14, color: 'var(--ink)' }}>
                          QRIS · GRAND BASKO HOTEL PADANG
                        </strong>
                        <span style={{ fontSize: 12, color: 'var(--muted)', display: 'block', marginTop: 2 }}>
                          Ref: <code style={{ fontWeight: 700 }}>{paymentInfo.reference}</code> · Scan melalui GoPay, OVO, DANA, ShopeePay, BCA/Mandiri/BNI/BRI Mobile.
                        </span>
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
                    {paymentInfo.invoiceUrl && (
                      <a
                        href={paymentInfo.invoiceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-primary btn-sm"
                      >
                        <ExternalLink size={14} /> Buka Halaman Pembayaran Resmi
                      </a>
                    )}
                    {paymentInfo.sandboxMode && (
                      <button
                        type="button"
                        className="btn btn-gold btn-sm"
                        disabled={simulatingPay}
                        onClick={handleSimulatePaid}
                      >
                        <CheckCircle2 size={14} /> {simulatingPay ? 'Memverifikasi...' : 'Simulasi Bayar Lunas (Sandbox)'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {paymentInfo && paymentInfo.status === 'paid' && (
                <div className="alert-box" style={{ background: '#ecfdf5', borderColor: '#a7f3d0', color: '#065f46', marginBottom: 0 }}>
                  <CheckCircle2 size={16} style={{ display: 'inline', marginRight: 6, verticalAlign: 'text-bottom' }} />
                  <strong>Pembayaran Lunas Terverifikasi!</strong> ({paymentInfo.channelLabel} · Ref: {paymentInfo.reference}) — Data reservasi telah masuk ke sistem hotel.
                </div>
              )}

              {/* Official E-Voucher Card (Print-Ready) */}
              <div className="voucher-card printable-voucher">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                    <QrBadge value={confirmedBooking.bookingCode} size={74} label={`QR E-Voucher ${confirmedBooking.bookingCode}`} />
                    <div>
                      <div style={{ fontSize: 11.5, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--gold-bright)', fontWeight: 700 }}>
                        E-Voucher Resmi Basko Padang
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <div className="voucher-code">{confirmedBooking.bookingCode}</div>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm no-print"
                          style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.24)' }}
                          onClick={handleCopyCode}
                        >
                          <Copy size={13} /> {copiedCode ? 'Tersalin!' : 'Salin Kode'}
                        </button>
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                    <span className="status-pill status-confirmed">
                      <Check size={13} /> {payBadge.status === 'paid' ? 'Lunas · Terkonfirmasi' : 'Terkonfirmasi'}
                    </span>
                    <span className={`pay-status-chip tone-${payBadge.tone}`}>{payBadge.label}</span>
                    {earnedPoints > 0 && (
                      <span
                        className="tabular"
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: 'var(--gold-bright)',
                          background: 'rgba(212, 169, 78, 0.16)',
                          border: '1px solid rgba(212, 169, 78, 0.4)',
                          borderRadius: 999,
                          padding: '3px 10px'
                        }}
                      >
                        +{earnedPoints.toLocaleString('id-ID')} Poin Basko Privilege
                      </span>
                    )}
                  </div>
                </div>

                <div className="voucher-grid">
                  <div>
                    <span>Properti</span>
                    <strong>{confirmedBooking.propertyName}</strong>
                  </div>
                  <div>
                    <span>Tipe Kamar &amp; Tarif</span>
                    <strong>{confirmedBooking.roomName} · {confirmedBooking.ratePlanLabel}</strong>
                  </div>
                  <div>
                    <span>Check-In / Check-Out</span>
                    <strong>
                      <Calendar size={12} style={{ display: 'inline', marginRight: 5 }} />
                      {confirmedBooking.checkIn} → {confirmedBooking.checkOut} ({confirmedBooking.nights} malam)
                    </strong>
                  </div>
                  <div>
                    <span>Tamu &amp; Kamar</span>
                    <strong>
                      <Users size={12} style={{ display: 'inline', marginRight: 5 }} />
                      {confirmedBooking.roomsCount} Kamar · {confirmedBooking.adults} Dewasa
                      {confirmedBooking.children > 0 ? `, ${confirmedBooking.children} Anak` : ''}
                    </strong>
                  </div>
                  <div>
                    <span>Atas Nama</span>
                    <strong>{confirmedBooking.guestName} ({confirmedBooking.guestPhone})</strong>
                  </div>
                  <div>
                    <span>Total Reservasi</span>
                    <strong className="tabular" style={{ color: 'var(--gold-bright)', fontSize: 16 }}>
                      {formatIDR(confirmedBooking.totalPrice)}
                    </strong>
                  </div>
                </div>

                <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.14)', fontSize: 12, color: 'rgba(255,255,255,0.88)', display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Bus size={14} color="var(--gold-bright)" style={{ flexShrink: 0 }} />
                  <span>
                    <strong>Termasuk Basko Free Shuttle:</strong> Transportasi AC gratis terjadwal setiap 90 menit (10:00–20:30 WIB) dari Lobby Hotel / BGM ⇄ Basko City Mall.
                  </span>
                </div>
              </div>

              {/* Smart E-Voucher Toolkit (Marriott / Traveloka Pattern) */}
              <div className="voucher-toolkit no-print">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => downloadBookingCalendarIcs(confirmedBooking)}
                >
                  <Calendar size={14} /> Simpan Kalender (.ics)
                </button>
                <a
                  href={buildWhatsAppVoucherUrl(confirmedBooking, paymentInfo)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-outline btn-sm"
                >
                  <MessageCircle size={14} /> Kirim ke WhatsApp
                </a>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => window.print()}
                >
                  <Printer size={14} /> Cetak / PDF
                </button>
                <a
                  href={getPropertyMapsUrl(confirmedBooking.propertyId, confirmedBooking.propertyName)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-outline btn-sm"
                >
                  <MapPin size={14} /> Rute Maps
                </a>
              </div>

              <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <span style={{ fontSize: 13, color: 'var(--muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={15} color="var(--gold)" /> Tunjukkan kode booking ini di resepsionis saat check-in.
                </span>
                <button type="button" className="btn btn-primary" onClick={onClose}>
                  Selesai &amp; Lihat Portal
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
