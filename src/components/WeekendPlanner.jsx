import React, { useState } from 'react';
import { Sparkles, Clock, ArrowRight, ExternalLink, Film } from 'lucide-react';

const WEEKEND_MOODS = [
  {
    id: 'movie_shop',
    label: 'Belanja & Nonton XXI',
    tagline: 'Rute favorit akhir pekan di Basko City Mall (Jl. Bypass KM 9)',
    primaryAction: { label: 'Cek Jadwal Cinema XXI', externalUrl: 'https://m.21cineplex.com/' },
    stops: [
      { time: '11.00', place: 'Fore Coffee / Djournal · GF', note: 'Mulai dengan kopi siang.' },
      { time: '12.30', place: 'Uniqlo & Adidas · GF', note: 'Belanja, lalu simpan struknya untuk poin member.' },
      { time: '15.00', place: 'Cinema XXI The Premiere · 2F 12', note: 'Lima studio, termasuk The Premiere.' },
      { time: '18.30', place: 'Ichiban Sushi / Solaria · GF', note: 'Makan malam santai bersama teman & keluarga.' }
    ]
  },
  {
    id: 'stay_padel',
    label: 'Staycation & Padel',
    tagline: 'Sinergi 1 gedung: Grand Basko Hotel × Basko Grand Mall × BPC Padel Lt. 4',
    primaryAction: { label: 'Booking Slot BPC Padel', view: 'padel' },
    stops: [
      { time: '14.00', place: 'Check-in Grand Basko Hotel', note: 'Check-in mulai 14.00 WIB.' },
      { time: '16.30', place: 'BPC Padang Padel · Lt. 4 Full AC', note: 'Satu jam di lapangan indoor ber-AC.' },
      { time: '18.30', place: 'Nata Spa & Bajamba Restaurant', note: 'Relaksasi dan hidangan Minang.' },
      { time: '20.30', place: 'Basko Grand Mall (45 m)', note: 'Terhubung dari hotel: J.CO, Digimap & Timezone.' }
    ]
  },
  {
    id: 'family_play',
    label: 'Keluarga & Anak',
    tagline: 'Belanja kebutuhan rumah, fashion keluarga & arena bermain dalam satu tujuan',
    primaryAction: { label: 'Booking Kamar Keluarga', view: 'hospitality', propertyId: 'grand-basko-hotel' },
    stops: [
      { time: '10.30', place: 'Matahari Dept. Store / Uniqlo', note: 'Matahari di Grand Mall, Uniqlo di City Mall.' },
      { time: '12.30', place: 'Solaria / McDonald\'s / KFC', note: 'Makan siang keluarga.' },
      { time: '14.30', place: 'Timezone (BGM) / Funworld Bowling (BCM)', note: 'Permainan anak dan bowling.' },
      { time: '17.00', place: 'Hypermart / Foodmart Fresh', note: 'Belanja kebutuhan harian sebelum pulang.' }
    ]
  },
  {
    id: 'explore_sumbar',
    label: 'Wisata Mandeh & Kota Tua',
    tagline: 'Basecamp hotel bintang 5 hanya 30 menit dari Bandara Minangkabau',
    primaryAction: { label: 'Lihat Destinasi Sumbar', view: 'tourism' },
    stops: [
      { time: '06.30', place: 'Sarapan Bajamba Restaurant', note: 'Prasmanan Nusantara, Minang & Western.' },
      { time: '08.30', place: 'Kawasan Mandeh / Pantai Padang', note: 'Tanyakan transportasi ke resepsionis hotel.' },
      { time: '16.30', place: 'Sunset Pantai Padang (9 Mnt)', note: 'Panorama Samudra Hindia & Jembatan Siti Nurbaya.' },
      { time: '19.00', place: 'Oleh-oleh & Makan di Basko Malls', note: 'Lengkapi perjalanan dengan belanja di BCM/BGM.' }
    ]
  }
];

export default function WeekendPlanner({ onNavigateView }) {
  const [moodId, setMoodId] = useState('movie_shop');
  const active = WEEKEND_MOODS.find((m) => m.id === moodId) || WEEKEND_MOODS[0];

  return (
    <div className="weekend-planner-shell">
      <div className="weekend-planner-head">
        <div>
          <span className="section-kicker" style={{ marginBottom: 4 }}>
            <Sparkles size={12} style={{ display: 'inline', marginRight: 5, verticalAlign: '-1px' }} />
            Ide jalan-jalan
          </span>
          <h3 style={{ margin: 0, fontSize: 21, fontWeight: 800 }}>
            Rencana akhir pekan
          </h3>
        </div>
      </div>

      <div className="weekend-mood-tabs" role="tablist" aria-label="Pilih gaya akhir pekan">
        {WEEKEND_MOODS.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`pill ${moodId === m.id ? 'active' : ''}`}
            onClick={() => setMoodId(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>

      <p className="weekend-tagline">{active.tagline}</p>

      <div className="weekend-stops-grid">
        {active.stops.map((st, idx) => (
          <div key={st.place} className="weekend-stop-card">
            <div className="weekend-stop-top">
              <span className="weekend-stop-time tabular">
                <Clock size={12} /> {st.time} WIB
              </span>
              <span className="weekend-stop-num">0{idx + 1}</span>
            </div>
            <strong>{st.place}</strong>
            <p>{st.note}</p>
          </div>
        ))}
      </div>

      <div className="weekend-planner-foot">
        <a
          href="https://m.21cineplex.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-outline btn-sm"
        >
          <Film size={13} /> Jadwal Film Cinema XXI BCM <ExternalLink size={12} />
        </a>
        {active.primaryAction.externalUrl ? (
          <a
            href={active.primaryAction.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-gold btn-sm btn-magnetic"
          >
            {active.primaryAction.label} <ExternalLink size={13} />
          </a>
        ) : (
          <button
            type="button"
            className="btn btn-gold btn-sm btn-magnetic"
            onClick={() =>
              onNavigateView?.(active.primaryAction.view, {
                propertyId: active.primaryAction.propertyId
              })
            }
          >
            {active.primaryAction.label} <ArrowRight size={13} />
          </button>
        )}
      </div>
    </div>
  );
}
