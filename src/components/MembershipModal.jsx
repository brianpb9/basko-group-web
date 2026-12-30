import React, { useState } from 'react';
import { X, Check, Award, Gift, QrCode, Users, Calendar, ArrowRight } from 'lucide-react';
import { BASKO_PRIVILEGE, MEDIA } from '../data/seedData.js';
import { MEMBER_TIERS, REFERRAL_POINTS, WELCOME_POINTS, tierRank } from '../data/membership.js';
import { ensureSignedIn, signOutUser } from '../firebase.js';
import { apiFetch } from '../lib/api.js';
import { useDialog } from '../lib/useDialog.js';
import QrBadge from './QrBadge.jsx';
import SignInError from './SignInError.jsx';

export default function MembershipModal({
  user,
  initialTab = 'card',
  memberProfile,
  onSaveProfile,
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
  useDialog(onClose);

  const isActiveMember = Boolean(memberProfile?.active);
  const activeName = memberProfile?.name || user?.displayName || 'Member Basko';
  const activeTier = memberProfile?.tier || 'Classic';
  const memberCode = memberProfile?.code || '';
  const referralCode = memberProfile?.referralCode || '';
  const currentPoints = memberProfile?.points || 0;
  const totalNights = memberProfile?.totalNights || 0;
  const rsvpResort = Boolean(memberProfile?.rsvpResort);
  const nextTier = MEMBER_TIERS[tierRank(activeTier) + 1];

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
        {/* Header */}
        <div className="modal-header member-modal-head">
          <div>
            <span className="section-kicker" style={{ marginBottom: 2, color: 'var(--gold-bright)' }}>
              Basko Privilege
            </span>
            <h3 style={{ color: '#fff' }}>Kartu Member Basko</h3>
          </div>
          <button
            type="button"
            className="icon-close"
            style={{ background: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.2)', color: '#fff' }}
            onClick={onClose}
            aria-label="Tutup"
          >
            <X size={18} />
          </button>
        </div>

        {/* Clean 3-Tab Switcher */}
        <div className="member-modal-tabs" role="tablist">
          <button
            type="button"
            className={`member-tab-btn ${tab === 'card' ? 'active' : ''}`}
            onClick={() => setTab('card')}
          >
            {isActiveMember ? 'Kartu Saya' : 'Daftar & Masuk'}
          </button>
          <button
            type="button"
            className={`member-tab-btn ${tab === 'discounts' ? 'active' : ''}`}
            onClick={() => setTab('discounts')}
          >
            Diskon &amp; Poin
          </button>
          <button
            type="button"
            className={`member-tab-btn ${tab === 'tiers' ? 'active' : ''}`}
            onClick={() => setTab('tiers')}
          >
            4 Level
          </button>
        </div>

        <div className="modal-body">
          {(isActiveMember || tab !== 'card') && <SignInError error={error} />}
          {/* TAB 1: LOGIN / REGISTER (DINE AT HYATT + BASKO PRIVILEGE STYLE) OR DIGITAL CARD */}
          {tab === 'card' && (
            <div>
              {!isActiveMember ? (
                <div className="hyatt-auth-card">
                  <img
                    src={MEDIA.grandBaskoHero.primary}
                    alt="Grand Basko Hotel Padang"
                    className="hyatt-auth-bg"
                  />
                  <div className="hyatt-auth-scrim" />
                  <div className="hyatt-auth-inner">
                    <div className="hyatt-crest">
                      <span className="hyatt-crest-kicker">BASKO PRIVILEGE</span>
                      <span className="hyatt-crest-sub">PADANG · SUMATERA BARAT</span>
                    </div>

                    <div className="digital-metal-card-stage" style={{ maxWidth: 320, marginBottom: 16 }}>
                      <img
                        src={MEDIA.privilegeCard.primary}
                        alt="Kartu Basko Privilege Padang"
                        loading="eager"
                      />
                      <span className="pcard-sheen" aria-hidden="true" />
                      <div className="digital-metal-overlay" style={{ left: 16, bottom: 13, right: 100 }}>
                        <span className="digital-metal-code" style={{ fontSize: 12 }}>BASKO · CLASSIC</span>
                        <span className="digital-metal-holder" style={{ fontSize: 12 }}>
                          {fullName.trim() || 'NAMA ANDA DI SINI'}
                        </span>
                      </div>
                    </div>

                    <p className="hyatt-auth-lead">
                      Gratis, mulai dari level <strong>Classic</strong>. Hemat tarif kamar dan padel, plus {WELCOME_POINTS} poin selamat datang.
                    </p>

                    <SignInError error={error} style={{ textAlign: 'left', marginBottom: 14 }} />

                    <form onSubmit={handleJoinWithGoogle} className="hyatt-auth-form">
                      <div className="hyatt-field">
                        <label htmlFor="member-name">Nama Lengkap</label>
                        <input
                          id="member-name"
                          type="text"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Nama sesuai kartu member"
                        />
                      </div>
                      <div className="hyatt-field">
                        <label htmlFor="member-wa">Nomor WhatsApp (Opsional)</label>
                        <input
                          id="member-wa"
                          type="tel"
                          value={whatsapp}
                          onChange={(e) => setWhatsapp(e.target.value)}
                          placeholder="+62 812 xxxx xxxx"
                        />
                      </div>
                      <div className="hyatt-field">
                        <label htmlFor="member-ref">Kode Ajakan Teman (Opsional)</label>
                        <input id="member-ref" type="text" value={referral} onChange={(e) => setReferral(e.target.value.toUpperCase())} placeholder="BASKO-XXXXXX" />
                      </div>
                      <button
                        type="submit"
                        className="btn btn-crimson btn-magnetic"
                        style={{ width: '100%', padding: '13px 18px', fontSize: 14.5 }}
                        disabled={submitting}
                      >
                        {submitting ? 'Memproses…' : user ? 'Aktifkan kartu gratis' : 'Daftar gratis dengan Google'}
                      </button>
                    </form>

                    <div className="hyatt-dual-tiles">
                      <button type="button" className="hyatt-tile" onClick={() => setTab('discounts')}>
                        <Gift size={18} color="#f59e0b" />
                        <span>Lihat keuntungan</span>
                      </button>
                      <button type="button" className="hyatt-tile" onClick={() => setTab('tiers')}>
                        <Award size={18} color="#f59e0b" />
                        <span>Bandingkan 4 Level</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 18 }}>
                  {/* Active Real Nano Banana Physical Metal VIP Card */}
                  {(() => {
                    const spend = Number(memberProfile?.totalSpend) || 0;
                    const progressPct = nextTier
                      ? Math.min(100, Math.round(Math.max(totalNights / nextTier.minNights, spend / nextTier.minSpend) * 100))
                      : 100;

                    return (
                      <div className="digital-member-card-photo-wrap">
                        <div className="digital-metal-card-stage">
                          <img
                            src={MEDIA.privilegeCard.primary}
                            alt={`Kartu Basko Privilege — ${activeName}`}
                            loading="eager"
                          />
                          <span className="pcard-sheen" aria-hidden="true" />
                          <span className="digital-metal-tier-tag">{activeTier.toUpperCase()}</span>
                          <div className="digital-metal-overlay">
                            <span className="digital-metal-code tabular">{memberCode}</span>
                            <span className="digital-metal-holder">{activeName}</span>
                          </div>
                        </div>

                        <div className="digital-member-stats-card">
                          <div className="digital-points-row tabular">
                            <div>
                              <div className="digital-points-val">{currentPoints.toLocaleString('id-ID')} poin</div>
                              <div className="digital-points-sub">
                                ID {memberCode}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn btn-gold btn-sm btn-magnetic"
                              onClick={() => setShowQr((v) => !v)}
                            >
                              <QrCode size={14} /> {showQr ? 'Tutup Kode' : 'Kode Kasir'}
                            </button>
                          </div>

                          {showQr && (
                            <div className="cashier-code-box">
                              <QrBadge value={memberCode} size={74} label={`Kode Member ${memberCode}`} />
                              <div>
                                <strong style={{ display: 'block', fontSize: 16, color: '#0b111e', letterSpacing: '0.08em' }}>
                                  {memberCode}
                                </strong>
                                <span style={{ fontSize: 12, color: '#475569' }}>
                                  Tunjukkan di resepsionis hotel atau BPC Padel.
                                </span>
                              </div>
                            </div>
                          )}

                          <div className="digital-progress-wrap">
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'rgba(255,255,255,0.75)' }}>
                              <span>{nextTier ? `Menuju ${nextTier.name} (kamar hemat ${nextTier.discountPct}%)` : 'Level tertinggi'}</span>
                              <span>
                                {nextTier
                                  ? `${totalNights}/${nextTier.minNights} malam atau Rp ${(spend / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })}/${(nextTier.minSpend / 1e6).toLocaleString('id-ID')} jt`
                                  : `${totalNights} malam`}
                              </span>
                            </div>
                            <div className="digital-progress-track">
                              <div className="digital-progress-fill" style={{ width: `${progressPct}%` }} />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Quick 2x2 Member Actions (Mirrors PDF Beranda Screen) */}
                  <div className="member-quick-grid">
                    <button type="button" className="member-quick-box gold" onClick={() => setTab('discounts')}>
                      <strong>Keuntungan</strong>
                      <span>Hemat kamar &amp; padel, cara dapat poin</span>
                    </button>
                    <button type="button" className="member-quick-box crimson" onClick={() => setTab('tiers')}>
                      <strong>4 Level</strong>
                      <span>Syarat naik level</span>
                    </button>
                    <button type="button" className="member-quick-box" onClick={handleCopyReferral}>
                      <strong>Ajak teman (+{REFERRAL_POINTS} poin)</strong>
                      <span>{copiedRef ? 'Kode tersalin' : `Kode: ${referralCode}`}</span>
                    </button>
                    <button type="button" className="member-quick-box" onClick={() => { signOutUser(); onClose(); }}>
                      <strong>Keluar</strong>
                      <span>{user?.email}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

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
                  <strong>Penukaran poin segera hadir</strong>
                  <span>Poin tetap tersimpan. Pilihan hadiah akan diumumkan di sini.</span>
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
        {(isActiveMember || tab !== 'card') && (
        <div className="modal-footer">
          <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
            {isActiveMember ? `Member aktif · ${memberCode}` : 'Gratis, tanpa biaya bulanan'}
          </span>
          {!isActiveMember ? (
            <button type="button" className="btn btn-gold btn-sm" onClick={() => setTab('card')}>
              Daftar gratis <ArrowRight size={14} />
            </button>
          ) : (
            <button type="button" className="btn btn-night btn-sm" onClick={onClose}>
              Selesai
            </button>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
