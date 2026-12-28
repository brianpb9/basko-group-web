import React, { useState, useMemo } from 'react';
import { X, Check, ShieldCheck, Calendar, Users, Sparkles, ExternalLink, Copy } from 'lucide-react';
import {
  auth,
  signInWithGoogle,
  getStandaloneUrl,
  isEmbeddedPreview
} from '../firebase.js';
import { BOOKING_ADDONS } from '../data/seedData.js';
import { apiFetch } from '../lib/api.js';

const RATE_PLANS = [
  { id: 'room_only', label: 'Room Only · Tarif Fleksibel', desc: 'Pembatalan gratis hingga H-1 check-in', key: 'basePrice' },
  { id: 'member_rate', label: 'Basko Privilege Member (-12%)', desc: 'Tarif khusus member + prioritas late check-out', key: 'memberPrice' },
  { id: 'breakfast', label: 'Termasuk Sarapan Bajamba', desc: 'Sarapan prasmanan untuk 2 tamu di restoran hotel', key: 'breakfastPrice' },
  { id: 'stay_shop', label: 'Paket Stay & Shop Basko Mall', desc: 'Sarapan 2 tamu + voucher belanja & kuliner Basko Mall', key: 'stayShopPrice' }
];

function formatIDR(num) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(num || 0);
}

