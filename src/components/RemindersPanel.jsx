import React, { useState } from 'react';
import { BedDouble, Gift, LogOut, Receipt } from 'lucide-react';
import { SAMPLE_REWARDS } from '../data/rewards.js';
import { buildReminders } from '../lib/reminders.js';
import { Head } from './AdminParts.jsx';

const ICONS = { arriving: BedDouble, receipt: Receipt, reward: Gift, left: LogOut };

export default function RemindersPanel({ data }) {
  const list = buildReminders(data || {}, SAMPLE_REWARDS);
  const [openId, setOpenId] = useState(list[0].id);
  const open = list.find((r) => r.id === openId);
  return (
    <section className="adm-panel">
      <Head title="Pesan otomatis" info="Contoh tampilan. Pengiriman WhatsApp asli perlu akun WhatsApp Business milik Basko dan izin tamu."><span className="msg-off">Contoh · belum mengirim</span></Head>
      <div className="msg-grid">
        <div className="msg-list">
          {list.map((r) => {
            const Icon = ICONS[r.id];
            return (
              <button key={r.id} type="button" className={r.id === openId ? 'on' : ''} aria-pressed={r.id === openId} onClick={() => setOpenId(r.id)}>
                <span className="adm-ico t-gold"><Icon size={20} aria-hidden="true" /></span>
                <span className="adm-row-text"><strong>{r.title}</strong><span>{r.when}</span></span>
                <span className="msg-n"><b className="tabular">{r.count}</b><small>{r.unit || 'hari ini'}</small></span>
              </button>
            );
          })}
        </div>
        <div className="msg-phone" aria-live="polite">
          <header><img src="/images/basko-logo.png" alt="" /><b>Basko Lifestyle</b></header>
          <p>{open.text}</p>
        </div>
      </div>
    </section>
  );
}
