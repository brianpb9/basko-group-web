import React, { useState, useEffect, useCallback } from 'react';
import { Users, Plus, CheckCircle2, Sparkles, Clock, Trophy, ExternalLink } from 'lucide-react';
import { auth, signInWithGoogle, getStandaloneUrl, isEmbeddedPreview } from '../firebase.js';
import { apiFetch } from '../lib/api.js';

function formatIDR(num) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(num || 0);
}

function getTomorrowIso() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

export default function PadelOpenPlayBoard({ user, memberProfile, onMemberUpdated }) {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [toast, setToast] = useState('');
  const [popupFallback, setPopupFallback] = useState(false);

  const [form, setForm] = useState({
    title: 'Padang Social Padel · Cari Teman Main',
    level: 'Pemula / All Level',
    courtId: 'court-1',
    date: getTomorrowIso(),
    startHour: 19,
    durationHours: 2,
    initialPlayers: 2,
    notes: 'Santai & seru, patungan court rata 4 pemain!'
  });

  const loadMatches = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/padel/open-matches');
      setMatches(Array.isArray(res?.matches) ? res.matches : []);
    } catch {
      // keep existing state cleanly
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMatches();
  }, [loadMatches]);

  async function ensureSignedIn() {
    if (auth.currentUser) return auth.currentUser;
    try {
      return await signInWithGoogle();
    } catch (err) {
      const code = err?.code || '';
      if (isEmbeddedPreview() || code === 'auth/popup-blocked' || code === 'auth/popup-closed-by-user') {
        setPopupFallback(true);
        setErrorMsg('Masuk 1-klik Google diperlukan untuk ikut Open Play. Buka di tab baru jika pop-up terblokir.');
      } else {
        setErrorMsg('Gagal masuk dengan akun Google.');
      }
      return null;
    }
  }

  async function handleJoin(match) {
    setErrorMsg('');
    setPopupFallback(false);
    setBusyId(match.id);
    try {
      const currentUser = await ensureSignedIn();
      if (!currentUser) {
        setBusyId('');
        return;
      }
      const res = await apiFetch(`/api/padel/open-matches/${encodeURIComponent(match.id)}/join`, {
        method: 'POST',
        requireAuth: true,
        body: { playerName: memberProfile?.name || currentUser.displayName || 'Pemain Basko' }
      });
      if (res?.member) onMemberUpdated?.(res.member);
      setToast(`Berhasil gabung "${match.title}"! +25 poin Basko Privilege ditambahkan.`);
      setTimeout(() => setToast(''), 4000);
      await loadMatches();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal bergabung ke sesi Open Play.');
    } finally {
      setBusyId('');
    }
  }

  async function handleCreateMatch(e) {
    e.preventDefault();
    setErrorMsg('');
    setPopupFallback(false);
    setBusyId('create');
    try {
      const currentUser = await ensureSignedIn();
      if (!currentUser) {
        setBusyId('');
        return;
      }
      const res = await apiFetch('/api/padel/open-matches', {
        method: 'POST',
        requireAuth: true,
        body: {
          ...form,
          hostName: memberProfile?.name || currentUser.displayName || 'Host Basko'
        }
      });
      if (res?.member) onMemberUpdated?.(res.member);
      setShowCreate(false);
      setToast('Room Open Play berhasil dipublikasikan ke komunitas BPC Padang!');
      setTimeout(() => setToast(''), 4000);
      await loadMatches();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal membuat sesi Open Play.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <section className="openplay-shell" aria-label="Open Play Cari Teman Main BPC Padang">
      <div className="openplay-head">
        <div>
          <span className="section-kicker" style={{ marginBottom: 4 }}>Courtside-Style Community Match</span>
          <h3 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>
            Open Play · <span className="serif">Cari Teman Main Padel</span>
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--muted)' }}>
            Belum cukup 4 pemain? Gabung sesi komunitas BPC Padang sesuai level atau buka room patungan baru.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => setShowCreate((v) => !v)}
        >
          <Plus size={14} /> {showCreate ? 'Tutup Form' : 'Buat Room Open Play'}
        </button>
      </div>

      {toast && (
        <div className="alert-box" style={{ background: '#ecfdf5', borderColor: '#a7f3d0', color: '#065f46', marginTop: 12 }}>
          <CheckCircle2 size={14} style={{ display: 'inline', marginRight: 6, verticalAlign: 'text-bottom' }} />
          {toast}
        </div>
      )}

      {errorMsg && (
        <div className="alert-box alert-error" role="alert" style={{ marginTop: 12 }}>
          <div>{errorMsg}</div>
          {popupFallback && (
            <a href={getStandaloneUrl()} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm" style={{ marginTop: 8 }}>
              <ExternalLink size={13} /> Buka di Tab Baru
            </a>
          )}
        </div>
      )}

      {showCreate && (
        <form className="openplay-create-form" onSubmit={handleCreateMatch}>
          <div className="form-grid" style={{ marginBottom: 0 }}>
            <div className="form-field full">
              <label htmlFor="op-title">Nama Sesi Open Play</label>
              <input
                id="op-title"
                type="text"
                required
                maxLength={100}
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
                min={new Date().toISOString().slice(0, 10)}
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
                <option value={2}>2 Jam (Paling Seru)</option>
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
              {busyId === 'create' ? 'Mempublikasikan...' : 'Publikasikan Room Open Play'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div style={{ padding: 20, textAlign: 'center', fontSize: 13, color: 'var(--muted)' }}>
          Memuat room Open Play BPC Padang...
        </div>
      ) : (
        <div className="openplay-grid">
          {matches.map((m) => {
            const players = Array.isArray(m.players) ? m.players : [];
            const maxP = Number(m.maxPlayers) || 4;
            const spotsLeft = Math.max(0, maxP - players.length);
            const alreadyJoined = Boolean(user && players.some((p) => p.uid === user.uid));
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
                    <strong>{m.date}</strong> · {m.timeLabel} WIB ({m.durationHours || 2} Jam)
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
                    <span style={{ fontSize: 11, color: 'var(--muted)', display: 'block' }}>Patungan / Orang</span>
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
                      <><Sparkles size={13} /> Gabung (+25 Poin)</>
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
