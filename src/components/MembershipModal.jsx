import React, { useEffect, useState } from 'react';
import { X, Check, Award, Gift, QrCode, Users, Calendar, ArrowLeft, ArrowRight, BedDouble, LogOut, Receipt, Trophy } from 'lucide-react';
import { BASKO_PRIVILEGE, BPC_PADEL, MEDIA } from '../data/seedData.js';
import { MEMBER_TIERS, memberNightlyRate, PADEL_MEMBER_DISCOUNT_PCT, REFERRAL_POINTS, WELCOME_POINTS, tierRank } from '../data/membership.js';
import { ensureSignedIn, signOutUser } from '../firebase.js';
import { apiFetch } from '../lib/api.js';
import { formatIDR } from '../lib/format.js';
import { useDialog } from '../lib/useDialog.js';
import { LifeRow } from './LifeParts.jsx';
import QrBadge from './QrBadge.jsx';
import RewardsTab from './RewardsTab.jsx';
import SignInError from './SignInError.jsx';

export default function MembershipModal({
  user,
  initialTab = 'card',
  memberProfile,
  rooms = [],
  onOpenReceipt,
  onSaveProfile,
  onRedeemed,
  onClose
}) {
  const [tab, setTab] = useState(initialTab);
  const [fullName, setFullName] = useState(memberProfile?.name || user?.displayName || '');
  const [whatsapp, setWhatsapp] = useState(memberProfile?.whatsapp || '');
  const [referral, setReferral] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [showQr, setShowQr] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [rewards, setRewards] = useState([]);
  useDialog(onClose);
  useEffect(() => {
    apiFetch('/api/rewards').then((res) => setRewards(res.rewards || [])).catch(() => {});
  }, []);

  const isActiveMember = Boolean(memberProfile?.active);
  const activeName = memberProfile?.name || user?.displayName || 'Member Basko';
  const activeTier = memberProfile?.tier || 'Classic';
  const memberCode = memberProfile?.code || '';
  const referralCode = memberProfile?.referralCode || '';
  const currentPoints = memberProfile?.points || 0;
  const totalNights = memberProfile?.totalNights || 0;
  const rsvpResort = Boolean(memberProfile?.rsvpResort);
  const nextTier = MEMBER_TIERS[tierRank(activeTier) + 1];
  const spend = Number(memberProfile?.totalSpend) || 0;
  const progressPct = nextTier ? Math.min(100, Math.round(Math.max(totalNights / nextTier.minNights, spend / nextTier.minSpend) * 100)) : 100;
  const jt = (n) => (n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 });
  // Contoh hemat dihitung dari tarif yang sedang berlaku, bukan angka tetap.
  const room = rooms.filter((r) => Number(r.basePrice) > 0).sort((a, b) => a.basePrice - b.basePrice)[0];
  const roomSave = room ? room.basePrice - memberNightlyRate(room.basePrice, MEMBER_TIERS[0].name) : 0;
  const padelBase = BPC_PADEL.sessions[0].price;
  const padelSave = Math.round((padelBase * PADEL_MEMBER_DISCOUNT_PCT) / 100);

  async function save(body) {
    setError(null);
    setSubmitting(true);
    try {
      if (!(await ensureSignedIn())) return;
      const res = await apiFetch('/api/membership/register', { method: 'POST', requireAuth: true, body });
      onSaveProfile?.(res.member);
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  function handleJoinWithGoogle(e) {
    e.preventDefault();
    save({ name: fullName.trim(), whatsapp: whatsapp.trim(), referredBy: referral.trim() });
  }

  function handleCopyReferral() {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(referralCode).catch(() => {});
    }
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 2000);
  }

  const handleToggleRsvp = () => save({ rsvpResort: !rsvpResort });

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card member-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header member-modal-head">
          {tab !== 'card' && <button type="button" className="icon-close" onClick={() => setTab('card')} aria-label="Kembali"><ArrowLeft size={18} /></button>}
          <h3>{tab === 'rewards' ? 'Tukar poin' : tab === 'discounts' ? 'Keuntungan member' : tab === 'tiers' ? '4 level member' : isActiveMember ? 'Kartu saya' : 'Basko Privilege'}</h3>
          <button type="button" className="icon-close" onClick={onClose} aria-label="Tutup"><X size={18} /></button>
        </div>

        <div className="modal-body">
          <SignInError error={error} />
          {tab === 'card' && !isActiveMember && (
            <form onSubmit={handleJoinWithGoogle} className="lf-stack">
              <div className="digital-metal-card-stage lf-join-card">
                <img src={MEDIA.privilegeCard.primary} alt="Kartu Basko Privilege Padang" loading="eager" />
                <span className="pcard-sheen" aria-hidden="true" />
                <div className="digital-metal-overlay">
                  <span className="digital-metal-code">CLASSIC</span>
                  <span className="digital-metal-holder">{fullName.trim() || 'NAMA ANDA'}</span>
                </div>
              </div>
              <div className="lf-join-title">
                <h2>Hemat {formatIDR(roomSave + padelSave)}<br />di kunjungan pertama</h2>
                <p className="lf-muted">1 malam {room?.name} + 1 jam padel pagi, sebelum pajak</p>
              </div>
              <div className="lf-card">
                {room && <LifeRow icon={BedDouble} title={`Kamar hemat ${MEMBER_TIERS[0].discountPct}%`} sub={`${formatIDR(room.basePrice)} jadi ${formatIDR(room.basePrice - roomSave)}`} side={`−${roomSave.toLocaleString('id-ID')}`} />}
                <LifeRow icon={Trophy} title={`Padel hemat ${PADEL_MEMBER_DISCOUNT_PCT}%`} sub={`${formatIDR(padelBase)} jadi ${formatIDR(padelBase - padelSave)}`} side={`−${padelSave.toLocaleString('id-ID')}`} />
                <LifeRow icon={Gift} title="Hadiah daftar" sub="Langsung masuk" side={`+${WELCOME_POINTS} poin`} />
              </div>
              <div>
                <b>Makin sering, makin hemat</b>
                <div className="lf-tiers">
                  {MEMBER_TIERS.map((t) => (
                    <button key={t.name} type="button" onClick={() => setTab('tiers')} aria-label={`Level ${t.name}, kamar hemat ${t.discountPct}%`}>
                      <small>{t.name}</small><strong>{t.discountPct}%</strong>
                    </button>
                  ))}
                </div>
              </div>
              <details className="lf-more">
                <summary>Nama, WhatsApp, kode teman <small>boleh kosong</small></summary>
                <div className="form-field">
                  <label htmlFor="member-name">Nama di kartu</label>
                  <input id="member-name" type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Ikut nama akun Google" />
                </div>
                <div className="form-field">
                  <label htmlFor="member-wa">Nomor WhatsApp</label>
                  <input id="member-wa" type="tel" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="+62 812 xxxx xxxx" />
                </div>
                <div className="form-field">
                  <label htmlFor="member-ref">Kode ajakan teman</label>
                  <input id="member-ref" type="text" value={referral} onChange={(e) => setReferral(e.target.value.toUpperCase())} placeholder="BASKO-XXXXXX" />
                </div>
              </details>
              <div className="lf-join-cta">
                <button type="submit" className="btn btn-gold lf-wide" disabled={submitting}>{submitting ? 'Memproses…' : 'Ambil kartu gratis'}</button>
                <small className="lf-muted">{user ? 'Tanpa biaya bulanan.' : 'Masuk dengan akun Google. Tanpa biaya bulanan.'} <button type="button" className="lf-link" onClick={() => setTab('discounts')}>Semua keuntungan</button></small>
              </div>
            </form>
          )}

          {tab === 'card' && isActiveMember && (
            <div className="lf-stack">
              <div className="lf-black lf-points">
                <div className="lf-points-top">
                  <div>
                    <small>{activeName} · {activeTier}</small>
                    <div><strong className="tabular">{currentPoints.toLocaleString('id-ID')}</strong> poin</div>
                  </div>
                  <button type="button" className="btn btn-gold" aria-expanded={showQr} onClick={() => setShowQr((v) => !v)}><QrCode size={17} /> {showQr ? 'Tutup' : 'Kode'}</button>
                </div>
                <div className="lf-bar"><i style={{ width: `${progressPct}%` }} /></div>
                <div className="lf-points-foot">
                  <small className="tabular">{nextTier ? `${totalNights} dari ${nextTier.minNights} malam, atau Rp ${jt(spend)} dari ${jt(nextTier.minSpend)} jt` : `${totalNights} malam`}</small>
                  <b>{nextTier ? `Menuju ${nextTier.name} ${nextTier.discountPct}%` : 'Level tertinggi'}</b>
                </div>
              </div>

              {showQr && (
                <div className="lf-card lf-code">
                  <div className="digital-metal-card-stage">
                    <img src={MEDIA.privilegeCard.primary} alt={`Kartu Basko Privilege — ${activeName}`} loading="eager" />
                    <span className="pcard-sheen" aria-hidden="true" />
                    <span className="digital-metal-tier-tag">{activeTier.toUpperCase()}</span>
                    <div className="digital-metal-overlay">
                      <span className="digital-metal-code tabular">{memberCode}</span>
                      <span className="digital-metal-holder">{activeName}</span>
                    </div>
                  </div>
                  <QrBadge value={memberCode} size={132} label={`Kode Member ${memberCode}`} />
                  <strong className="tabular">{memberCode}</strong>
                  <small className="lf-muted">Tunjukkan di resepsionis hotel atau BPC Padel.</small>
                </div>
              )}

              {rewards.length > 0 && (
                <div className="lf-card">
                  <LifeRow icon={Gift} title="Tukar poin" sub="Makan, padel, atau kamar" side={currentPoints >= Math.min(...rewards.map((r) => r.points)) ? 'Poin cukup' : null} onClick={() => setTab('rewards')} />
                </div>
              )}

              <h2>Dapat poin lagi</h2>
              <div className="lf-card">
                <LifeRow icon={Receipt} title="Foto struk belanja" sub="1 poin tiap Rp 10.000" onClick={onOpenReceipt} />
                <LifeRow icon={Users} title="Ajak teman" sub={copiedRef ? 'Kode tersalin' : `Salin kode ${referralCode}`} side={`+${REFERRAL_POINTS}`} onClick={handleCopyReferral} />
              </div>
              <h2>Kartu Anda</h2>
              <div className="lf-card">
                <LifeRow icon={Check} title="Keuntungan" sub="Diskon, poin, penukaran" onClick={() => setTab('discounts')} />
                <LifeRow icon={Award} title="4 level" sub="Syarat naik level" onClick={() => setTab('tiers')} />
                <LifeRow icon={LogOut} title="Keluar" sub={user?.email} onClick={() => { signOutUser(); onClose(); }} />
              </div>
            </div>
          )}

          {tab === 'rewards' && <RewardsTab rewards={rewards} points={currentPoints} onRedeemed={onRedeemed} />}

          {/* TAB 2: DISKON & POIN */}
          {tab === 'discounts' && (
            <div style={{ display: 'grid', gap: 18 }}>
              <div className="discount-list">
                {BASKO_PRIVILEGE.discounts.map((item) => (
                  <div key={item.title} className="discount-row">
                    <div className={`discount-badge ${item.tone}`}>{item.rate}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <strong style={{ display: 'block', fontSize: 14.5, color: 'var(--ink)' }}>{item.title}</strong>
                      <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>{item.detail}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Poin & Brand Explorer Summary */}
              <div className="points-rule-grid">
                <div className="points-rule-card">
                  <Award size={16} color="var(--gold)" />
                  <strong>Rp 10.000 = 1 poin</strong>
                  <span>Dari kamar, padel, dan struk belanja mal. Poin masuk setelah pembayaran atau struk diperiksa.</span>
                </div>
                <div className="points-rule-card">
                  <Users size={16} color="var(--brand)" />
                  <strong>Ajak teman, +{REFERRAL_POINTS} poin</strong>
                  <span>Untuk Anda dan teman, setelah transaksi pertama teman Anda lunas.</span>
                </div>
                <div className="points-rule-card">
                  <Gift size={16} color="var(--emerald-ink)" />
                  <strong>{rewards.length ? 'Poin jadi hadiah' : 'Penukaran poin segera hadir'}</strong>
                  <span>{rewards.length ? `Mulai ${Math.min(...rewards.map((r) => r.points)).toLocaleString('id-ID')} poin. Buka Tukar poin di kartu Anda.` : 'Poin tetap tersimpan. Pilihan hadiah akan diumumkan di sini.'}</span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: 4 LEVEL & INVITATION */}
          {tab === 'tiers' && (
            <div style={{ display: 'grid', gap: 20 }}>
              <div className="tier-table">
                {BASKO_PRIVILEGE.tiers.map((t) => (
                  <div key={t.name} className={`tier-row ${t.highlight ? 'featured' : ''}`}>
                    <div>
                      <span className="tier-name-badge">{t.name}</span>
                      <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{t.requirement}</div>
                    </div>
                    <div className="tabular" style={{ textAlign: 'center' }}>
                      <strong style={{ fontSize: 18, color: 'var(--brand)', display: 'block' }}>{t.roomDiscount}</strong>
                      <span style={{ fontSize: 12, color: 'var(--muted)' }}>Kamar</span>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.45 }}>
                      {t.perk}
                    </div>
                  </div>
                ))}
              </div>

              <div className="invitation-card">
                <h4 style={{ margin: '0 0 6px', fontSize: 18, color: '#fff' }}>Peresmian Basko Resort, 29 Mei 2027</h4>
                <p style={{ margin: '0 0 14px', fontSize: 13, color: 'rgba(255,255,255,0.8)' }}>
                  {isActiveMember ? 'Mau diberi kabar soal acara dan pembukaan pemesanan kamar?' : 'Aktifkan kartu member dulu untuk mendaftar kabar peresmian.'}
                </p>
                <button type="button" className="btn btn-gold btn-sm" disabled={submitting} onClick={isActiveMember ? handleToggleRsvp : () => setTab('card')}>
                  {!isActiveMember ? 'Daftar member' : rsvpResort ? <><Check size={14} /> Terdaftar, ketuk untuk batal</> : <><Calendar size={14} /> Kabari saya</>}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer CTA */}
        {!isActiveMember && tab !== 'card' && (
        <div className="modal-footer">
          <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>Gratis, tanpa biaya bulanan</span>
          <button type="button" className="btn btn-gold btn-sm" onClick={() => setTab('card')}>Ambil kartu <ArrowRight size={14} /></button>
        </div>
        )}
      </div>
    </div>
  );
}
