import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BedDouble, Bus, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, ExternalLink, Footprints, MapPin, Trophy, Users } from 'lucide-react';
import { EVENT_GROUPS, eventPlace } from '../data/eventPlaces.js';
import { getTier, memberNightlyRate, PADEL_MEMBER_DISCOUNT_PCT } from '../data/membership.js';
import { BPC_PADEL } from '../data/seedData.js';
import { ensureSignedIn } from '../firebase.js';
import { apiFetch } from '../lib/api.js';
import { eventHours, eventWhen, firstDay, googleCalendarUrl, hasEnded, isDated, isOnDay, longDate, monthDays, monthLabel, shiftMonth, upcoming, weekdayName } from '../lib/events.js';
import { formatDate, formatIDR } from '../lib/format.js';
import { useSaved } from '../lib/saved.js';
import { addDays, wibDate } from '../lib/wib.js';
import { EventRow, LifeRow, useWide } from './LifeParts.jsx';
import QrBadge from './QrBadge.jsx';
import SaveButton from './SaveButton.jsx';
import ShuttleScheduleBar from './ShuttleScheduleBar.jsx';
import SignInError from './SignInError.jsx';

const HOTEL_ID = 'grand-basko-hotel';
const NEEDS_SHUTTLE = new Set(['basko-city-mall', 'basko-city-resort']);
const PADEL_DAYS_AHEAD = 60;
const SHUTTLE_DAYS_AHEAD = 7;
const ROOM_TAX = 0.11;
const eventInUrl = () => new URLSearchParams(window.location.search).get('event') || '';

