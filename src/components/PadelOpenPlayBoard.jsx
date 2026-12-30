import React, { useState, useEffect, useCallback } from 'react';
import { Users, Plus, CheckCircle2, Clock, Trophy } from 'lucide-react';
import { ensureSignedIn } from '../firebase.js';
import { apiFetch } from '../lib/api.js';
import { formatIDR, formatDate } from '../lib/format.js';
import { addDays, wibDate } from '../lib/wib.js';
import SignInError from './SignInError.jsx';

export default function PadelOpenPlayBoard({ user, memberProfile }) {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [toast, setToast] = useState('');

  const [form, setForm] = useState({
    title: '',
    level: 'Pemula / All Level',
    courtId: 'court-1',
    date: addDays(wibDate(), 1),
    startHour: 19,
    durationHours: 2,
    initialPlayers: 2,
    notes: ''
  });

  const loadMatches = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/padel/open-matches', { requireAuth: 'optional' });
      setMatches(Array.isArray(res?.matches) ? res.matches : []);
    } catch (err) {
      setErrorMsg(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMatches();
  }, [loadMatches, user?.uid]);

  async function handleJoin(match) {
    setErrorMsg('');
    setBusyId(match.id);
    try {
      const currentUser = await ensureSignedIn();
      if (!currentUser) return;
      await apiFetch(`/api/padel/open-matches/${encodeURIComponent(match.id)}/join`, {
        method: 'POST',
        requireAuth: true,
        body: { playerName: memberProfile?.name || currentUser.displayName || 'Pemain Basko' }
      });
      setToast(`Anda bergabung di "${match.title}".`);
      setTimeout(() => setToast(''), 4000);
      await loadMatches();
    } catch (err) {
      setErrorMsg(err);
    } finally {
      setBusyId('');
    }
  }

  async function handleCreateMatch(e) {
    e.preventDefault();
    setErrorMsg('');
    setBusyId('create');
    try {
      const currentUser = await ensureSignedIn();
      if (!currentUser) return;
      await apiFetch('/api/padel/open-matches', {
        method: 'POST',
        requireAuth: true,
        body: {
          ...form,
          hostName: memberProfile?.name || currentUser.displayName || 'Host Basko'
        }
      });
      setShowCreate(false);
      setToast('Ajakan main sudah tayang. Lapangan perlu dibooking terpisah.');
      setTimeout(() => setToast(''), 4000);
      await loadMatches();
    } catch (err) {
      setErrorMsg(err);
    } finally {
      setBusyId('');
    }
  }

  return (
    <section className="openplay-shell" aria-label="Open Play Cari Teman Main BPC Padang">
      <div className="openplay-head">
        <div>
          <span className="section-kicker" style={{ marginBottom: 4 }}>Ajakan main bersama</span>
          <h3 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>
            Cari Teman <span className="serif">Main Padel</span>
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--muted)' }}>
            Belum cukup 4 pemain? Gabung ajakan yang ada atau buat yang baru. Ajakan ini belum memesan lapangan; pembuatnya tetap perlu booking slot.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => setShowCreate((v) => !v)}
        >
          <Plus size={14} /> {showCreate ? 'Tutup Form' : 'Buat ajakan main'}
        </button>
      </div>

      {toast && (
        <div className="alert-box" style={{ background: 'var(--emerald-bg)', borderColor: 'var(--emerald-line)', color: 'var(--emerald-ink)', marginTop: 12 }}>
          <CheckCircle2 size={14} style={{ display: 'inline', marginRight: 6, verticalAlign: 'text-bottom' }} />
          {toast}
        </div>
      )}

      <SignInError error={errorMsg} style={{ marginTop: 12 }} />

      {showCreate && (
        <form className="openplay-create-form" onSubmit={handleCreateMatch}>
          <div className="form-grid" style={{ marginBottom: 0 }}>
            <div className="form-field full">
              <label htmlFor="op-title">Judul ajakan</label>
              <input
                id="op-title"
                type="text"
                required
                minLength={3}
                maxLength={100}
                placeholder="Contoh: Main santai Sabtu malam"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              />
            </div>
            <div className="form-field">
              <label htmlFor="op-level">Level Pemain</label>
              <select id="op-level" value={form.level} onChange={(e) => setForm((p) => ({ ...p, level: e.target.value }))}>
                <option value="Pemula / All Level">Pemula / All Level</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Intermediate+">Intermediate+ / Competitive</option>
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="op-date">Tanggal Main</label>
              <input
                id="op-date"
                type="date"
                required
                min={wibDate()}
                max={addDays(wibDate(), 60)}
                value={form.date}
                onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
              />
            </div>
            <div className="form-field">
              <label htmlFor="op-hour">Jam Mulai (WIB)</label>
              <select id="op-hour" value={form.startHour} onChange={(e) => setForm((p) => ({ ...p, startHour: Number(e.target.value) }))}>
                {[7, 8, 9, 10, 14, 16, 17, 18, 19, 20, 21].map((h) => (
                  <option key={h} value={h}>{String(h).padStart(2, '0')}:00 WIB</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="op-dur">Durasi &amp; Pemain Awal</label>
              <select id="op-dur" value={form.durationHours} onChange={(e) => setForm((p) => ({ ...p, durationHours: Number(e.target.value) }))}>
                <option value={1}>1 Jam</option>
                <option value={2}>2 Jam</option>
              </select>
            </div>
            <div className="form-field full">
              <label htmlFor="op-notes">Catatan Singkat</label>
              <input
                id="op-notes"
                type="text"
                maxLength={220}
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
            <button type="submit" className="btn btn-gold btn-sm" disabled={busyId === 'create'}>
              {busyId === 'create' ? 'Menyimpan…' : 'Tayangkan ajakan'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div style={{ padding: 20, textAlign: 'center', fontSize: 13, color: 'var(--muted)' }}>
          Memuat ajakan main…
        </div>
      ) : matches.length === 0 ? (
        <p className="empty-note">Belum ada ajakan main. Jadilah yang pertama membuatnya.</p>
      ) : (
        <div className="openplay-grid">
          {matches.map((m) => {
            const players = Array.isArray(m.players) ? m.players : [];
            const maxP = Number(m.maxPlayers) || 4;
            const spotsLeft = Math.max(0, maxP - players.length);
            const alreadyJoined = Boolean(m.joined);
            const isFull = spotsLeft === 0 || m.status === 'full';
            return (
              <article key={m.id} className="openplay-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span className="openplay-level-pill">{m.level}</span>
                  <span className={`openplay-spots-pill ${isFull ? 'full' : ''}`}>
                    <Users size={11} /> {isFull ? 'Penuh (4/4)' : `Sisa ${spotsLeft} slot (${players.length}/${maxP})`}
                  </span>
                </div>

                <h4 style={{ margin: '8px 0 4px', fontSize: 15.5, fontWeight: 800, color: 'var(--ink)' }}>
                  {m.title}
                </h4>

                <div style={{ fontSize: 12.5, color: 'var(--muted)', display: 'grid', gap: 3 }}>
                  <span>
                    <Clock size={12} style={{ display: 'inline', marginRight: 5, verticalAlign: 'middle' }} />
                    <strong>{formatDate(m.date)}</strong> · {m.timeLabel} WIB ({m.durationHours || 2} Jam)
                  </span>
                  <span>
                    <Trophy size={12} style={{ display: 'inline', marginRight: 5, verticalAlign: 'middle', color: 'var(--gold)' }} />
                    {m.courtName}
                  </span>
                </div>

                <p style={{ margin: '8px 0 10px', fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.5 }}>
                  {m.notes}
                </p>

                {/* 4-Seat Player Roster Dots (Courtside Signature Visual) */}
                <div className="openplay-roster">
                  {Array.from({ length: maxP }, (_, idx) => {
                    const pl = players[idx];
                    return (
                      <div key={idx} className={`openplay-seat ${pl ? 'filled' : 'empty'}`}>
                        <span>{pl ? pl.name.split(' ')[0] : '+ Kosong'}</span>
                      </div>
                    );
                  })}
                </div>

                <div className="openplay-foot">
                  <div className="tabular">
                    <span style={{ fontSize: 12, color: 'var(--muted)', display: 'block' }}>Patungan / Orang</span>
                    <strong style={{ fontSize: 15, color: 'var(--brand)' }}>{formatIDR(m.pricePerPlayer)}</strong>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-sm ${alreadyJoined ? 'btn-outline' : 'btn-gold'}`}
                    disabled={isFull || alreadyJoined || busyId === m.id}
                    onClick={() => handleJoin(m)}
                  >
                    {alreadyJoined ? (
                      <><CheckCircle2 size={13} /> Sudah Gabung</>
                    ) : isFull ? (
                      'Penuh'
                    ) : busyId === m.id ? (
                      'Memproses...'
                    ) : (
                      'Gabung'
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
