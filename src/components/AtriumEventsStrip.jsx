import React from 'react';
import { Calendar, MapPin, ExternalLink, Sparkles } from 'lucide-react';

function buildGoogleCalendarUrl(ev) {
  const toGcalStamp = (iso) => {
    const d = iso ? new Date(iso) : null;
    if (!d || Number.isNaN(d.getTime())) return '';
    return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  };
  const start = toGcalStamp(ev.startIso);
  const end = toGcalStamp(ev.endIso);
  // Tanpa tanggal pasti, tombol kalender disembunyikan daripada menebak tanggal.
  if (!start || !end) return '';
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${ev.title} — Basko Padang`,
    dates: `${start}/${end}`,
    details: `${ev.desc}${ev.ctaNote ? `\n\n${ev.ctaNote}` : ''}`,
    location: ev.location || 'Basko Padang, Sumatera Barat'
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export default function AtriumEventsStrip({ mallName, events = [] }) {
  if (!events.length) return null;

  return (
    <div className="atrium-events-shell">
      <div style={{ marginBottom: 16 }}>
        <span className="section-kicker" style={{ marginBottom: 4 }}>
          <Calendar size={12} style={{ display: 'inline', marginRight: 5, verticalAlign: '-1px' }} />
          Agenda mal
        </span>
        <h3 style={{ margin: 0, fontSize: 21, fontWeight: 800 }}>
          Acara di {mallName}
        </h3>
      </div>

      <div className="atrium-events-grid">
        {events.map((ev) => (
          <article key={ev.id || ev.title} className="atrium-event-card">
            <div className="atrium-event-top">
              {ev.sample ? <span className="sample-tag">CONTOH</span> : <span className="promo-tag" style={{ marginBottom: 0 }}>{ev.category || 'ACARA'}</span>}
              <span className="atrium-event-date">{ev.dateLabel}</span>
            </div>
            <h4>{ev.title}</h4>
            <p className="atrium-event-loc">
              <MapPin size={13} color="var(--brand)" style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{ev.location}</span>
            </p>
            <p className="atrium-event-desc">{ev.desc}</p>
            <div className="atrium-event-foot">
              <span className="atrium-event-note">
                <Sparkles size={12} color="var(--gold)" /> {ev.ctaNote || 'Terbuka untuk umum'}
              </span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {ev.externalUrl && (
                  <a
                    href={ev.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tenant-ext-link"
                  >
                    Info <ExternalLink size={11} />
                  </a>
                )}
                {buildGoogleCalendarUrl(ev) && (
                <a
                  href={buildGoogleCalendarUrl(ev)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-outline btn-sm"
                >
                  <Calendar size={12} /> Google Calendar
                </a>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
