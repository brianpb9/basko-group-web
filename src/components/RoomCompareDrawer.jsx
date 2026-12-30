import React from 'react';
import { X, Check, Sparkles, Maximize2, Users, BedDouble } from 'lucide-react';

function formatIDR(num) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(num || 0);
}

export default function RoomCompareDrawer({ rooms, onRemove, onClear, onSelectRoom }) {
  if (!Array.isArray(rooms) || rooms.length === 0) return null;

  return (
    <div className="room-compare-shell" role="region" aria-label="Perbandingan tipe kamar">
      <div className="room-compare-head">
        <div>
          <span className="section-kicker" style={{ marginBottom: 2 }}>Perbandingan Kamar · IHG / Traveloka Flow</span>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
            Bandingkan {rooms.length} Tipe Kamar Pilihan Anda
          </h3>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={onClear}>
          <X size={13} /> Tutup Perbandingan
        </button>
      </div>

      <div className="room-compare-grid">
        {rooms.map((r) => (
          <div key={r.id} className="room-compare-col">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <div>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--brand)', textTransform: 'uppercase' }}>
                  {r.propertyName}
                </span>
                <h4 style={{ margin: '2px 0 4px', fontSize: 15, fontWeight: 800 }}>{r.name}</h4>
              </div>
              <button
                type="button"
                aria-label={`Hapus ${r.name} dari perbandingan`}
                onClick={() => onRemove(r.id)}
                style={{ border: 'none', background: 'transparent', color: 'var(--muted)', cursor: 'pointer', padding: 2 }}
              >
                <X size={14} />
              </button>
            </div>

            <div className="room-compare-specs">
              <span><Maximize2 size={12} /> {r.size}</span>
              <span><BedDouble size={12} /> {r.bed}</span>
              <span><Users size={12} /> Maks. {r.maxGuests} tamu</span>
            </div>

            <div className="room-compare-prices tabular">
              <div>
                <span>Room Only</span>
                <strong>{formatIDR(r.basePrice)}</strong>
              </div>
              <div style={{ color: 'var(--emerald-ink)' }}>
                <span>Member (-12%)</span>
                <strong>{formatIDR(r.memberPrice)}</strong>
              </div>
              <div>
                <span>Sarapan Bajamba</span>
                <strong>{formatIDR(r.breakfastPrice)}</strong>
              </div>
              <div>
                <span>Stay &amp; Shop Mall</span>
                <strong>{formatIDR(r.stayShopPrice)}</strong>
              </div>
            </div>

            <ul className="room-compare-amenities">
              {(r.amenities || []).slice(0, 4).map((am) => (
                <li key={am}>
                  <Check size={12} color="var(--emerald-ink)" style={{ flexShrink: 0 }} />
                  <span>{am}</span>
                </li>
              ))}
              <li>
                <Sparkles size={12} color="var(--gold)" style={{ flexShrink: 0 }} />
                <span>Gratis Free Shuttle ke BCM</span>
              </li>
            </ul>

            <button
              type="button"
              className="btn btn-gold btn-sm"
              style={{ width: '100%', marginTop: 'auto' }}
              onClick={() => onSelectRoom(r)}
            >
              Pilih {r.name}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