export default function EventsView({ events, rooms, registrations, user, memberProfile, onBookRoom, onBookPadel, onRefresh }) {
  const wide = useWide();
  const today = wibDate();
  const next = useMemo(() => upcoming(events)[0], [events]);
  const savedIds = useSaved().events;
  const hasSaved = events.some((e) => savedIds.includes(e.id));
  const [groupPick, setGroup] = useState('all');
  const group = groupPick === 'saved' && !hasSaved ? 'all' : groupPick;
  const [picked, setPicked] = useState(''); // tanggal pilihan tamu
  const [monthPick, setMonthPick] = useState('');
  const [openId, setOpenId] = useState(eventInUrl);

  useEffect(() => {
    const sync = () => setOpenId(eventInUrl());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  const linked = events.find((e) => e.id === openId);
  const startDay = linked && isDated(linked) ? firstDay(linked) : next && firstDay(next) > today ? firstDay(next) : today;
  const day = picked || startDay;
  const month = monthPick || day.slice(0, 7);
  const shown = events.filter((e) => group === 'all' || (group === 'saved' ? savedIds.includes(e.id) : eventPlace(e.mallId).group === group));
  const dayEvents = shown.filter((e) => isOnDay(e, day)).sort((a, b) => a.startIso.localeCompare(b.startIso));
  const undated = shown.filter((e) => !isDated(e));
  const nextShown = upcoming(shown).find((e) => firstDay(e) > day);
  const current = linked || (wide ? dayEvents[0] : null);

  function open(ev) {
    if (ev.id === openId) return;
    window.history[wide ? 'replaceState' : 'pushState']({}, '', `/event-padang?event=${encodeURIComponent(ev.id)}`);
    setOpenId(ev.id);
    if (!wide) window.scrollTo({ top: 0 });
  }
  function close() {
    window.history.replaceState({}, '', '/event-padang');
    setOpenId('');
  }
  function pickDay(d) {
    setPicked(d);
    setMonthPick(d.slice(0, 7));
    close();
  }

  const detail = current && (
    <EventDetail
      key={current.id}
      event={current}
      rooms={rooms}
      registration={registrations.find((r) => r.eventId === current.id && r.status === 'registered')}
      {...{ user, memberProfile, onBookRoom, onBookPadel, onRefresh }}
    />
  );

  if (!wide && linked) {
    return (
      <main id="top" className="lf-page">
        <button type="button" className="lf-back" onClick={close}><ArrowLeft size={18} /> Kalender event</button>
        {detail}
      </main>
    );
  }

  return (
    <main id="top" className="lf-page">
      <div className="lf-cal-layout">
        <div className="lf-cal-main">
          <div className="lf-cal-head">
            <h1>{monthLabel(month)}</h1>
            <button type="button" className="lf-round" aria-label="Bulan sebelumnya" onClick={() => setMonthPick(shiftMonth(month, -1))}><ChevronLeft size={20} /></button>
            <button type="button" className="lf-round" aria-label="Bulan berikutnya" onClick={() => setMonthPick(shiftMonth(month, 1))}><ChevronRight size={20} /></button>
          </div>
          <div className="lf-chips" role="group" aria-label="Pilih tempat">
            {EVENT_GROUPS.map((g) => <button key={g.id} type="button" aria-pressed={group === g.id} onClick={() => setGroup(g.id)}>{g.label}</button>)}
            {hasSaved && <button type="button" aria-pressed={group === 'saved'} onClick={() => setGroup('saved')}>Tersimpan</button>}
          </div>
          <div className="lf-cal">
            {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((d) => <div key={d} className="lf-cal-week">{d}</div>)}
            {monthDays(month).map((d) => {
              const list = shown.filter((e) => isOnDay(e, d));
              return (
                <button
                  key={d}
                  type="button"
                  className={`lf-cal-day ${d.slice(0, 7) !== month ? 'dim' : ''} ${d === day ? 'on' : ''} ${d === today ? 'today' : ''} ${list.length ? 'has' : ''}`}
                  aria-pressed={d === day}
                  aria-label={`${longDate(d)}${list.length ? `, ${list.length} event` : ''}`}
                  onClick={() => pickDay(d)}
                >
                  <b>{Number(d.slice(8))}</b>
                  {list.slice(0, 2).map((e) => <span key={e.id}>{e.title}</span>)}
                  {list.length > 2 && <small>+{list.length - 2} lagi</small>}
                </button>
              );
            })}
          </div>
        </div>

        <aside className="lf-cal-side">
          {(!wide || dayEvents.length !== 1) && !(wide && linked && !isDated(linked)) && (
            <section className="lf-stack">
              <h2>{longDate(day)}</h2>
              {dayEvents.map((e) => <EventRow key={e.id} event={e} onOpen={open} selected={wide && current?.id === e.id} />)}
              {!dayEvents.length && (
                <div className="lf-empty">
                  <CalendarDays size={22} aria-hidden="true" />
                  <span>Belum ada event di tanggal ini.</span>
                  {nextShown && <button type="button" className="btn btn-outline btn-sm" onClick={() => pickDay(firstDay(nextShown))}>Event berikutnya</button>}
                </div>
              )}
            </section>
          )}
          {wide && detail}
          {undated.length > 0 && (
            <section className="lf-stack">
              <h2>Tanggal menyusul</h2>
              {undated.map((e) => <EventRow key={e.id} event={e} onOpen={open} selected={wide && current?.id === e.id} />)}
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}

function EventDetail({ event: ev, rooms, registration, user, memberProfile, onBookRoom, onBookPadel, onRefresh }) {
  const [shuttleOpen, setShuttleOpen] = useState(false);
  const place = eventPlace(ev.mallId);
  const today = wibDate();
  const ended = hasEnded(ev);
  const day = isDated(ev) && !ended ? [firstDay(ev), today].sort()[1] : '';
  const padelDay = day && addDays(day, 1);
  const tier = getTier(memberProfile?.tier);
  const room = rooms.filter((r) => r.propertyId === HOTEL_ID && Number(r.basePrice) > 0).sort((a, b) => a.basePrice - b.basePrice)[0];
  const roomPrice = room ? memberNightlyRate(room.basePrice, tier.name) : 0;
  const padelPrice = Math.round((BPC_PADEL.sessions[0].price * (100 - PADEL_MEMBER_DISCOUNT_PCT)) / 100);
  const padelOpen = padelDay && padelDay <= addDays(today, PADEL_DAYS_AHEAD);
  const shuttleOk = day && day <= addDays(today, SHUTTLE_DAYS_AHEAD);
  const total = Math.round(roomPrice * (1 + ROOM_TAX)) + (padelOpen ? padelPrice : 0);
  const rateNote = memberProfile?.active ? `tarif ${tier.name}` : 'tarif member';

  const calendarUrl = ended ? '' : googleCalendarUrl(ev);
  const signup = <EventSignup event={ev} registration={registration} calendarUrl={calendarUrl} {...{ user, memberProfile, onRefresh }} />;

  return (
    <article className="lf-detail">
      <div className="lf-detail-media">
        <img className="lf-detail-photo" src={place.image} alt={place.name} />
        <SaveButton kind="events" id={ev.id} name={ev.title} />
      </div>
      <div>
        {ev.sample && <em className="lf-tag">Contoh</em>}
        <h2 className="lf-detail-title">{ev.title}</h2>
        <p className="lf-muted">{eventWhen(ev)} · {place.name}</p>
      </div>

      {registration && signup}

      {day && room && (
        <>
          <h3>Sekalian saja</h3>
          <div className="lf-card">
            <LifeRow icon={BedDouble} title={`Menginap ${weekdayName(day)} malam`} sub={`${room.name.replace(" Room", "")}, ${rateNote}`} side={roomPrice.toLocaleString('id-ID')} onClick={() => onBookRoom({ room, day })} />
            {NEEDS_SHUTTLE.has(ev.mallId) ? (
              <LifeRow
                icon={Bus}
                title="Shuttle dari hotel"
                sub={shuttleOk ? 'Pilih jam dan kursi' : `Bisa dipesan mulai ${formatDate(addDays(day, -SHUTTLE_DAYS_AHEAD))}`}
                side="Gratis"
                onClick={() => setShuttleOpen((v) => !v)}
                disabled={!shuttleOk}
                aria-expanded={shuttleOpen}
              />
            ) : (
              <LifeRow icon={Footprints} title="Jalan kaki dari hotel" sub="Satu kawasan, sekitar 45 m" />
            )}
            {padelOpen && <LifeRow icon={Trophy} title={`Padel ${weekdayName(padelDay)} pagi`} sub={`1 jam, ${rateNote}`} side={padelPrice.toLocaleString('id-ID')} onClick={() => onBookPadel(padelDay)} />}
          </div>
          {shuttleOpen && <ShuttleScheduleBar key={day} compact defaultExpanded highlightOrigin="hotel" initialDate={day} user={user} memberProfile={memberProfile} onBooked={onRefresh} />}
          <div className="lf-black lf-total">
            <div>
              <small>{padelOpen ? 'Kamar + padel, termasuk pajak kamar' : 'Kamar, termasuk pajak'}</small>
              <strong className="tabular">{formatIDR(total)}</strong>
              {padelOpen && <small>Kamar dulu, lalu pilih jam padel</small>}
            </div>
            <button type="button" className="btn btn-gold" onClick={() => onBookRoom({ room, day, padelDay: padelOpen ? padelDay : '' })}>{padelOpen ? 'Pesan semua' : 'Pesan kamar'}</button>
          </div>
        </>
      )}

      {!registration && signup}

      <div className="lf-about">
        <h3>Tentang event</h3>
        <p>{ev.desc}</p>
        <p><MapPin size={15} aria-hidden="true" /> {ev.location}</p>
        {isDated(ev) && <p><CalendarDays size={15} aria-hidden="true" /> {ev.dateLabel || eventHours(ev)}</p>}
        {ev.ctaNote && <p className="lf-gold">{ev.ctaNote}</p>}
        <div className="lf-actions">
          {registration && calendarUrl && <a className="btn btn-outline" href={calendarUrl} target="_blank" rel="noopener noreferrer"><CalendarPlus size={16} /> Google Calendar</a>}
          {ev.externalUrl && <a className="btn btn-outline" href={ev.externalUrl} target="_blank" rel="noopener noreferrer">Info <ExternalLink size={14} /></a>}
        </div>
      </div>
    </article>
  );
}

function EventSignup({ event: ev, registration, calendarUrl, user, memberProfile, onRefresh }) {
  const [open, setOpen] = useState(false);
  const [seats, setSeats] = useState(1);
  const [name, setName] = useState(null); // null = belum disentuh, pakai data profil
  const [phone, setPhone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const nameValue = name ?? (memberProfile?.name || user?.displayName || '');
  const phoneValue = phone ?? (memberProfile?.whatsapp || '');
  const quota = Number(ev.quota) || 0;
  const left = quota ? Math.max(0, quota - (Number(ev.registeredSeats) || 0)) : null;

  async function send(action, body) {
    setBusy(true);
    setError(null);
    try {
      if (!(await ensureSignedIn())) return;
      await apiFetch(`/api/events/${encodeURIComponent(ev.id)}/${action}`, { method: 'POST', requireAuth: true, body });
      setOpen(false);
      setConfirmCancel(false);
      await onRefresh?.();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (hasEnded(ev)) return <div className="lf-empty">Event ini sudah selesai.</div>;
  if (!isDated(ev)) return <div className="lf-empty">Tanggal belum pasti. Pendaftaran dibuka setelah tanggal diumumkan.</div>;

  if (registration) {
    return (
      <div className="lf-card lf-ticket">
        <QrBadge value={registration.code} size={84} label={`Kode event ${registration.code}`} />
        <div>
          <b className="lf-ok">Sudah terdaftar</b>
          <strong className="tabular">{registration.code}</strong>
          <small>{registration.name} · {registration.seats} orang</small>
          {confirmCancel ? (
            <span className="lf-actions">
              <button type="button" className="btn btn-outline btn-sm lf-danger" disabled={busy} onClick={() => send('cancel')}>Ya, batalkan</button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirmCancel(false)}>Tidak</button>
            </span>
          ) : (
            <button type="button" className="lf-link" onClick={() => setConfirmCancel(true)}>Batal daftar</button>
          )}
        </div>
        <SignInError error={error} />
      </div>
    );
  }

  if (!open) {
    return (
      <div className="lf-two">
        <a className="btn btn-outline" href={calendarUrl} target="_blank" rel="noopener noreferrer"><CalendarPlus size={17} /> Kalender</a>
        <button type="button" className="btn btn-night" disabled={left === 0} onClick={() => setOpen(true)}>
          {left === 0 ? 'Kuota penuh' : <>Daftar event{left !== null && ` · sisa ${left}`}</>}
        </button>
      </div>
    );
  }
  return (
    <form className="lf-card lf-signup" onSubmit={(e) => { e.preventDefault(); send('register', { name: nameValue, phone: phoneValue, seats }); }}>
      <label>Nama<input type="text" value={nameValue} onChange={(e) => setName(e.target.value)} required minLength={2} autoComplete="name" /></label>
      <label>WhatsApp (boleh kosong)<input type="tel" value={phoneValue} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" /></label>
      <div className="lf-seats">
        <span><Users size={16} aria-hidden="true" /> Jumlah orang</span>
        <button type="button" className="lf-round" aria-label="Kurangi orang" onClick={() => setSeats((n) => Math.max(1, n - 1))}>−</button>
        <b className="tabular">{seats}</b>
        <button type="button" className="lf-round" aria-label="Tambah orang" onClick={() => setSeats((n) => Math.min(6, left ?? 6, n + 1))}>+</button>
      </div>
      <SignInError error={error} />
      <div className="lf-actions">
        <button type="submit" className="btn btn-night" disabled={busy}>{busy ? 'Mendaftar…' : 'Kirim pendaftaran'}</button>
        <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>Batal</button>
      </div>
    </form>
  );
}
