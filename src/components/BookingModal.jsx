import React, { useEffect, useRef, useState } from 'react';
import {
  X, Check, ShieldCheck, Calendar, Users, ExternalLink, Copy, QrCode, Building2, CreditCard, Wallet,
  MessageCircle, Printer, MapPin, Clock, CheckCircle2, AlertTriangle
} from 'lucide-react';
import { auth, ensureSignedIn } from '../firebase.js';
import { BOOKING_ADDONS } from '../data/seedData.js';
import { getTier, memberNightlyRate } from '../data/membership.js';
import { apiFetch } from '../lib/api.js';
import { formatIDR, formatDate, formatClockWib } from '../lib/format.js';
import { useDialog } from '../lib/useDialog.js';
import { addDays, wibDate } from '../lib/wib.js';
import { formatPaymentBadge, getPropertyMapsUrl, buildWhatsAppVoucherUrl, downloadBookingCalendarIcs } from '../lib/voucherUtils.js';
import QrBadge from './QrBadge.jsx';
import SignInError from './SignInError.jsx';

const RATE_PLANS = [
  { id: 'room_only', label: 'Kamar saja', desc: 'Tanpa sarapan', key: 'basePrice' },
  { id: 'member_rate', label: 'Tarif Member Basko Privilege', desc: 'Khusus anggota aktif, daftar gratis' },
  { id: 'breakfast', label: 'Termasuk Sarapan', desc: 'Sarapan di Bajamba Restaurant', key: 'breakfastPrice' },
  { id: 'stay_shop', label: 'Paket Stay & Shop', desc: 'Sarapan dan voucher belanja Basko Mall', key: 'stayShopPrice' }
];

const STEPS = ['Tarif', 'Data Tamu', 'Bayar', 'E-Voucher'];
const PUBLIC_PROMOS = ['PADANG10', 'BASKOWEEKEND', 'PADELSTAY'];
const QUICK_REQUESTS = ['Bebas asap rokok', 'Lantai tinggi', 'Ranjang King', 'Ranjang Twin', 'Check-in awal'];
const CHANNEL_ICONS = { instant: QrCode, ewallet: Wallet, card: CreditCard, hotel: ShieldCheck, va: Building2 };
const PAY_AT_HOTEL = { id: 'pay_at_hotel', group: 'hotel', label: 'Bayar di hotel saat check-in', sub: 'Tanpa uang muka' };

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

function PriceDetails({ quote, room, params }) {
  return (
    <>
      <div className="price-row">
        <span>{room.name} ({params.roomsCount} kamar × {quote.nights} malam)</span>
        <strong>{formatIDR(quote.roomSubtotal)}</strong>
      </div>
      {quote.addonsTotal > 0 && (
        <div className="price-row"><span>Tambahan ({quote.addonIds.length})</span><strong>{formatIDR(quote.addonsTotal)}</strong></div>
      )}
      {quote.promoDiscount > 0 && (
        <div className="price-row" style={{ color: 'var(--emerald-ink)' }}>
          <span>Promo {quote.promoCode}</span><strong>-{formatIDR(quote.promoDiscount)}</strong>
        </div>
      )}
      <div className="price-row"><span>Pajak &amp; layanan (11%)</span><strong>{formatIDR(quote.taxAndService)}</strong></div>
      <div className="price-row total"><span>Total</span><span>{formatIDR(quote.totalPrice)}</span></div>
    </>
  );
}

function StepFooter({ quote, failed, onBack, children }) {
  return (
    <div className="booking-step-footer">
      <div className="booking-step-total tabular">
        <span>Total termasuk pajak</span>
        <strong>{quote ? formatIDR(quote.totalPrice) : failed ? 'Belum tersedia' : 'Menghitung…'}</strong>
      </div>
      <div className="booking-step-actions">
        {onBack && <button type="button" className="btn btn-outline" onClick={onBack}>Kembali</button>}
        {children}
      </div>
    </div>
  );
}

