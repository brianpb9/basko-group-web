import React, { useState } from 'react';
import {
  Sparkles,
  X,
  Building2,
  Map,
  Trophy,
  Receipt,
  MessageCircle,
  ArrowRight
} from 'lucide-react';

export default function FloatingConcierge({
  onNavigateView,
  onOpenReceiptClaim,
  onOpenMembership
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="concierge-dock" aria-label="Basko Padang Digital Concierge">
      {open && (
        <div className="concierge-popover" role="dialog" aria-label="Layanan Cepat Basko Concierge">
          <div className="concierge-pop-head">
            <div>
              <span className="concierge-kicker">Basko Padang Concierge</span>
              <h4>Mau ke mana hari ini?</h4>
            </div>
            <button
              type="button"
              className="concierge-close"
              onClick={() => setOpen(false)}
              aria-label="Tutup Concierge"
            >
              <X size={16} />
            </button>
          </div>

          <div className="concierge-actions">
            <button
              type="button"
              className="concierge-item"
              onClick={() => {
                setOpen(false);
                onNavigateView('hospitality', { propertyId: 'grand-basko-hotel' });
              }}
            >
              <span className="concierge-icon gold"><Building2 size={16} /></span>
              <span className="concierge-text">
                <strong>Pesan kamar hotel</strong>
                <span>Cek tarif dan ketersediaan</span>
              </span>
              <ArrowRight size={14} />
            </button>

            <button
              type="button"
              className="concierge-item"
              onClick={() => {
                setOpen(false);
                onNavigateView('malls', { mallId: 'basko-city-mall' });
              }}
            >
              <span className="concierge-icon blue"><Map size={16} /></span>
              <span className="concierge-text">
                <strong>Denah Interaktif &amp; Tenant Mall</strong>
                <span>Cari gerai di dua mal</span>
              </span>
              <ArrowRight size={14} />
            </button>

            <button
              type="button"
              className="concierge-item"
              onClick={() => {
                setOpen(false);
                onNavigateView('padel');
              }}
            >
              <span className="concierge-icon emerald"><Trophy size={16} /></span>
              <span className="concierge-text">
                <strong>Booking BPC Padel Indoor Lt. 4</strong>
                <span>Pilih jam, bayar di lokasi</span>
              </span>
              <ArrowRight size={14} />
            </button>

            <button
              type="button"
              className="concierge-item"
              onClick={() => {
                setOpen(false);
                onOpenReceiptClaim();
              }}
            >
              <span className="concierge-icon purple"><Receipt size={16} /></span>
              <span className="concierge-text">
                <strong>Poin dari struk belanja</strong>
                <span>Untuk anggota Basko Privilege</span>
              </span>
              <ArrowRight size={14} />
            </button>

            <a
              href="https://wa.me/6282285134179?text=Halo%20Concierge%20Basko%20Padang%2C%20saya%20ingin%20bertanya%20mengenai%20reservasi%20dan%20layanan%20Basko%20Group%20Padang."
              target="_blank"
              rel="noopener noreferrer"
              className="concierge-item whatsapp"
              onClick={() => setOpen(false)}
            >
              <span className="concierge-icon wa"><MessageCircle size={16} /></span>
              <span className="concierge-text">
                <strong>Chat WhatsApp Concierge</strong>
                <span>Tanya petugas Basko Padang</span>
              </span>
              <ArrowRight size={14} />
            </a>
          </div>

          <button
            type="button"
            className="concierge-foot-btn"
            onClick={() => {
              setOpen(false);
              onOpenMembership();
            }}
          >
            Buka kartu Basko Privilege →
          </button>
        </div>
      )}

      <button
        type="button"
        className={`concierge-fab ${open ? 'active' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Buka Basko Digital Concierge"
      >
        {open ? <X size={18} /> : <Sparkles size={17} />}
        <span>{open ? 'Tutup' : 'Concierge'}</span>
      </button>
    </div>
  );
}
