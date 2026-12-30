import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Clock,
  MapPin,
  ChevronDown,
  ChevronUp,
  MessageCircle,
  ArrowLeftRight,
  Sparkles,
  CheckCircle2,
  Ticket,
  Copy
} from 'lucide-react';
import { FREE_SHUTTLE_INFO, FREE_SHUTTLE_CAPACITY, getNextShuttleDeparture } from '../data/shuttleSchedule.js';
import { ensureSignedIn } from '../firebase.js';
import { apiFetch } from '../lib/api.js';
import { formatDate } from '../lib/format.js';
import { addDays, wibDate } from '../lib/wib.js';
import SignInError from './SignInError.jsx';
import QrBadge from './QrBadge.jsx';

export default function ShuttleScheduleBar({ compact = false, defaultExpanded = false, highlightOrigin = 'hotel', initialDate = '', user, memberProfile, onBooked }) {
  const [expanded, setExpanded] = useState(defaultExpanded || !compact);
  const [activeRouteId, setActiveRouteId] = useState(
    highlightOrigin === 'bcm' ? 'bcm-to-hotel' : 'hotel-to-bcm'
  );
  // Sesudah keberangkatan terakhir, langsung tampilkan jadwal besok.
  const [date, setDate] = useState(() => initialDate || (FREE_SHUTTLE_INFO.routes.every((r) => getNextShuttleDeparture(r.departures).isTomorrow) ? addDays(wibDate(), 1) : wibDate()));
  const [availability, setAvailability] = useState({});
  const [selectedSlot, setSelectedSlot] = useState(null); // { routeId, time }
  const [seats, setSeats] = useState(1);
  const [passengerName, setPassengerName] = useState(memberProfile?.name || user?.displayName || '');
  const [passengerPhone, setPassengerPhone] = useState(memberProfile?.whatsapp || '');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [boardingPass, setBoardingPass] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const nextDepartures = useMemo(() => {
    const now = new Date();
    return {
      'hotel-to-bcm': getNextShuttleDeparture(FREE_SHUTTLE_INFO.routes[0].departures, now),
      'bcm-to-hotel': getNextShuttleDeparture(FREE_SHUTTLE_INFO.routes[1].departures, now)
    };
  }, []);

  const loadAvailability = useCallback(async (targetDate) => {
    try {
      const res = await apiFetch(`/api/shuttle/availability?date=${encodeURIComponent(targetDate)}`);
      if (res?.seatsBySlot) setAvailability(res.seatsBySlot);
    } catch {
      // sisa kursi tidak diketahui; server tetap memeriksa saat memesan
    }
  }, []);

  useEffect(() => {
    if (expanded) {
      loadAvailability(date);
    }
  }, [expanded, date, loadAvailability]);

  useEffect(() => {
    if (memberProfile?.name && !passengerName) setPassengerName(memberProfile.name);
    if (memberProfile?.whatsapp && !passengerPhone) setPassengerPhone(memberProfile.whatsapp);
  }, [memberProfile, passengerName, passengerPhone]);

  const primaryNext = nextDepartures[activeRouteId] || nextDepartures['hotel-to-bcm'];
  const waHref = `https://wa.me/${FREE_SHUTTLE_INFO.conciergeWa}?text=${encodeURIComponent(
    'Halo Concierge Basko Lifestyle, saya ingin konfirmasi kursi Basko Free Shuttle (Grand Basko Hotel / BGM ⇄ Basko City Mall).'
  )}`;

  // Jam keberangkatan dibandingkan dengan jam Padang, bukan jam perangkat.
  const wibNow = new Date(Date.now() + 7 * 3600 * 1000).toISOString();
  const isPast = (time) => `${date}T${time}` <= wibNow.slice(0, 16);

  function getRemainingSeats(routeId, time) {
    const key = `${routeId}_${time}`;
    const booked = Number(availability[key]) || 0;
    return Math.max(0, FREE_SHUTTLE_CAPACITY - booked);
  }

  async function handleBookSeat(e) {
    e.preventDefault();
    if (!selectedSlot) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const currentUser = await ensureSignedIn();
      if (!currentUser) return;

      const res = await apiFetch('/api/shuttle/book', {
        method: 'POST',
        requireAuth: true,
        body: {
          date,
          routeId: selectedSlot.routeId,
          departureTime: selectedSlot.time,
          seats,
          passengerName: (passengerName || currentUser.displayName || 'Tamu Basko').trim(),
          passengerPhone: passengerPhone.trim()
        }
      });
      setBoardingPass(res.reservation);
      setSelectedSlot(null);
      loadAvailability(date);
      onBooked?.();
    } catch (err) {
      setErrorMsg(err);
    } finally {
      setSubmitting(false);
    }
  }

  const selectedRouteObj = selectedSlot
    ? FREE_SHUTTLE_INFO.routes.find((r) => r.id === selectedSlot.routeId)
    : null;

  return (
    <div className={`shuttle-shell ${compact ? 'shuttle-compact' : ''}`}>
      <div className="shuttle-header">
        <div className="shuttle-title-wrap">
          <div className="shuttle-thumb-wrap">
            <img
              src="/images/basko-free-shuttle.jpg"
              alt="Armada Basko Free Shuttle Executive AC"
              loading="lazy"
            />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="shuttle-free-pill">
                <Sparkles size={11} /> {FREE_SHUTTLE_INFO.fareLabel}
              </span>
              <span className="shuttle-meta-pill">
                <Clock size={11} /> {FREE_SHUTTLE_INFO.durationLabel}
              </span>
            </div>
            <h3 className="shuttle-heading">
              Free Shuttle · Grand Basko Hotel / BGM <ArrowLeftRight size={15} style={{ display: 'inline', verticalAlign: 'middle', margin: '0 3px', color: 'var(--gold)' }} /> Basko City Mall
            </h3>
            <p className="shuttle-sub">
              Gratis untuk tamu hotel, pengunjung mal, pemain padel, dan member.
            </p>
          </div>
        </div>

        <div className="shuttle-header-right">
          <div className="shuttle-next-pill tabular">
            <span className="shuttle-next-label">
              {primaryNext.isTomorrow ? 'Besok Mulai' : 'Berangkat Berikutnya'}
            </span>
            <strong>{primaryNext.time} WIB</strong>
          </div>
          {compact && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
            >
              {expanded ? (
                <>Tutup Jadwal <ChevronUp size={14} /></>
              ) : (
                <>Jadwal &amp; Pesan Kursi <ChevronDown size={14} /></>
              )}
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="shuttle-body">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: 'rgba(248, 244, 234, 0.85)', fontWeight: 600 }}>
              Pilih jam keberangkatan untuk memesan 1–4 kursi:
            </span>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--gold-bright)', fontWeight: 700 }}>
              Tanggal:
              <input
                type="date"
                aria-label="Tanggal keberangkatan shuttle"
                min={wibDate()}
                max={addDays(wibDate(), 7)}
                value={date}
                onChange={(e) => {
                  if (!e.target.value) return;
                  setDate(e.target.value);
                  setSelectedSlot(null);
                }}
                style={{ border: '1px solid rgba(212,169,78,0.45)', borderRadius: 8, padding: '4px 8px', fontSize: 12, fontWeight: 700, background: 'rgba(255,255,255,0.1)', color: '#fff' }}
              />
            </label>
          </div>

          <div className="shuttle-routes-grid">
            {FREE_SHUTTLE_INFO.routes.map((route) => {
              const nextInfo = nextDepartures[route.id];
              const isSelectedRoute = activeRouteId === route.id;
              return (
                <div
                  key={route.id}
                  className={`shuttle-route-card ${isSelectedRoute ? 'active' : ''}`}
                  onClick={() => setActiveRouteId(route.id)}
                >
                  <div className="shuttle-route-top">
                    <strong>{route.directionLabel}</strong>
                    <span className="shuttle-next-tag tabular">
                      {nextInfo.isTomorrow ? `Besok ${nextInfo.time}` : `Berikutnya ${nextInfo.time} WIB`}
                    </span>
                  </div>
                  <div className="shuttle-pickup">
                    <MapPin size={13} color="var(--brand)" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>
                      <strong>Titik Jemput:</strong> {route.pickupPoint}
                    </span>
                  </div>
                  <div className="shuttle-times-grid tabular">
                    {route.departures.map((time) => {
                      const isNext = !nextInfo.isTomorrow && nextInfo.time === time;
                      const rem = getRemainingSeats(route.id, time);
                      const isChosen = selectedSlot?.routeId === route.id && selectedSlot?.time === time;
                      return (
                        <button
                          key={time}
                          type="button"
                          disabled={rem <= 0 || isPast(time)}
                          className={`shuttle-time-chip ${isNext ? 'next' : ''} ${isChosen ? 'chosen' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveRouteId(route.id);
                            setBoardingPass(null);
                            setErrorMsg('');
                            setSelectedSlot({ routeId: route.id, time });
                          }}
                          title={`${rem} dari ${FREE_SHUTTLE_CAPACITY} kursi tersedia`}
                        >
                          <span>{time}</span>
                          <small className="shuttle-seat-count">{isPast(time) ? 'Lewat' : rem > 0 ? `${rem} kursi` : 'Penuh'}</small>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <SignInError error={errorMsg} style={{ marginBottom: 0 }} />

          {/* Inline 1-Tap Free Seat Reservation Form */}
          {selectedSlot && selectedRouteObj && (
            <form className="shuttle-book-drawer" onSubmit={handleBookSeat}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: '#fff' }}>
                  <Ticket size={14} style={{ display: 'inline', marginRight: 6, color: 'var(--gold-bright)', verticalAlign: 'middle' }} />
                  Pesan kursi: {selectedRouteObj.directionLabel} · <span style={{ color: 'var(--gold-bright)' }}>{formatDate(date)}, {selectedSlot.time} WIB</span>
                </div>
                <span className="shuttle-free-pill">Gratis</span>
              </div>

              <div className="shuttle-book-grid">
                <input
                  type="text"
                  required
                  placeholder="Nama Penumpang"
                  value={passengerName}
                  onChange={(e) => setPassengerName(e.target.value)}
                />
                <input
                  type="tel"
                  placeholder="No. WhatsApp (Opsional)"
                  value={passengerPhone}
                  onChange={(e) => setPassengerPhone(e.target.value)}
                />
                <select value={seats} onChange={(e) => setSeats(Number(e.target.value))} aria-label="Jumlah kursi">
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>{n} kursi</option>
                  ))}
                </select>
                <button type="submit" className="btn btn-gold btn-sm" disabled={submitting}>
                  {submitting ? 'Memproses…' : 'Pesan kursi'}
                </button>
              </div>
            </form>
          )}

          {/* Instant Free Shuttle Boarding Pass */}
          {boardingPass && (
            <div className="shuttle-pass-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                  <QrBadge value={boardingPass.passCode} size={74} label={`QR Boarding Pass ${boardingPass.passCode}`} />
                  <div>
                    <span style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#86efac', fontWeight: 800 }}>
                      <CheckCircle2 size={12} style={{ display: 'inline', marginRight: 4 }} /> Kursi shuttle terdaftar
                    </span>
                    <div style={{ fontSize: 17, fontWeight: 800, color: '#fff', marginTop: 2 }}>
                      {boardingPass.passCode} · {boardingPass.routeLabel}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'rgba(248, 244, 234,0.9)', marginTop: 2 }}>
                      {formatDate(boardingPass.date)} pukul <strong>{boardingPass.departureTime} WIB</strong> · {boardingPass.seats} Kursi · {boardingPass.passengerName}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.28)' }}
                  onClick={() => {
                    navigator.clipboard?.writeText(boardingPass.passCode).catch(() => {});
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 2000);
                  }}
                >
                  <Copy size={13} /> {copiedCode ? 'Tersalin!' : 'Salin Kode'}
                </button>
              </div>
            </div>
          )}

          <div className="shuttle-footer-bar">
            <div style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.55 }}>
              <strong>Cara Naik:</strong> {FREE_SHUTTLE_INFO.boardingNote} ({FREE_SHUTTLE_INFO.fleetNote})
            </div>
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-gold btn-sm"
              style={{ flexShrink: 0 }}
            >
              <MessageCircle size={14} /> Tanya via WhatsApp
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