export default function BookingModal({
  room, initialRatePlan, searchParams, remainingUnits, user, memberProfile,
  onClose, onBookingChanged, onOpenBookings, onOpenMembership, onUpdateSearchParams
}) {
  const isMember = Boolean(memberProfile?.active);
  const [step, setStep] = useState(1);
  const [ratePlan, setRatePlan] = useState(initialRatePlan || 'breakfast');
  const [addons, setAddons] = useState([]);
  const [guest, setGuest] = useState({
    name: memberProfile?.name || user?.displayName || '',
    email: memberProfile?.email || user?.email || '',
    phone: memberProfile?.whatsapp || '',
    request: ''
  });
  const [promoInput, setPromoInput] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [promoError, setPromoError] = useState('');
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState(null);
  const [payOptions, setPayOptions] = useState({ onlinePaymentEnabled: false, demo: false, channels: [PAY_AT_HOTEL] });
  const [channelId, setChannelId] = useState('pay_at_hotel');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState('');
  const [now, setNow] = useState(Date.now());
  const requestKey = useRef(newKey());
  const bodyRef = useRef(null);

  useDialog(onClose);

  const { checkIn, checkOut, roomsCount, adults, children } = searchParams;
  const uid = user?.uid || '';
  const booking = result?.booking;
  const payment = result?.payment;
  const waiting = booking?.status === 'pending_payment';

  useEffect(() => {
    bodyRef.current?.scrollTo?.({ top: 0 });
  }, [step]);

  useEffect(() => {
    let active = true;
    apiFetch('/api/payment-methods')
      .then((res) => {
        if (!active || !res?.channels?.length) return;
        setPayOptions(res);
        setChannelId(res.channels[0].id);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  // Harga selalu dihitung server, jadi angka di layar sama dengan yang ditagih.
  useEffect(() => {
    let active = true;
    setQuote(null);
    setQuoteError(null);
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch('/api/bookings/quote', {
          method: 'POST',
          requireAuth: 'optional',
          body: { roomId: room.id, ratePlan, checkIn, checkOut, roomsCount, addons, promoCode }
        });
        if (active) setQuote(res.quote || res);
      } catch (err) {
        if (!active) return;
        if (promoCode && err.status === 400) {
          setPromoError(err.message);
          setPromoCode('');
        } else setQuoteError(err);
      }
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [room.id, ratePlan, checkIn, checkOut, roomsCount, addons, promoCode, uid, isMember]);

  // Selama menunggu pembayaran: hitung mundur dan tanya status ke server.
  useEffect(() => {
    if (!waiting) return undefined;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(async () => {
      try {
        const res = await apiFetch(`/api/payments/${encodeURIComponent(booking.id)}`, { requireAuth: true });
        if (res.booking.status !== 'pending_payment') {
          setResult((prev) => ({ ...prev, ...res }));
          onBookingChanged?.(res.booking.status === 'confirmed');
        }
      } catch { /* dicoba lagi pada putaran berikutnya */ }
    }, 6000);
    return () => { clearInterval(tick); clearInterval(poll); };
  }, [waiting, booking?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const capacity = (Number(room.maxGuests) || 2) * roomsCount + (addons.includes('extra_bed') ? 1 : 0);
  const tooManyGuests = adults + children > capacity;
  const soldOut = typeof remainingUnits === 'number' && remainingUnits < roomsCount;
  const channel = payOptions.channels.find((c) => c.id === channelId) || payOptions.channels[0];
  const tier = getTier(memberProfile?.tier);

  const planPrice = (plan) =>
    plan.id === 'member_rate' ? memberNightlyRate(room.basePrice, memberProfile?.tier) : room[plan.key] || room.basePrice;

  function goTo(next) {
    setError(null);
    setStep(next);
  }

  function toggleRequest(label) {
    setGuest((g) => {
      const parts = g.request.split(' · ').map((s) => s.trim()).filter(Boolean);
      return { ...g, request: (parts.includes(label) ? parts.filter((s) => s !== label) : [...parts, label]).join(' · ') };
    });
  }

  function copy(label, value) {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopied(label);
    setTimeout(() => setCopied(''), 2000);
  }

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      if (!(await ensureSignedIn())) return;
      const res = await apiFetch('/api/bookings', {
        method: 'POST',
        requireAuth: true,
        headers: { 'Idempotency-Key': requestKey.current },
        body: {
          roomId: room.id, ratePlan, checkIn, checkOut, roomsCount, adults, children, addons, promoCode,
          guestName: guest.name.trim(), guestEmail: guest.email.trim(), guestPhone: guest.phone.trim(),
          specialRequest: guest.request.trim(), paymentChannel: channel.id
        }
      });
      setNow(Date.now());
      setResult(res);
      setStep(4);
      onBookingChanged?.(true);
    } catch (err) {
      // Koneksi putus: kunci dipertahankan, jadi menekan lagi tidak membuat pesanan ganda.
      if (err.status) requestKey.current = newKey();
      setError(err);
      if (err.code === 'sold_out') onBookingChanged?.();
    } finally {
      setBusy(false);
    }
  }

  async function simulatePaid() {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/payments/${encodeURIComponent(booking.id)}/simulate-paid`, { method: 'POST', requireAuth: true });
      setResult((prev) => ({ ...prev, ...res }));
      onBookingChanged?.();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const secondsLeft = waiting ? Math.max(0, Math.floor((Date.parse(booking.holdExpiresAt) - now) / 1000)) : 0;
  const lapsed = booking?.status === 'expired' || (waiting && secondsLeft === 0);
  const payBadge = formatPaymentBadge(payment, booking?.paymentMethod);

  return (
    <div className="modal-backdrop" onClick={step === 1 ? onClose : undefined}>
      <div className="modal-card booking-modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`Pesan ${room.name}`}>
        <div className="modal-header">
          <div>
            <h3>{room.name}</h3>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>
              {room.propertyName} · {formatDate(checkIn)} – {formatDate(checkOut)}
            </div>
          </div>
          <button type="button" className="icon-close" onClick={onClose} aria-label="Tutup"><X size={18} /></button>
        </div>

        <div className="modal-body" ref={bodyRef}>
          <ol className="step-indicator" style={{ listStyle: 'none', padding: 0 }}>
            {STEPS.map((label, i) => (
              <li key={label} aria-current={step === i + 1 ? 'step' : undefined} className={`step-pill ${step === i + 1 ? 'active' : step > i + 1 ? 'done' : ''}`}>
                {i + 1}. {label}
              </li>
            ))}
          </ol>

          <SignInError error={error} />

          {step === 1 && (
            <div>
              <div className="booking-inline-stay-bar">
                <div className="booking-inline-field">
                  <label htmlFor="modal-checkin">Check-in</label>
                  <input
                    id="modal-checkin" type="date" value={checkIn} min={wibDate()}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (next) onUpdateSearchParams({ checkIn: next, checkOut: next >= checkOut ? addDays(next, 1) : checkOut });
                    }}
                  />
                </div>
                <div className="booking-inline-field">
                  <label htmlFor="modal-checkout">Check-out</label>
                  <input
                    id="modal-checkout" type="date" value={checkOut} min={addDays(checkIn, 1)}
                    onChange={(e) => e.target.value > checkIn && onUpdateSearchParams({ checkOut: e.target.value })}
                  />
                </div>
                {[['Kamar', 'roomsCount', 1, 5], ['Dewasa', 'adults', 1, 10], ['Anak', 'children', 0, 6]].map(([label, key, min, max]) => (
                  <div className="booking-inline-field" key={key}>
                    <label htmlFor={`modal-${key}`}>{label}</label>
                    <select id={`modal-${key}`} value={searchParams[key]} onChange={(e) => onUpdateSearchParams({ [key]: Number(e.target.value) })}>
                      {range(min, max).map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                ))}
              </div>

              {tooManyGuests && (
                <div className="alert-box alert-error" role="alert">
                  {roomsCount} kamar tipe ini memuat paling banyak {capacity} tamu. Tambah jumlah kamar atau pilih tipe yang lebih besar.
                </div>
              )}
              {soldOut && (
                <div className="alert-box alert-error" role="alert">
                  {remainingUnits === 0 ? 'Kamar ini penuh pada tanggal tersebut.' : `Tersisa ${remainingUnits} kamar pada tanggal tersebut.`} Ganti tanggal atau pilih tipe lain.
                </div>
              )}

              <h4 className="booking-subhead">Pilih tarif</h4>
              <div className="rate-options" role="radiogroup" aria-label="Pilih tarif" style={{ marginBottom: 20 }}>
                {RATE_PLANS.map((plan) => (
                  <button key={plan.id} type="button" role="radio" aria-checked={ratePlan === plan.id} className={`rate-option ${ratePlan === plan.id ? 'selected' : ''}`} onClick={() => setRatePlan(plan.id)}>
                    <div>
                      <span className="rate-option-name">
                        {plan.label}{plan.id === 'member_rate' && ` ${tier.name} (-${tier.discountPct}%)`}
                      </span>
                      <span className="rate-option-sub">{plan.desc}</span>
                    </div>
                    <span className="rate-option-price tabular">{formatIDR(planPrice(plan))} / malam</span>
                  </button>
                ))}
              </div>

              {quoteError && (
                <div className="alert-box alert-error" role="alert">
                  {quoteError.message}
                  {quoteError.code === 'member_required' && (
                    <div style={{ marginTop: 10 }}>
                      <button type="button" className="btn btn-gold btn-sm" onClick={onOpenMembership}>Daftar member gratis</button>
                    </div>
                  )}
                </div>
              )}
              <h4 className="booking-subhead">Tambahan (opsional)</h4>
              <div style={{ display: 'grid', gap: 10, marginBottom: 20 }}>
                {BOOKING_ADDONS.map((addon) => {
                  const checked = addons.includes(addon.id);
                  return (
                    <label key={addon.id} className={`addon-row ${checked ? 'selected' : ''}`}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, fontWeight: 600, minWidth: 0 }}>
                        <input
                          type="checkbox" checked={checked}
                          onChange={() => setAddons((prev) => (checked ? prev.filter((id) => id !== addon.id) : [...prev, addon.id]))}
                          style={{ width: 18, height: 18, accentColor: 'var(--brand)', flexShrink: 0 }}
                        />
                        {addon.label}
                      </span>
                      <strong className="tabular" style={{ fontSize: 13.5, whiteSpace: 'nowrap' }}>+{formatIDR(addon.price)}</strong>
                    </label>
                  );
                })}
              </div>

              <details className="promo-collapse-wrap" open={Boolean(promoCode || promoError) || undefined}>
                <summary className="promo-collapse-trigger">{promoCode ? `Promo ${promoCode} dipakai` : 'Punya kode promo?'}</summary>
                <div className="promo-collapse-panel">
                  <div className="promo-input-row">
                    <input type="text" value={promoInput} onChange={(e) => setPromoInput(e.target.value.toUpperCase())} placeholder="Kode promo" aria-label="Kode promo" />
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => { setPromoError(''); setPromoCode(promoInput.trim()); }}>Pakai</button>
                  </div>
                  <div className="promo-chip-row">
                    {PUBLIC_PROMOS.map((code) => (
                      <button key={code} type="button" className="promo-mini-chip" onClick={() => { setPromoError(''); setPromoInput(code); setPromoCode(code); }}>{code}</button>
                    ))}
                    {promoCode && <button type="button" className="promo-mini-chip" onClick={() => { setPromoCode(''); setPromoInput(''); }}>Hapus promo</button>}
                  </div>
                  {promoError && <div role="alert" style={{ fontSize: 12.5, color: 'var(--danger)', fontWeight: 600 }}>{promoError}</div>}
                </div>
              </details>

              {quote && <div className="price-box tabular"><PriceDetails quote={quote} room={room} params={searchParams} /></div>}

              <StepFooter quote={quote} failed={Boolean(quoteError)}>
                <button type="button" className="btn btn-primary btn-lg" disabled={!quote || tooManyGuests || soldOut} onClick={() => goTo(2)}>
                  Isi data tamu
                </button>
              </StepFooter>
            </div>
          )}

          {step === 2 && (
            <form onSubmit={(e) => { e.preventDefault(); goTo(3); }}>
              <div className="form-grid" style={{ marginBottom: 18 }}>
                <div className="form-field">
                  <label htmlFor="guest-name">Nama lengkap (sesuai KTP/paspor)</label>
                  <input id="guest-name" type="text" autoComplete="name" required minLength={2} maxLength={120} value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} />
                </div>
                <div className="form-field">
                  <label htmlFor="guest-phone">Nomor WhatsApp</label>
                  <input id="guest-phone" type="tel" autoComplete="tel" required minLength={8} maxLength={32} pattern="[\d\+\(\)\-\s]{8,}" title="Isi nomor telepon, minimal 8 angka" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} placeholder="0812 3456 7890" />
                </div>
                <div className="form-field full">
                  <label htmlFor="guest-email">Email (dipakai untuk mengecek pesanan)</label>
                  <input id="guest-email" type="email" autoComplete="email" required maxLength={160} value={guest.email} onChange={(e) => setGuest({ ...guest, email: e.target.value })} placeholder="nama@email.com" />
                </div>
                <div className="form-field full">
                  <label htmlFor="special-req">Permintaan khusus (opsional, sesuai ketersediaan)</label>
                  <div className="quick-req-chips" style={{ marginBottom: 8 }}>
                    {QUICK_REQUESTS.map((label) => {
                      const on = guest.request.split(' · ').includes(label);
                      return (
                        <button key={label} type="button" aria-pressed={on} className={`quick-req-chip ${on ? 'active' : ''}`} onClick={() => toggleRequest(label)}>
                          {on && <Check size={11} />} {label}
                        </button>
                      );
                    })}
                  </div>
                  <input id="special-req" type="text" maxLength={500} value={guest.request} onChange={(e) => setGuest({ ...guest, request: e.target.value })} />
                </div>
              </div>
              <StepFooter quote={quote} failed={Boolean(quoteError)} onBack={() => goTo(1)}>
                <button type="submit" className="btn btn-primary btn-lg" disabled={!quote}>Pilih cara bayar</button>
              </StepFooter>
            </form>
          )}

          {step === 3 && (
            <div>
              <h4 className="booking-subhead">Cara bayar</h4>
              {!payOptions.onlinePaymentEnabled && (
                <div className="alert-box alert-info">Pembayaran online belum dibuka. Pesanan langsung terkonfirmasi dan dibayar di hotel saat check-in.</div>
              )}
              <div className="payment-channel-grid" role="radiogroup" aria-label="Cara bayar">
                {payOptions.channels.map((opt) => {
                  const Icon = CHANNEL_ICONS[opt.group] || Building2;
                  return (
                    <button key={opt.id} type="button" role="radio" aria-checked={channelId === opt.id} className={`payment-channel-card ${channelId === opt.id ? 'selected' : ''}`} onClick={() => setChannelId(opt.id)}>
                      <span className="payment-channel-icon"><Icon size={16} /></span>
                      <span className="payment-channel-text">
                        <span className="payment-channel-title">{opt.label}</span>
                        <span className="payment-channel-sub">{opt.sub}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="price-box tabular" style={{ marginTop: 18 }}>
                <div style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 8 }}>
                  <strong>{guest.name}</strong> · {guest.phone} · {guest.email}<br />
                  {adults} dewasa{children > 0 && `, ${children} anak`} · {RATE_PLANS.find((p) => p.id === ratePlan)?.label}
                </div>
                {quote && <PriceDetails quote={quote} room={room} params={searchParams} />}
                <p style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.55 }}>
                  Bisa dibatalkan sendiri sampai sehari sebelum check-in.{' '}
                  {channel.id !== 'pay_at_hotel' && 'Kamar ditahan sampai batas waktu bayar, lalu dilepas otomatis. '}
                  {isMember && quote ? `${quote.pointsEarned.toLocaleString('id-ID')} poin masuk setelah pembayaran lunas.` : ''}
                </p>
              </div>

              <StepFooter quote={quote} failed={Boolean(quoteError)} onBack={() => goTo(2)}>
                <button type="button" className="btn btn-gold btn-lg" disabled={busy || !quote} onClick={submit}>
                  {busy ? 'Memproses…' : `${auth.currentUser ? '' : 'Masuk Google & '}${channel.id === 'pay_at_hotel' ? 'Konfirmasi pesanan' : 'Lanjut bayar'}`}
                </button>
              </StepFooter>
            </div>
          )}

          {step === 4 && booking && (waiting || lapsed || booking.status === 'cancelled') && (
            <div className="payment-invoice-box">
              {lapsed || booking.status === 'cancelled' ? (
                <>
                  <span className="payment-invoice-kicker"><AlertTriangle size={13} /> Pesanan {booking.bookingCode} tidak aktif</span>
                  <p style={{ fontSize: 14, lineHeight: 1.6 }}>
                    {booking.status === 'cancelled' ? 'Pesanan ini sudah dibatalkan.' : 'Batas waktu bayar sudah lewat dan kamar dilepas. Jangan membayar tagihan ini; silakan pesan ulang.'}
                  </p>
                  <button type="button" className="btn btn-primary" onClick={() => { requestKey.current = newKey(); setResult(null); goTo(1); onBookingChanged?.(false); }}>Pesan ulang</button>
                </>
              ) : (
                <>
                  <div className="payment-invoice-head">
                    <div>
                      <span className="payment-invoice-kicker"><Clock size={12} /> Menunggu pembayaran · {payment?.channelLabel}</span>
                      <div className="payment-invoice-amount tabular">{formatIDR(payment?.amount)}</div>
                    </div>
                    <div style={{ textAlign: 'right' }} className="tabular">
                      <strong style={{ fontSize: 22 }} role="timer">{Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}</strong>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>Bayar sebelum {formatClockWib(booking.holdExpiresAt)}</div>
                    </div>
                  </div>
                  <p style={{ fontSize: 13.5, lineHeight: 1.6, margin: '10px 0' }}>
                    Kode pesanan <strong>{booking.bookingCode}</strong>. Kamar ditahan untuk Anda. E-voucher terbit setelah pembayaran kami terima.
                  </p>
                  {payment?.vaNumber && (
                    <div className="payment-va-row">
                      <div>
                        <span style={{ fontSize: 12, color: 'var(--muted)', display: 'block' }}>Nomor virtual account</span>
                        <strong className="tabular" style={{ fontSize: 18, letterSpacing: '0.06em' }}>{payment.vaNumber}</strong>
                      </div>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => copy('va', payment.vaNumber)}><Copy size={13} /> {copied === 'va' ? 'Tersalin' : 'Salin'}</button>
                    </div>
                  )}
                  {payment?.qrString && <div className="payment-qris-box"><QrBadge value={payment.qrString} size={180} label="QRIS pembayaran" /></div>}
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
                    {payment?.invoiceUrl && <a href={payment.invoiceUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary"><ExternalLink size={14} /> Buka halaman pembayaran</a>}
                    {payOptions.demo && <button type="button" className="btn btn-gold" disabled={busy} onClick={simulatePaid}><CheckCircle2 size={14} /> Demo: anggap sudah lunas</button>}
                    <button type="button" className="btn btn-outline" onClick={onOpenBookings}>Lihat di Pesanan Saya</button>
                  </div>
                </>
              )}
            </div>
          )}

          {step === 4 && booking?.status === 'confirmed' && (
            <div style={{ display: 'grid', gap: 16 }}>
              <div className="voucher-card printable-voucher">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                    <QrBadge value={booking.bookingCode} size={84} label={`QR ${booking.bookingCode}`} />
                    <div>
                      <div style={{ fontSize: 12, color: 'var(--gold-bright)', fontWeight: 700 }}>E-Voucher {booking.propertyName}{payOptions.demo && ' · CONTOH'}</div>
                      <div className="voucher-code">{booking.bookingCode}</div>
                      <button type="button" className="btn btn-outline btn-sm no-print" style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.24)' }} onClick={() => copy('code', booking.bookingCode)}>
                        <Copy size={13} /> {copied === 'code' ? 'Tersalin' : 'Salin kode'}
                      </button>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                    <span className="status-pill status-confirmed"><Check size={13} /> Terkonfirmasi</span>
                    <span className={`pay-status-chip tone-${payBadge.tone}`}>{payBadge.label}</span>
                  </div>
                </div>
                <div className="voucher-grid">
                  <div><span>Kamar &amp; tarif</span><strong>{booking.roomName} · {booking.ratePlanLabel}</strong></div>
                  <div><span>Atas nama</span><strong>{booking.guestName}</strong></div>
                  <div><span>Check-in</span><strong><Calendar size={12} style={{ display: 'inline', marginRight: 5 }} />{formatDate(booking.checkIn)}, mulai 14.00</strong></div>
                  <div><span>Check-out</span><strong>{formatDate(booking.checkOut)}, sampai 12.00</strong></div>
                  <div><span>Tamu</span><strong><Users size={12} style={{ display: 'inline', marginRight: 5 }} />{booking.roomsCount} kamar · {booking.adults} dewasa{booking.children > 0 ? `, ${booking.children} anak` : ''}</strong></div>
                  <div><span>Total</span><strong className="tabular" style={{ color: 'var(--gold-bright)', fontSize: 16 }}>{formatIDR(booking.totalPrice)}</strong></div>
                  {booking.addons?.length > 0 && <div style={{ gridColumn: '1 / -1' }}><span>Tambahan</span><strong>{booking.addons.join(' · ')}</strong></div>}
                </div>
              </div>

              <p className="no-print" style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.6 }}>
                Tunjukkan kode ini di resepsionis. Kami belum mengirim email otomatis, jadi simpan atau cetak halaman ini; e-voucher juga ada di Pesanan Saya.
                {result.pointsEarned > 0 && ` ${result.pointsEarned.toLocaleString('id-ID')} poin sudah masuk.`}
                {!result.pointsEarned && result.pointsPending > 0 && ` ${result.pointsPending.toLocaleString('id-ID')} poin masuk setelah pembayaran lunas.`}
              </p>

              <div className="voucher-toolkit no-print">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => window.print()}><Printer size={14} /> Cetak / PDF</button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => downloadBookingCalendarIcs(booking)}><Calendar size={14} /> Simpan ke kalender</button>
                <a href={buildWhatsAppVoucherUrl(booking, payment)} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm"><MessageCircle size={14} /> Bagikan di WhatsApp</a>
                <a href={getPropertyMapsUrl(booking.propertyId, booking.propertyName)} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm"><MapPin size={14} /> Peta</a>
              </div>
              <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-outline" onClick={onOpenBookings}>Pesanan Saya</button>
                <button type="button" className="btn btn-primary" onClick={onClose}>Selesai</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
