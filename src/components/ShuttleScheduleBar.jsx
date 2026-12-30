import React, { useState, useMemo } from 'react';
import { Bus, Clock, MapPin, ChevronDown, ChevronUp, MessageCircle, ArrowLeftRight, Sparkles } from 'lucide-react';
import { FREE_SHUTTLE_INFO, getNextShuttleDeparture } from '../data/shuttleSchedule.js';

export default function ShuttleScheduleBar({ compact = false, defaultExpanded = false, highlightOrigin = 'hotel' }) {
  const [expanded, setExpanded] = useState(defaultExpanded || !compact);
  const [activeRouteId, setActiveRouteId] = useState(
    highlightOrigin === 'bcm' ? 'bcm-to-hotel' : 'hotel-to-bcm'
  );

  const nextDepartures = useMemo(() => {
    const now = new Date();
    return {
      'hotel-to-bcm': getNextShuttleDeparture(FREE_SHUTTLE_INFO.routes[0].departures, now),
      'bcm-to-hotel': getNextShuttleDeparture(FREE_SHUTTLE_INFO.routes[1].departures, now)
    };
  }, []);

  const primaryNext = nextDepartures[activeRouteId] || nextDepartures['hotel-to-bcm'];
  const waHref = `https://wa.me/${FREE_SHUTTLE_INFO.conciergeWa}?text=${encodeURIComponent(
    'Halo Concierge Basko Padang, saya ingin konfirmasi kursi Basko Free Shuttle (Grand Basko Hotel / BGM ⇄ Basko City Mall).'
  )}`;

  return (
    <div className={`shuttle-shell ${compact ? 'shuttle-compact' : ''}`}>
      <div className="shuttle-header">
        <div className="shuttle-title-wrap">
          <div className="shuttle-icon-badge" aria-hidden="true">
            <Bus size={18} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="shuttle-free-pill">
                <Sparkles size={11} /> {FREE_SHUTTLE_INFO.fareLabel}
              </span>
              <span className="shuttle-meta-pill">
                <Clock size={11} /> Tiap 90 Menit · {FREE_SHUTTLE_INFO.durationLabel}
              </span>
            </div>
            <h3 className="shuttle-heading">
              Free Shuttle Transport · Grand Basko Hotel / BGM <ArrowLeftRight size={15} style={{ display: 'inline', verticalAlign: 'middle', margin: '0 3px', color: 'var(--gold)' }} /> Basko City Mall
            </h3>
            <p className="shuttle-sub">
              Armada AC gratis setiap jam tertentu untuk tamu hotel, pengunjung mall, pemain BPC Padel, &amp; Member Basko Privilege.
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
                <>Jadwal Lengkap <ChevronDown size={14} /></>
              )}
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="shuttle-body">
          <div className="shuttle-routes-grid">
            {FREE_SHUTTLE_INFO.routes.map((route) => {
              const nextInfo = nextDepartures[route.id];
              const isSelected = activeRouteId === route.id;
              return (
                <div
                  key={route.id}
                  className={`shuttle-route-card ${isSelected ? 'active' : ''}`}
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
                      return (
                        <span key={time} className={`shuttle-time-chip ${isNext ? 'next' : ''}`}>
                          {time}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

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
              <MessageCircle size={14} /> Konfirmasi Kursi Shuttle
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
