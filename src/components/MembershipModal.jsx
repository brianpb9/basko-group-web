import React, { useState, useMemo } from 'react';
import {
  X,
  Check,
  Award,
  Gift,
  Sparkles,
  QrCode,
  Copy,
  Users,
  Calendar,
  ShieldCheck,
  ArrowRight,
  ExternalLink
} from 'lucide-react';
import { BASKO_PRIVILEGE, MEDIA } from '../data/seedData.js';
import { signInWithGoogle, getStandaloneUrl, isEmbeddedPreview } from '../firebase.js';
import { apiFetch } from '../lib/api.js';

function makeMemberCode(uid, phone) {
  const seed = (uid || phone || 'BASKO2026').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const tail = (seed.slice(-4) || '8824').padStart(4, '0');
  return `BSK-CL-${tail}`;
}

export default function MembershipModal({
  user,
  bookingsCount = 0,
  initialTab = 'card',
  memberProfile,
  onSaveProfile,
  onClose
}) {
  const [tab, setTab] = useState(initialTab);
  const [discountFilter, setDiscountFilter] = useState('ALL');
  const [fullName, setFullName] = useState(memberProfile?.name || user?.displayName || '');
  const [whatsapp, setWhatsapp] = useState(memberProfile?.whatsapp || '');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [popupFallback, setPopupFallback] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [rsvpResort, setRsvpResort] = useState(Boolean(memberProfile?.rsvpResort));

  const isActiveMember = Boolean(user || memberProfile?.active);

  const activeName = memberProfile?.name || user?.displayName || fullName || 'Member Basko';
  const activeTier = memberProfile?.tier || 'Classic';
  const memberCode = useMemo(
    () => memberProfile?.code || makeMemberCode(user?.uid, whatsapp),
    [memberProfile?.code, user?.uid, whatsapp]
  );

  const referralCode = useMemo(() => memberProfile?.referralCode || `BASKO-${memberCode.slice(-4)}`, [memberProfile?.referralCode, memberCode]);
  const currentPoints = memberProfile?.points ?? (250 + bookingsCount * 150);
  const totalNights = memberProfile?.totalNights ?? bookingsCount;

  const filteredDiscounts = useMemo(() => {
    if (discountFilter === 'ALL') return BASKO_PRIVILEGE.discounts;
    return BASKO_PRIVILEGE.discounts.filter((d) => d.category === discountFilter);
  }, [discountFilter]);

  async function handleJoinWithGoogle(e) {
    if (e) e.preventDefault();
    setErrorMsg('');
    setPopupFallback(false);
    setSubmitting(true);
    try {
      let signedUser = user;
      if (!signedUser) {
        signedUser = await signInWithGoogle();
      }
      if (signedUser) {
        try {
          const res = await apiFetch('/api/membership/register', {
            method: 'POST',
            requireAuth: true,
            body: {
              name: fullName.trim() || signedUser.displayName || 'Member Basko',
              whatsapp: whatsapp.trim(),
              rsvpResort
            }
          });
          onSaveProfile?.(res.member);
        } catch {
          const saved = {
            active: true,
            name: fullName.trim() || signedUser.displayName || 'Member Basko',
            whatsapp: whatsapp.trim(),
            email: signedUser.email || '',
            tier: 'Classic',
            points: 250,
            totalNights: 0,
            code: makeMemberCode(signedUser.uid, whatsapp),
            rsvpResort
          };
          onSaveProfile?.(saved);
        }
      }
    } catch (err) {
      const code = err?.code || '';
      if (
        isEmbeddedPreview() ||
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setPopupFallback(true);
        setErrorMsg('Pop-up Google Sign-In diblokir browser. Buka halaman ini di tab baru untuk aktivasi instan.');
      } else {
        setErrorMsg('Gagal terhubung ke Google Sign-In. Silakan coba lagi.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleCopyReferral() {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(referralCode).catch(() => {});
    }
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 2000);
  }

  async function handleToggleRsvp() {
    const next = !rsvpResort;
    setRsvpResort(next);
    if (user) {
      try {
        const res = await apiFetch('/api/membership/register', {
          method: 'POST',
          requireAuth: true,
          body: {
            name: activeName,
            whatsapp: memberProfile?.whatsapp || whatsapp,
            rsvpResort: next
          }
        });
        onSaveProfile?.(res.member);
        return;
      } catch {
        // fallback to local profile update
      }
    }
    if (memberProfile) {
      onSaveProfile?.({ ...memberProfile, rsvpResort: next });
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card member-modal-card" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="modal-header member-modal-head">
          <div>
            <span className="section-kicker" style={{ marginBottom: 2, color: 'var(--gold-bright)' }}>
              Basko Privilege · Loyalty Ekosistem
            </span>
            <h3 style={{ color: '#fff' }}>Satu Kartu untuk Hotel, Resort, Mall &amp; Padel</h3>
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
            4 Level &amp; Invitation
          </button>
        </div>

        <div className="modal-body">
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
                        alt="Kartu VIP Metal Basko Privilege Padang"
                        loading="eager"
                      />
                      <span className="pcard-sheen" aria-hidden="true" />
                      <div className="digital-metal-overlay" style={{ left: 16, bottom: 13, right: 100 }}>
                        <span className="digital-metal-code" style={{ fontSize: 11 }}>BSK · CLASSIC · VIP</span>
                        <span className="digital-metal-holder" style={{ fontSize: 10 }}>
                          {fullName.trim() || 'NAMA ANDA DI SINI'}
                        </span>
                      </div>
                    </div>

                    <p className="hyatt-auth-lead">
                      Gratis aktif di level <strong>Classic</strong>. Tunjukkan satu kode kasir untuk diskon &amp; poin di hotel, mall, dan BPC Padel.
                    </p>

                    {errorMsg && (
                      <div className="alert-box alert-error" style={{ textAlign: 'left', marginBottom: 14 }}>
                        {errorMsg}
                        {popupFallback && (
                          <div style={{ marginTop: 8 }}>
                            <a href={getStandaloneUrl()} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">
                              Buka di Tab Baru <ExternalLink size={13} />
                            </a>
                          </div>
                        )}
                      </div>
                    )}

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
                      <button
                        type="submit"
                        className="btn btn-crimson btn-magnetic"
                        style={{ width: '100%', padding: '13px 18px', fontSize: 14.5 }}
                        disabled={submitting}
                      >
                        {submitting ? 'Menghubungkan Akun...' : 'Masuk / Daftar Gratis dengan Google'}
                      </button>
                    </form>

                    <div className="hyatt-dual-tiles">
                      <button type="button" className="hyatt-tile" onClick={() => setTab('discounts')}>
                        <Gift size={18} color="#f59e0b" />
                        <span>Lihat Semua Diskon</span>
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
                    const tierMeta =
                      activeTier === 'Platinum'
                        ? { nextLabel: 'Level Tertinggi Basko Privilege Aktif', targetNights: 20, targetSpend: 'VIP' }
                        : activeTier === 'Gold'
                        ? { nextLabel: 'Menuju Level Platinum (Diskon Kamar 15%)', targetNights: 20, targetSpend: 'Rp 45 jt' }
                        : activeTier === 'Silver'
                        ? { nextLabel: 'Menuju Level Gold (Diskon Kamar 12%)', targetNights: 10, targetSpend: 'Rp 20 jt' }
                        : { nextLabel: 'Menuju Level Silver (Diskon Kamar 8%)', targetNights: 4, targetSpend: 'Rp 7,5 jt' };
                    const progressPct =
                      activeTier === 'Platinum'
                        ? 100
                        : Math.min(100, Math.max(8, Math.round((totalNights / tierMeta.targetNights) * 100)));

                    return (
                      <div className="digital-member-card-photo-wrap">
                        <div className="digital-metal-card-stage">
                          <img
                            src={MEDIA.privilegeCard.primary}
                            alt={`Kartu VIP Metal Basko Privilege — ${activeName}`}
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
                                Setara Rp {(currentPoints * 200).toLocaleString('id-ID')} · ID {memberCode}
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
                              <div className="cashier-qr-mock" aria-hidden="true">
                                <QrCode size={54} color="#0b111e" />
                              </div>
                              <div>
                                <strong style={{ display: 'block', fontSize: 16, color: '#0b111e', letterSpacing: '0.08em' }}>
                                  {memberCode}
                                </strong>
                                <span style={{ fontSize: 12, color: '#475569' }}>
                                  Tunjukkan di resepsionis hotel, kasir Bajamba, tenant Basko Malls, atau BPC Padel.
                                </span>
                              </div>
                            </div>
                          )}

                          <div className="digital-progress-wrap">
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'rgba(255,255,255,0.75)' }}>
                              <span>{tierMeta.nextLabel}</span>
                              <span>
                                {activeTier === 'Platinum'
                                  ? `${totalNights} malam terkumpul`
                                  : `${totalNights}/${tierMeta.targetNights} malam · ${tierMeta.targetSpend}`}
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
                      <strong>Tukar Poin</strong>
                      <span>Mulai 250 poin jadi voucher</span>
                    </button>
                    <button type="button" className="member-quick-box crimson" onClick={() => setTab('discounts')}>
                      <strong>Diskon Aktif</strong>
                      <span>Hotel, Bajamba, Mall &amp; Padel</span>
                    </button>
                    <button type="button" className="member-quick-box" onClick={() => setTab('tiers')}>
                      <strong>Invitation</strong>
                      <span>Malam Pembukaan Basko Resort</span>
                    </button>
                    <button type="button" className="member-quick-box" onClick={handleCopyReferral}>
                      <strong>Ajak Teman (+250 Poin)</strong>
                      <span>{copiedRef ? 'Kode tersalin!' : `Kode: ${referralCode}`}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: DISKON & POIN */}
          {tab === 'discounts' && (
            <div style={{ display: 'grid', gap: 18 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {[
                  { id: 'ALL', label: 'Semua Unit' },
                  { id: 'Hotel', label: 'Hotel & Resort' },
                  { id: 'Tenant', label: 'Basko Malls' },
                  { id: 'Padel', label: 'BPC Padel & Wisata' }
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`pill ${discountFilter === f.id ? 'active' : ''}`}
                    style={{ padding: '6px 13px', fontSize: 12.5 }}
                    onClick={() => setDiscountFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="discount-list">
                {filteredDiscounts.map((item) => (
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
                  <Sparkles size={16} color="var(--gold)" />
                  <strong>Rp 10.000 = 1 Poin (Rp 200)</strong>
                  <span>Tukar voucher belanja, sesi padel, atau kamar mulai 250 poin.</span>
                </div>
                <div className="points-rule-card">
                  <Users size={16} color="var(--brand)" />
                  <strong>Ajak Teman · +250 Poin</strong>
                  <span>Keduanya dapat 250 poin otomatis saat transaksi pertama.</span>
                </div>
                <div className="points-rule-card">
                  <ShieldCheck size={16} color="var(--emerald-ink)" />
                  <strong>Explorer Award (4 Unit)</strong>
                  <span>Transaksi di Hotel, Mall, Padel &amp; Bajamba → bonus 1.000 poin.</span>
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
                      <span style={{ fontSize: 11, color: 'var(--muted)' }}>Kamar</span>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.45 }}>
                      {t.perk}
                    </div>
                  </div>
                ))}
              </div>

              {/* Exclusive Invitation Card (From PDF Page 1) */}
              <div className="invitation-card">
                <span className="section-kicker" style={{ color: 'var(--gold-bright)', marginBottom: 4 }}>
                  Invitation Eksklusif · Gold &amp; Platinum
                </span>
                <h4 style={{ margin: '0 0 6px', fontSize: 18, color: '#fff' }}>
                  Malam Pembukaan Basko City Resort (Target Mei 2027)
                </h4>
                <p style={{ margin: '0 0 14px', fontSize: 13, color: 'rgba(255,255,255,0.8)' }}>
                  Undangan VIP untuk 2 orang + akses belanja 2 jam lebih awal sebelum obral tenant dibuka.
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-gold btn-sm"
                    onClick={handleToggleRsvp}
                  >
                    {rsvpResort ? (
                      <>
                        <Check size={14} /> Terdaftar di Daftar Undangan
                      </>
                    ) : (
                      <>
                        <Calendar size={14} /> Saya Hadir (Prioritas RSVP)
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.25)' }}
                    onClick={handleCopyReferral}
                  >
                    <Copy size={13} /> {copiedRef ? 'Kode Referral Disalin' : `Kode: ${referralCode}`}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer CTA */}
        <div className="modal-footer">
          <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
            {isActiveMember ? `Member aktif · ${memberCode}` : 'Gratis daftar · langsung aktif level Classic'}
          </span>
          {!isActiveMember ? (
            <button type="button" className="btn btn-gold btn-sm" onClick={() => setTab('card')}>
              Daftar Gratis Sekarang <ArrowRight size={14} />
            </button>
          ) : (
            <button type="button" className="btn btn-night btn-sm" onClick={onClose}>
              Selesai
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
