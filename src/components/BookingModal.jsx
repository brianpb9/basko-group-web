import React, { useState, useMemo } from 'react';
import { addDoc, collection } from 'firebase/firestore';
import { X, Check, ShieldCheck, Calendar, Users, Sparkles, ExternalLink } from 'lucide-react';
import {
  auth,
  db,
  OperationType,
  handleFirestoreError,
  signInWithGoogle,
  getStandaloneUrl,
  isEmbeddedPreview
} from '../firebase.js';
import { BOOKING_ADDONS } from '../data/seedData.js';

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

function generateBookingCode() {
  const d = new Date();
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `BSK-${yy}${mm}-${rand}`;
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
    return { roomSubtotal, addonsTotal, subtotal, discount, taxAndService, totalPrice };
  }, [nightlyRate, nights, searchParams.roomsCount, selectedAddons, ratePlan, room.basePrice]);

  function toggleAddon(id) {
    setSelectedAddons((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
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

      const bookingCode = generateBookingCode();
      const addonLabels = selectedAddons
        .map((id) => BOOKING_ADDONS.find((a) => a.id === id)?.label)
        .filter(Boolean);

      const bookingDoc = {
        bookingCode,
        ownerId: currentUser.uid,
        propertyId: room.propertyId,
        propertyName: room.propertyName,
        roomId: room.id,
        roomName: room.name,
        ratePlan,
        ratePlanLabel: selectedPlanObj.label,
        checkIn: searchParams.checkIn,
        checkOut: searchParams.checkOut,
        nights: Math.trunc(nights),
        roomsCount: Math.trunc(searchParams.roomsCount),
        adults: Math.trunc(searchParams.adults),
        children: Math.trunc(searchParams.children),
        addons: addonLabels,
        guestName: guestName.trim().slice(0, 120),
        guestEmail: guestEmail.trim().slice(0, 160),
        guestPhone: guestPhone.trim().slice(0, 32),
        specialRequest: specialRequest.trim().slice(0, 500),
        paymentMethod,
        subtotal: Math.trunc(pricing.subtotal),
        taxAndService: Math.trunc(pricing.taxAndService),
        discount: Math.trunc(pricing.discount),
        totalPrice: Math.trunc(pricing.totalPrice),
        status: 'confirmed',
        createdAt: new Date().toISOString()
      };

      try {
        const docRef = await addDoc(collection(db, 'bookings'), bookingDoc);
        const saved = { id: docRef.id, ...bookingDoc };
        setConfirmedBooking(saved);
        setStep(3);
        onBookingCreated?.(saved);
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.CREATE, 'bookings');
      }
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
            <div className={`step-pill ${step === 1 ? 'active' : 'done'}`}>1. Pilih Tarif & Layanan</div>
            <div className={`step-pill ${step === 2 ? 'active' : step > 2 ? 'done' : ''}`}>2. Data Tamu</div>
            <div className={`step-pill ${step === 3 ? 'active' : ''}`}>3. E-Voucher Resmi</div>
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
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <input type="checkbox" checked={checked} onChange={() => {}} />
                        <span style={{ fontSize: 13.5, fontWeight: 600 }}>{addon.label}</span>
                      </div>
                      <strong className="tabular" style={{ fontSize: 13.5 }}>+{formatIDR(addon.price)}</strong>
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
                    <div className="voucher-code">{confirmedBooking.bookingCode}</div>
                  </div>
                  <span className="status-pill status-confirmed">
                    <Check size={13} /> Terkonfirmasi
                  </span>
                </div>

                <div className="voucher-grid">
                  <div>
                    <span>Properti</span>
                    <strong>{confirmedBooking.propertyName}</strong>
                  </div>
                  <div>
                    <span>Tipe Kamar & Tarif</span>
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
                    <span>Tamu & Kamar</span>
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
                  Selesai & Lihat Portal
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