export default function BookingModal({
  room,
  initialRatePlan,
  searchParams,
  nights,
  user,
  onClose,
  onBookingCreated
}) {
  const [step, setStep] = useState(1);
  const [ratePlan, setRatePlan] = useState(initialRatePlan || 'breakfast');
  const [selectedAddons, setSelectedAddons] = useState([]);
  const [guestName, setGuestName] = useState(user?.displayName || '');
  const [guestEmail, setGuestEmail] = useState(user?.email || '');
  const [guestPhone, setGuestPhone] = useState('');
  const [specialRequest, setSpecialRequest] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('pay_at_hotel');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [popupFallback, setPopupFallback] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState(null);
  const [earnedPoints, setEarnedPoints] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);

  const selectedPlanObj = RATE_PLANS.find((r) => r.id === ratePlan) || RATE_PLANS[0];
  const nightlyRate = Math.round(Number(room[selectedPlanObj.key] || room.basePrice));

  const pricing = useMemo(() => {
    const roomSubtotal = Math.round(nightlyRate * nights * searchParams.roomsCount);
    const addonsTotal = selectedAddons.reduce((acc, id) => {
      const found = BOOKING_ADDONS.find((a) => a.id === id);
      return acc + (found ? Math.round(found.price) : 0);
    }, 0);
    const subtotal = Math.round(roomSubtotal + addonsTotal);
    const discount =
      ratePlan === 'member_rate'
        ? Math.round(Math.round(Number(room.basePrice)) * nights * searchParams.roomsCount * 0.12)
        : 0;
    const taxAndService = Math.round(subtotal * 0.11);
    const totalPrice = subtotal + taxAndService;
    const estPoints = Math.floor(totalPrice / 10000);
    return { roomSubtotal, addonsTotal, subtotal, discount, taxAndService, totalPrice, estPoints };
  }, [nightlyRate, nights, searchParams.roomsCount, selectedAddons, ratePlan, room.basePrice]);

  function toggleAddon(id) {
    setSelectedAddons((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function handleCopyCode() {
    if (!confirmedBooking?.bookingCode) return;
    navigator.clipboard?.writeText(confirmedBooking.bookingCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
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
            setErrorMsg('Login Google diperlukan untuk menyimpan reservasi Anda. Jika pop-up terblokir, buka aplikasi di tab browser baru.');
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
          guestName: guestName.trim(),
          guestEmail: guestEmail.trim(),
          guestPhone: guestPhone.trim(),
          specialRequest: specialRequest.trim(),
          paymentMethod
        }
      });

      setConfirmedBooking(res.booking);
      setEarnedPoints(res.pointsEarned || pricing.estPoints);
      setStep(3);
      onBookingCreated?.(res.booking, res.member);
    } catch (err) {
      setErrorMsg(err?.message || 'Terjadi kendala saat menyimpan reservasi.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <h3>{step === 3 ? 'Reservasi Terkonfirmasi' : `Reservasi · ${room.name}`}</h3>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>
              {room.propertyName} · {searchParams.checkIn} s/d {searchParams.checkOut} ({nights} malam)
            </div>
          </div>
          <button type="button" className="icon-close" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="step-indicator">
            <div className={`step-pill ${step === 1 ? 'active' : 'done'}`}>1. Tarif</div>
            <div className={`step-pill ${step === 2 ? 'active' : step > 2 ? 'done' : ''}`}>2. Data Tamu</div>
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
                  <ExternalLink size={14} /> Open in Browser to Sign In
                </a>
              )}
            </div>
          )}

          {step === 1 && (
            <div>
              <h4 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800 }}>Pilih Paket Tarif</h4>
              <div className="rate-options" style={{ marginBottom: 22 }}>
                {RATE_PLANS.map((plan) => (
                  <button
                    key={plan.id}
                    type="button"
                    className={`rate-option ${ratePlan === plan.id ? 'selected' : ''}`}
                    onClick={() => setRatePlan(plan.id)}
                  >
                    <div>
                      <span className="rate-option-name">{plan.label}</span>
                      <span className="rate-option-sub">{plan.desc}</span>
                    </div>
                    <span className="rate-option-price tabular">{formatIDR(room[plan.key])} / malam</span>
                  </button>
                ))}
              </div>

              <h4 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 800 }}>Tambahan Opsional (Per Menginap)</h4>
              <div className="addon-grid">
                {BOOKING_ADDONS.map((addon) => {
                  const checked = selectedAddons.includes(addon.id);
                  return (
                    <div
                      key={addon.id}
                      className={`addon-row ${checked ? 'checked' : ''}`}
                      onClick={() => toggleAddon(addon.id)}
                    >
                      <div className="addon-row-left">
                        <input type="checkbox" checked={checked} onChange={() => {}} />
                        <span className="addon-row-label">{addon.label}</span>
                      </div>
                      <strong className="tabular addon-row-price">+{formatIDR(addon.price)}</strong>
                    </div>
                  );
                })}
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
                    <span>Layanan Tambahan</span>
                    <strong>{formatIDR(pricing.addonsTotal)}</strong>
                  </div>
                )}
                {pricing.discount > 0 && (
                  <div className="price-row" style={{ color: 'var(--emerald-ink)' }}>
                    <span>Hemat Tarif Member Basko (12%)</span>
                    <strong>-{formatIDR(pricing.discount)}</strong>
                  </div>
                )}
                <div className="price-row">
                  <span>Pajak & Layanan Hotel (11%)</span>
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

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 22 }}>
                <button type="button" className="btn btn-primary btn-lg" onClick={() => setStep(2)}>
                  Lanjut ke Data Tamu
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <form onSubmit={handleConfirmBooking}>
              {!user && (
                <div className="alert-box alert-info">
                  Saat menekan konfirmasi, Anda akan diminta masuk dengan akun Google agar E-Voucher reservasi tersimpan aman di daftar <strong>Pesanan Saya</strong>.
                </div>
              )}

              <div className="form-grid">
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
                  <label htmlFor="guest-phone">Nomor WhatsApp / Telepon</label>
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
                <div className="form-field">
                  <label htmlFor="guest-email">Alamat Email untuk E-Voucher</label>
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
                <div className="form-field">
                  <label htmlFor="payment-method">Metode Pembayaran</label>
                  <select
                    id="payment-method"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                  >
                    <option value="pay_at_hotel">Bayar di Hotel saat Check-In (Tanpa DP)</option>
                    <option value="virtual_account">Transfer Virtual Account (BCA / Mandiri / BNI / BRI)</option>
                    <option value="credit_card">Jaminan Kartu Kredit / Debit</option>
                  </select>
                </div>
                <div className="form-field full">
                  <label htmlFor="special-req">Permintaan Khusus (Opsional)</label>
                  <textarea
                    id="special-req"
                    rows={3}
                    maxLength={500}
                    value={specialRequest}
                    onChange={(e) => setSpecialRequest(e.target.value)}
                    placeholder="Contoh: Kamar bebas asap rokok lantai tinggi, connecting room, atau tiba pukul 16:00 WIB"
                  />
                </div>
              </div>

              <div className="price-box tabular" style={{ marginTop: 18 }}>
                <div className="price-row total" style={{ borderTop: 'none', paddingTop: 0, marginTop: 0 }}>
                  <span>Total Reservasi ({nights} Malam)</span>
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
                  Jaminan Harga Terbaik Resmi Basko Group · Pembatalan fleksibel hingga H-1
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 22, gap: 12 }}>
                <button type="button" className="btn btn-outline" onClick={() => setStep(1)}>
                  Kembali
                </button>
                <button type="submit" className="btn btn-gold btn-lg" disabled={submitting}>
                  {submitting ? 'Memproses Reservasi...' : user ? 'Konfirmasi Reservasi' : 'Masuk Google & Konfirmasi'}
                </button>
              </div>
            </form>
          )}

          {step === 3 && confirmedBooking && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div className="voucher-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 11.5, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--gold-bright)', fontWeight: 700 }}>
                      E-Voucher Resmi Basko Group
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <div className="voucher-code">{confirmedBooking.bookingCode}</div>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.24)' }}
                        onClick={handleCopyCode}
                      >
                        <Copy size={13} /> {copiedCode ? 'Tersalin!' : 'Salin Kode'}
                      </button>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                    <span className="status-pill status-confirmed">
                      <Check size={13} /> Terkonfirmasi
                    </span>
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
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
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
