import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ShieldCheck, RefreshCw, Download, Building2, CreditCard, Trophy, Award, Megaphone, CheckCircle2, Ban, Search,
  Sliders, ArrowLeft, ShoppingBag, Plus, Pencil, Trash2, Upload, Calendar, Receipt, Printer, MessageCircle,
  Bus, ChevronRight, Clock, Ellipsis, Moon, Sun, Ticket, TriangleAlert, Undo2
} from 'lucide-react';
import { EVENT_PLACES, eventPlace } from '../data/eventPlaces.js';
import { eventWhen, isDated } from '../lib/events.js';
import { auth, ensureSignedIn, IS_DEMO } from '../firebase.js';
import { MEDIA, SEED_TENANTS, TENANT_LOGO_PRESETS } from '../data/seedData.js';
import { MEMBER_TIERS as TIERS, memberNightlyRate } from '../data/membership.js';
import { getTenantBrandInfo } from '../data/tenantBrands.js';
import { apiFetch } from '../lib/api.js';
import { formatIDR, formatDate } from '../lib/format.js';
import { bookingStatusView, formatPaymentBadge } from '../lib/voucherUtils.js';
import { wibDate } from '../lib/wib.js';
import QrBadge from './QrBadge.jsx';
import SignInError from './SignInError.jsx';
import { Fact, Head, Row, shortDay, shortIDR, shortStay } from './AdminParts.jsx';
import GroupSummary from './GroupSummary.jsx';
import RemindersPanel from './RemindersPanel.jsx';
import '../admin.css';

const MEMBER_TIERS = TIERS.map((t) => t.name);

const EMPTY_MEMBER_FORM = {
  name: '',
  email: '',
  whatsapp: '',
  tier: 'Classic',
  points: 0,
  rsvpResort: false
};

const EMPTY_PROMO_FORM = {
  mallId: 'basko-city-mall',
  tenantId: 'bcm-uniqlo',
  tenant: 'Uniqlo',
  floor: 'GF',
  unit: 'GF 4',
  logoUrl: '/images/logos/uniqlo.svg',
  websiteUrl: 'https://www.uniqlo.com/id/id/',
  tag: 'PROMO TENANT',
  title: '',
  desc: '',
  period: '',
  active: true
};

const EMPTY_EVENT_FORM = {
  mallId: 'basko-city-mall',
  title: '',
  category: 'ATRIUM EVENT',
  location: 'Main Atrium Maroko · GF Basko City Mall',
  dateLabel: '',
  desc: '',
  ctaNote: '',
  externalUrl: '',
  startAt: '',
  endAt: '',
  quota: '',
  active: true
};
// Isian tanggal di formulir selalu jam Padang (WIB), apa pun zona waktu komputernya.
const toWibInput = (iso) => (iso ? new Date(Date.parse(iso) + 7 * 3600000).toISOString().slice(0, 16) : '');
const fromWibInput = (value) => (value ? `${value}:00+07:00` : '');

export default function AdminDashboard({
  user,
  onBackHome,
  onCatalogUpdated,
  onMallPromosUpdated,
  onMallEventsUpdated
}) {
  const [view, setView] = useState('daily');
  const [tab, setTab] = useState('bookings');
  const [data, setData] = useState(null);
  const [bookingStatusFilter, setBookingStatusFilter] = useState('ALL');
  const [memberSearch, setMemberSearch] = useState('');
  const [memberTierFilter, setMemberTierFilter] = useState('ALL');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [forbidden, setForbidden] = useState(false);
  const [redeemCode, setRedeemCode] = useState('');
  const [confirmKey, setConfirmKey] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState('');
  const [toast, setToast] = useState('');
  const [roomEdits, setRoomEdits] = useState({});
  const [memberEdits, setMemberEdits] = useState({});
  const [showNewMemberForm, setShowNewMemberForm] = useState(false);
  const [newMemberForm, setNewMemberForm] = useState(EMPTY_MEMBER_FORM);
  const [previewMemberUid, setPreviewMemberUid] = useState('');
  const [promoForm, setPromoForm] = useState(EMPTY_PROMO_FORM);
  const [editingPromoId, setEditingPromoId] = useState('');
  const [promoMallFilter, setPromoMallFilter] = useState('ALL');
  const [eventForm, setEventForm] = useState(EMPTY_EVENT_FORM);
  const [editingEventId, setEditingEventId] = useState('');

  const toastTimer = useRef(0);
  const [openStat, setOpenStat] = useState('');
  const [formOpen, setFormOpen] = useState('');
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('basko-admin-theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch { /* penyimpanan diblokir: ikuti perangkat */ }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.dataset.adminTheme = theme;
    document.documentElement.dataset.theme = theme;
    return () => { delete document.documentElement.dataset.adminTheme; };
  }, [theme]);

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try { localStorage.setItem('basko-admin-theme', next); } catch { /* cukup untuk sesi ini */ }
  }

  function goTo(nextTab, filter) {
    setView('daily');
    setTab(nextTab);
    if (filter) {
      setBookingStatusFilter(filter);
      setSearchQuery('');
    }
    setTimeout(() => document.getElementById('adm-work')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }

  const showToast = (msg) => {
    clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(''), 3800);
  };

  const hydrateEditsFromOverview = useCallback((res) => {
    const initialEdits = {};
    for (const r of res?.rooms || []) {
      initialEdits[r.id] = { availableUnits: r.availableUnits, basePrice: r.basePrice };
    }
    setRoomEdits(initialEdits);
    const initialMemberEdits = {};
    for (const m of res?.members || []) {
      const key = m.uid || m.id;
      if (key) {
        initialMemberEdits[key] = {
          tier: m.tier || 'Classic',
          points: Number(m.points) || 0
        };
      }
    }
    setMemberEdits(initialMemberEdits);
  }, []);

  const loadOverview = useCallback(async () => {
    if (!auth.currentUser) return;
    setLoading(true);
    setErrorMsg('');
    setForbidden(false);
    try {
      const res = await apiFetch('/api/admin/overview', { requireAuth: true });
      setData(res);
      hydrateEditsFromOverview(res);
    } catch (err) {
      if (err?.status === 403) {
        setForbidden(true);
      }
      setErrorMsg(err?.message || 'Gagal memuat data operasional.');
    } finally {
      setLoading(false);
    }
  }, [hydrateEditsFromOverview]);

  useEffect(() => {
    if (user) {
      loadOverview();
    } else {
      setData(null);
      setForbidden(false);
    }
  }, [user, loadOverview]);

  async function handleAdminSignIn() {
    setErrorMsg('');
    try {
      await ensureSignedIn();
    } catch (err) {
      setErrorMsg(err);
    }
  }

  // Tindakan admin sederhana: panggil server, beri kabar, muat ulang.
  async function act(id, path, message, body) {
    setBusyId(id);
    setErrorMsg('');
    setConfirmKey('');
    try {
      await apiFetch(path, { method: 'POST', requireAuth: true, body });
      showToast(message);
      await loadOverview();
      return true;
    } catch (err) {
      setErrorMsg(err.message);
      return false;
    } finally {
      setBusyId('');
    }
  }

  // Tindakan yang memengaruhi uang atau pesanan tamu perlu dua kali tekan.
  function confirmButton(key, label, onYes, className = 'btn btn-outline btn-sm') {
    const id = key.split(':')[1];
    if (confirmKey !== key) {
      return <button type="button" className={className} disabled={busyId === id} onClick={() => setConfirmKey(key)}>{busyId === id ? 'Menyimpan…' : label}</button>;
    }
    return (
      <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 13 }}>{label}?</strong>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => { setConfirmKey(''); onYes(); }}>Ya</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirmKey('')}>Tidak</button>
      </span>
    );
  }

  async function handleExportCsv(dataset = 'bookings') {
    if (!auth.currentUser) return;
    const key = typeof dataset === 'string' && dataset ? dataset : 'bookings';
    const endpoint =
      key === 'bookings'
        ? '/api/admin/bookings-export?format=csv'
        : `/api/admin/export/${encodeURIComponent(key)}?format=csv`;
    try {
      const token = await auth.currentUser.getIdToken();
      const resp = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!resp.ok) throw new Error('Gagal mengekspor CSV.');
      const text = await resp.text();
      const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `basko-padang-${key}-${wibDate()}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`Laporan CSV (${key}) berhasil diunduh untuk Excel / PMS.`);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal mengunduh CSV.');
    }
  }

  async function handleRevokeReceipt(receipt) {
    if (!receipt?.id) return;
    setBusyId(receipt.id);
    setErrorMsg('');
    try {
      await apiFetch(`/api/admin/receipts/${encodeURIComponent(receipt.id)}/revoke`, {
        method: 'POST',
        requireAuth: true,
        body: { reason: 'Dibatalkan melalui audit staf Basko Mall' }
      });
      showToast(`Struk ${receipt.receiptNumber} dibatalkan & ${receipt.pointsEarned} poin member ditarik kembali.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal membatalkan poin struk.');
    } finally {
      setBusyId('');
    }
  }

  async function handleToggleShuttleBoarded(sh) {
    if (!sh?.id) return;
    setBusyId(sh.id);
    setErrorMsg('');
    try {
      const res = await apiFetch(`/api/admin/shuttle/${encodeURIComponent(sh.id)}/boarded`, {
        method: 'POST',
        requireAuth: true
      });
      showToast(
        res?.reservation?.status === 'boarded'
          ? `Penumpang ${sh.passengerName} ditandai SUDAH NAIK shuttle.`
          : `Status boarding ${sh.passengerName} dikembalikan ke Aktif.`
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal memperbarui status boarding shuttle.');
    } finally {
      setBusyId('');
    }
  }

  async function handleAdminCancelPadel(p) {
    if (!p?.id) return;
    setBusyId(p.id);
    setErrorMsg('');
    try {
      const res = await apiFetch(`/api/admin/padel/${encodeURIComponent(p.id)}/cancel`, {
        method: 'POST',
        requireAuth: true
      });
      showToast(`Booking ${p.bookingCode} dibatalkan & ${res?.releasedSlots || 1} slot lapangan dilepas kembali.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal membatalkan booking BPC Padel.');
    } finally {
      setBusyId('');
    }
  }

  async function handleToggleWaitlistContacted(w) {
    if (!w?.id) return;
    setBusyId(w.id);
    setErrorMsg('');
    try {
      const res = await apiFetch(`/api/admin/padel-waitlist/${encodeURIComponent(w.id)}/contacted`, {
        method: 'POST',
        requireAuth: true
      });
      showToast(
        res?.waitlist?.status === 'contacted'
          ? `${w.playerName} ditandai SUDAH DIHUBUNGI.`
          : `Status waitlist ${w.playerName} dikembalikan ke Menunggu.`
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal memperbarui status waitlist.');
    } finally {
      setBusyId('');
    }
  }

  async function handleMarkPaid(bookingId) {
    setBusyId(bookingId);
    try {
      await apiFetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}/mark-paid`, {
        method: 'POST',
        requireAuth: true
      });
      showToast('Pembayaran ditandai lunas.');
      await loadOverview();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menandai lunas.');
    } finally {
      setBusyId('');
    }
  }

  async function handleAdminCancel(bookingId) {
    setBusyId(bookingId);
    try {
      await apiFetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}/cancel`, {
        method: 'POST',
        requireAuth: true
      });
      showToast('Reservasi dibatalkan & kuota kamar dilepas kembali.');
      await loadOverview();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal membatalkan reservasi.');
    } finally {
      setBusyId('');
    }
  }

  async function handleSaveRoom(roomId) {
    const ed = roomEdits[roomId];
    if (!ed) return;
    setBusyId(roomId);
    try {
      await apiFetch(`/api/admin/rooms/${encodeURIComponent(roomId)}`, {
        method: 'PATCH',
        requireAuth: true,
        body: {
          availableUnits: ed.availableUnits,
          basePrice: ed.basePrice
        }
      });
      showToast('Kuota & tarif kamar tersimpan.');
      onCatalogUpdated?.();
      await loadOverview();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal memperbarui kamar.');
    } finally {
      setBusyId('');
    }
  }

  async function handleCreateMember(e) {
    e.preventDefault();
    setErrorMsg('');
    setBusyId('new-member');
    try {
      const res = await apiFetch('/api/admin/members', {
        method: 'POST',
        requireAuth: true,
        body: {
          name: newMemberForm.name,
          email: newMemberForm.email,
          whatsapp: newMemberForm.whatsapp,
          tier: newMemberForm.tier,
          points: Number(newMemberForm.points) || 0,
          rsvpResort: Boolean(newMemberForm.rsvpResort)
        }
      });
      showToast(`Kartu ${res?.member?.code || ''} (${res?.member?.tier || newMemberForm.tier}) berhasil diterbitkan.`);
      setNewMemberForm(EMPTY_MEMBER_FORM);
      setShowNewMemberForm(false);
      await loadOverview();
      if (res?.member?.uid || res?.member?.id) {
        setPreviewMemberUid(res.member.uid || res.member.id);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menerbitkan kartu member.');
    } finally {
      setBusyId('');
    }
  }

  async function handleSaveMember(uid) {
    const ed = memberEdits[uid];
    if (!ed || !uid) return;
    setBusyId(`member-${uid}`);
    setErrorMsg('');
    try {
      await apiFetch(`/api/admin/members/${encodeURIComponent(uid)}`, {
        method: 'PATCH',
        requireAuth: true,
        body: {
          tier: ed.tier,
          points: ed.points
        }
      });
      showToast(`Kartu member diperbarui (${ed.tier} · ${Number(ed.points || 0).toLocaleString('id-ID')} poin).`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menyimpan perubahan member.');
    } finally {
      setBusyId('');
    }
  }

  async function handleQuickBonusPoints(m, delta) {
    const uid = m.uid || m.id;
    if (!uid) return;
    setBusyId(`bonus-${uid}`);
    setErrorMsg('');
    try {
      await apiFetch(`/api/admin/members/${encodeURIComponent(uid)}`, {
        method: 'PATCH',
        requireAuth: true,
        body: { pointsDelta: delta }
      });
      showToast(`+${delta} poin bonus berhasil ditambahkan ke ${m.name || m.code}.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menambah poin bonus.');
    } finally {
      setBusyId('');
    }
  }

  async function handleInquiryStatus(inqId, nextStatus) {
    setBusyId(inqId);
    try {
      await apiFetch(`/api/admin/inquiries/${encodeURIComponent(inqId)}`, {
        method: 'PATCH',
        requireAuth: true,
        body: { status: nextStatus }
      });
      showToast('Status inquiry CRM berhasil diperbarui.');
      await loadOverview();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal memperbarui status inquiry.');
    } finally {
      setBusyId('');
    }
  }

  const mallTenantsForForm = useMemo(
    () => SEED_TENANTS.filter((t) => t.mallId === promoForm.mallId),
    [promoForm.mallId]
  );

  const logoPresets = useMemo(
    () => data?.logoPresets || TENANT_LOGO_PRESETS,
    [data?.logoPresets]
  );

  const filteredMallPromos = useMemo(() => {
    const list = data?.mallPromos || [];
    if (promoMallFilter === 'ALL') return list;
    return list.filter((p) => p.mallId === promoMallFilter);
  }, [data?.mallPromos, promoMallFilter]);

  function findPresetLogoForTenant(tenantName) {
    const lower = String(tenantName || '').toLowerCase();
    const match = logoPresets.find(
      (lp) =>
        lp.label.toLowerCase() === lower ||
        lower.includes(lp.label.toLowerCase()) ||
        lp.label.toLowerCase().includes(lower)
    );
    return match ? match.logoUrl : '';
  }

  function handlePromoMallChange(nextMallId) {
    const firstTenant = SEED_TENANTS.find((t) => t.mallId === nextMallId);
    const brand = firstTenant ? getTenantBrandInfo(firstTenant.name) : { logoUrl: '', websiteUrl: '' };
    const matchedLogo = brand.logoUrl || (firstTenant ? findPresetLogoForTenant(firstTenant.name) : '');
    setPromoForm((prev) => ({
      ...prev,
      mallId: nextMallId,
      tenantId: firstTenant?.id || '',
      tenant: firstTenant?.name || '',
      floor: firstTenant?.floor || '',
      unit: firstTenant?.unit || '',
      logoUrl: matchedLogo || prev.logoUrl,
      websiteUrl: brand.websiteUrl || ''
    }));
  }

  function handlePromoTenantSelect(tenantId) {
    const found = mallTenantsForForm.find((t) => t.id === tenantId);
    if (!found) return;
    const brand = getTenantBrandInfo(found.name);
    const matchedLogo = brand.logoUrl || findPresetLogoForTenant(found.name);
    setPromoForm((prev) => ({
      ...prev,
      tenantId: found.id,
      tenant: found.name,
      floor: found.floor || '',
      unit: found.unit || '',
      logoUrl: matchedLogo || prev.logoUrl,
      websiteUrl: brand.websiteUrl || prev.websiteUrl
    }));
  }

  function handleLogoFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 250 * 1024) {
      setErrorMsg('Ukuran file logo maksimal 250 KB (PNG, JPG, WEBP, atau SVG).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setErrorMsg('');
        setPromoForm((prev) => ({ ...prev, logoUrl: reader.result }));
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmitMallPromo(e) {
    e.preventDefault();
    setBusyId('promo-form');
    setErrorMsg('');
    try {
      const endpoint = editingPromoId
        ? `/api/admin/mall-promos/${encodeURIComponent(editingPromoId)}`
        : '/api/admin/mall-promos';
      const method = editingPromoId ? 'PATCH' : 'POST';
      await apiFetch(endpoint, {
        method,
        requireAuth: true,
        body: promoForm
      });
      showToast(editingPromoId ? 'Promo & logo tenant berhasil diperbarui.' : 'Promo & logo tenant baru ditambahkan ke halaman mall.');
      setEditingPromoId('');
      setPromoForm({ ...EMPTY_PROMO_FORM, mallId: promoForm.mallId });
      onMallPromosUpdated?.();
      await loadOverview();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menyimpan promo mall.');
    } finally {
      setBusyId('');
    }
  }

  function handleEditMallPromo(pr) {
    setEditingPromoId(pr.id);
    const brand = getTenantBrandInfo(pr.tenant);
    setPromoForm({
      mallId: pr.mallId || 'basko-city-mall',
      tenantId: pr.tenantId || '',
      tenant: pr.tenant || '',
      floor: pr.floor || '',
      unit: pr.unit || '',
      logoUrl: pr.logoUrl || brand.logoUrl || '',
      websiteUrl: pr.websiteUrl || brand.websiteUrl || '',
      tag: pr.tag || 'PROMO TENANT',
      title: pr.title || '',
      desc: pr.desc || '',
      period: pr.period || 'Berlaku Bulan Ini',
      active: pr.active !== false
    });
    setFormOpen('promo');
    goTo('promos');
  }

  async function handleToggleMallPromoActive(pr) {
    setBusyId(pr.id);
    try {
      await apiFetch(`/api/admin/mall-promos/${encodeURIComponent(pr.id)}`, {
        method: 'PATCH',
        requireAuth: true,
        body: { active: pr.active === false }
      });
      showToast(pr.active === false ? 'Promo mall diaktifkan kembali.' : 'Promo mall disembunyikan sementara.');
      onMallPromosUpdated?.();
      await loadOverview();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal mengubah status promo.');
    } finally {
      setBusyId('');
    }
  }

  async function handleDeleteMallPromo(pr) {
    setBusyId(pr.id);
    try {
      await apiFetch(`/api/admin/mall-promos/${encodeURIComponent(pr.id)}`, {
        method: 'DELETE',
        requireAuth: true
      });
      if (editingPromoId === pr.id) {
        setEditingPromoId('');
        setPromoForm(EMPTY_PROMO_FORM);
      }
      showToast(`Promo ${pr.tenant} berhasil dihapus.`);
      onMallPromosUpdated?.();
      await loadOverview();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menghapus promo.');
    } finally {
      setBusyId('');
    }
  }

  async function handleSubmitMallEvent(e) {
    e.preventDefault();
    setBusyId('event-form');
    setErrorMsg('');
    try {
      const endpoint = editingEventId
        ? `/api/admin/mall-events/${encodeURIComponent(editingEventId)}`
        : '/api/admin/mall-events';
      const method = editingEventId ? 'PATCH' : 'POST';
      const { startAt, endAt, ...fields } = eventForm;
      await apiFetch(endpoint, {
        method,
        requireAuth: true,
        body: { ...fields, startIso: fromWibInput(startAt), endIso: fromWibInput(endAt), quota: Number(eventForm.quota) || 0 }
      });
      showToast(editingEventId ? 'Event diperbarui.' : 'Event baru sudah tampil di kalender.');
      setEditingEventId('');
      setEventForm({ ...EMPTY_EVENT_FORM, mallId: eventForm.mallId });
      onMallEventsUpdated?.();
      await loadOverview();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menyimpan event atrium.');
    } finally {
      setBusyId('');
    }
  }

  function handleEditMallEvent(ev) {
    setEditingEventId(ev.id);
    setEventForm({
      mallId: ev.mallId || 'basko-city-mall',
      title: ev.title || '',
      category: ev.category || 'ATRIUM EVENT',
      location: ev.location || '',
      dateLabel: ev.dateLabel || '',
      desc: ev.desc || '',
      ctaNote: ev.ctaNote || '',
      externalUrl: ev.externalUrl || '',
      startAt: toWibInput(ev.startIso),
      endAt: toWibInput(ev.endIso),
      quota: ev.quota ? String(ev.quota) : '',
      active: ev.active !== false
    });
    setFormOpen('event');
    goTo('events');
  }

  async function handleDeleteMallEvent(ev) {
    setBusyId(ev.id);
    try {
      await apiFetch(`/api/admin/mall-events/${encodeURIComponent(ev.id)}`, {
        method: 'DELETE',
        requireAuth: true
      });
      if (editingEventId === ev.id) {
        setEditingEventId('');
        setEventForm(EMPTY_EVENT_FORM);
      }
      showToast(`Event "${ev.title}" berhasil dihapus.`);
      onMallEventsUpdated?.();
      await loadOverview();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menghapus event.');
    } finally {
      setBusyId('');
    }
  }

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = data?.bookings || [];
    return list.filter((b) => {
      if (bookingStatusFilter === 'PAID') {
        if (b.payment?.status !== 'paid') return false;
      } else if (bookingStatusFilter === 'PENDING') {
        if (!['confirmed', 'pending_payment'].includes(b.status) || b.payment?.status === 'paid') return false;
      } else if (bookingStatusFilter === 'WAIT') {
        if (b.status !== 'pending_payment' || b.payment?.status === 'paid') return false;
      } else if (bookingStatusFilter === 'HOTEL') {
        if (b.status !== 'confirmed' || b.payment?.status === 'paid') return false;
      } else if (bookingStatusFilter === 'REFUND') {
        if (b.payment?.status !== 'refund_pending') return false;
      } else if (bookingStatusFilter === 'PRECHECKIN') {
        if (!b.preCheckIn) return false;
      } else if (bookingStatusFilter === 'CANCELLED') {
        if (!['cancelled', 'expired'].includes(b.status)) return false;
      }
      if (!q) return true;
      return (
        (b.bookingCode || '').toLowerCase().includes(q) ||
        (b.guestName || '').toLowerCase().includes(q) ||
        (b.guestEmail || '').toLowerCase().includes(q) ||
        (b.roomName || '').toLowerCase().includes(q)
      );
    });
  }, [data?.bookings, searchQuery, bookingStatusFilter]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    const list = data?.members || [];
    return list.filter((m) => {
      if (memberTierFilter !== 'ALL' && (m.tier || 'Classic') !== memberTierFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (m.name || '').toLowerCase().includes(q) ||
        (m.code || '').toLowerCase().includes(q) ||
        (m.email || '').toLowerCase().includes(q) ||
        (m.whatsapp || '').toLowerCase().includes(q)
      );
    });
  }, [data?.members, memberSearch, memberTierFilter]);

  if (!user || forbidden) {
    return (
      <main className="admin-gate-section">
        <div className="container" style={{ maxWidth: 480 }}>
          <div className="admin-gate-auth" style={{ borderRadius: 20 }}>
            <h1 style={{ margin: '0 0 8px', fontSize: 24, fontWeight: 800 }}>Masuk admin</h1>
            <p style={{ margin: '0 0 16px', fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.6 }}>
              {forbidden ? `Akun ${user?.email} belum punya akses admin.` : 'Khusus petugas Basko Lifestyle. Gunakan akun Google yang sudah didaftarkan.'}
            </p>
            {!forbidden && <SignInError error={errorMsg} style={{ marginBottom: 14 }} />}
            <div style={{ display: 'grid', gap: 10 }}>
              {!user && (
                <button type="button" className="btn btn-primary btn-lg" style={{ justifyContent: 'center' }} onClick={handleAdminSignIn}>
                  <ShieldCheck size={16} /> Masuk dengan Google
                </button>
              )}
              <button type="button" className="btn btn-outline" style={{ justifyContent: 'center' }} onClick={onBackHome}>
                <ArrowLeft size={14} /> Kembali ke beranda
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const stats = data?.stats || {};
  const gw = data?.gateway || {};
  const bookings = data?.bookings || [];
  const padel = data?.padelBookings || [];
  const waitlist = data?.padelWaitlist || [];
  const receipts = data?.mallReceipts || [];
  const vouchers = data?.vouchers || [];
  const shuttle = data?.shuttleReservations || [];
  const inquiries = data?.inquiries || [];
  const collectionPct =
    Number(stats.grossHotelVolume) > 0
      ? Math.min(100, Math.round((Number(stats.paidRevenue || 0) / Number(stats.grossHotelVolume)) * 100))
      : 0;

  const hotelRefunds = stats.refundsPending || 0;
  const padelRefunds = padel.filter((p) => p.paymentStatus === 'refund_pending').length;
  const receiptsToCheck = stats.mallReceiptsPending || 0;
  const newInquiries = inquiries.filter((x) => (x.status || 'received') === 'received').length;
  const waitingCount = bookings.filter((b) => b.status === 'pending_payment' && b.payment?.status !== 'paid').length;
  const payAtHotelCount = bookings.filter((b) => b.status === 'confirmed' && b.payment?.status !== 'paid').length;

  // Yang menunggu petugas. Jumlahnya sama dengan angka di kotak utama.
  const tasks = [
    { id: 'receipts', icon: Receipt, n: receiptsToCheck, label: 'Periksa struk', tone: 'gold', go: () => goTo('receipts') },
    { id: 'refund', icon: Undo2, n: hotelRefunds, label: 'Kembalikan dana', tone: 'red', go: () => goTo('bookings', 'REFUND') },
    { id: 'padel-refund', icon: Undo2, n: padelRefunds, label: 'Refund padel', tone: 'red', go: () => goTo('padel') },
    { id: 'inquiry', icon: Megaphone, n: newInquiries, label: 'Inquiry baru', tone: 'gold', go: () => goTo('inquiries') }
  ];
  const actionTotal = tasks.reduce((sum, t) => sum + t.n, 0);
  const firstTask = tasks.find((t) => t.n > 0);
  const tiles = [
    ...tasks.filter((t) => t.n > 0 || t.id === 'receipts' || t.id === 'refund'),
    { id: 'wait', icon: Clock, n: waitingCount, label: 'Menunggu bayar', tone: 'gold', go: () => goTo('bookings', 'WAIT') },
    { id: 'hotel', icon: Building2, n: payAtHotelCount, label: 'Bayar di hotel', tone: 'gold', go: () => goTo('bookings', 'HOTEL') }
  ];

  const points = (stats.totalPointsIssued ?? 0).toLocaleString('id-ID');
  const statCards = [
    {
      id: 'revenue', label: 'Omzet hotel', value: shortIDR(stats.grossHotelVolume), note: `Lunas ${collectionPct}%`, meter: collectionPct,
      facts: [['Total', formatIDR(stats.grossHotelVolume)], ['Lunas', formatIDR(stats.paidRevenue)], ['Menunggu bayar', formatIDR(stats.pendingRevenue)], ['Bayar di hotel', formatIDR(stats.payAtHotelRevenue)]]
    },
    {
      id: 'rooms', label: 'Kamar', value: `${stats.confirmedBookings ?? 0} aktif`, note: `dari ${stats.totalBookings ?? 0} pesanan`,
      facts: [['Pesanan aktif', stats.confirmedBookings ?? 0], ['Semua pesanan', stats.totalBookings ?? 0], ['Pre-check-in', stats.preCheckInsCount ?? 0], ['Transaksi hotel, padel, shuttle', (stats.confirmedBookings || 0) + padel.length + shuttle.length]]
    },
    {
      id: 'padel', label: 'Padel', value: `${stats.padelBookingsCount ?? 0} sesi`, note: formatIDR(stats.padelRevenue),
      facts: [['Sesi', stats.padelBookingsCount ?? 0], ['Omzet', formatIDR(stats.padelRevenue)], ['Daftar tunggu', waitlist.length]]
    },
    {
      id: 'members', label: 'Member', value: (stats.membersCount ?? 0).toLocaleString('id-ID'), note: `${points} poin`,
      facts: [['Member', stats.membersCount ?? 0], ['Poin beredar', points], ['Struk disetujui', stats.mallReceiptsCount ?? 0], ['Belanja di mal', formatIDR(stats.mallReceiptsVolume)]]
    }
  ];
  const openCard = statCards.find((c) => c.id === openStat);

  const NAV = [
    ['bookings', 'Hotel', Building2], ['rooms', 'Kuota', Sliders], ['padel', 'Padel', Trophy], ['members', 'Member', Award],
    ['receipts', 'Struk', Receipt], ['promos', 'Promo', ShoppingBag], ['events', 'Event', Calendar], ['inquiries', 'Inquiry', Megaphone],
    ...(IS_DEMO ? [['messages', 'Pesan', MessageCircle]] : [])
  ];

  const bookingFilters = [
    ['ALL', 'Semua'], ['PENDING', 'Belum bayar'], ['PAID', 'Lunas'], ['PRECHECKIN', 'Pre-check-in'], ['REFUND', 'Refund'], ['CANCELLED', 'Batal'],
    ...(bookingStatusFilter === 'WAIT' ? [['WAIT', 'Menunggu bayar']] : []),
    ...(bookingStatusFilter === 'HOTEL' ? [['HOTEL', 'Bayar di hotel']] : [])
  ];

  function bookingLook(b) {
    if (b.payment?.status === 'refund_pending') return { icon: Undo2, tone: 'red', state: 'Perlu refund' };
    if (b.payment?.status === 'refunded') return { icon: Undo2, tone: 'mute', state: 'Dana kembali' };
    if (b.status === 'cancelled') return { icon: Ban, tone: 'mute', state: 'Dibatalkan' };
    if (b.status === 'expired') return { icon: Ban, tone: 'mute', state: 'Kedaluwarsa' };
    if (b.payment?.status === 'paid') return { icon: CheckCircle2, tone: 'green', state: 'Lunas' };
    if (b.status === 'pending_payment') return { icon: Clock, tone: 'gold', state: 'Menunggu bayar' };
    if (b.status === 'confirmed') return { icon: Building2, tone: 'gold', state: 'Bayar di hotel' };
    return { icon: TriangleAlert, tone: 'gold', state: bookingStatusView(b.status).label };
  }

  const mallName = (id) => (id === 'basko-city-mall' ? 'Basko City Mall' : 'Basko Grand Mall');
  const exportButton = (key, label) => (
    <button type="button" className="btn btn-outline btn-sm" onClick={() => handleExportCsv(key)} aria-label={`Unduh CSV ${label}`}>
      <Download size={15} /> CSV
    </button>
  );
  const dangerBtn = 'btn btn-outline btn-sm danger';
  const mainBtn = 'btn btn-gold btn-sm';

  return (
    <main className="adm">
      <div className="container adm-wrap">
        <div className="adm-top">
          <h1>Dashboard</h1>
          <button type="button" className="btn btn-outline" onClick={() => { setShowNewMemberForm(true); goTo('members'); }} aria-label="Terbitkan kartu member">
            <Plus size={17} /> <span className="adm-wide">Kartu Member</span>
          </button>
          <details className="adm-menu">
            <summary className="adm-round" aria-label="Menu lainnya"><Ellipsis size={20} /></summary>
            <div onClick={(e) => { if (e.target.closest('button')) e.currentTarget.parentElement.open = false; }}>
              <button type="button" onClick={loadOverview} disabled={loading}><RefreshCw size={16} /> {loading ? 'Memuat…' : 'Segarkan'}</button>
              <button type="button" onClick={() => handleExportCsv('bookings')}><Download size={16} /> Export CSV</button>
              <button type="button" onClick={() => window.print()}><Printer size={16} /> Cetak Shift</button>
              <button type="button" onClick={toggleTheme}>{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />} {theme === 'dark' ? 'Mode terang' : 'Mode gelap'}</button>
              <dl>
                <dt>Akun</dt><dd>{data?.adminEmail || user?.email}</dd>
                <dt>Pembayaran</dt><dd>{gw.activeProvider === 'xendit' ? 'Xendit Live' : gw.activeProvider === 'duitku' ? 'Duitku Live' : 'Belum aktif'}</dd>
                <dt>Sistem hotel</dt><dd>{gw.pmsWebhookConfigured ? 'Tersambung' : 'Belum tersambung'}</dd>
              </dl>
            </div>
          </details>
        </div>

        {toast && <div className="adm-toast" role="status"><CheckCircle2 size={17} /> {toast}</div>}
        {errorMsg && <div className="adm-alert" role="alert"><TriangleAlert size={18} /> <span>{errorMsg.message || errorMsg}</span></div>}

        {data?.paymentIncidents?.length > 0 && (
          <details className="adm-alert">
            <summary><TriangleAlert size={18} /> {data.paymentIncidents.length} pembayaran perlu dicek</summary>
            <ul>
              {data.paymentIncidents.map((x) => (
                <li key={x.id}>
                  {x.bookingCode || 'Tanpa kode'} · {formatIDR(Number(x.amount) || 0)} · {x.provider} ·{' '}
                  {{
                    paid_twice: 'dibayar dua kali: di hotel dan online',
                    amount_mismatch: 'jumlah tidak sama dengan tagihan',
                    currency_mismatch: 'mata uang berbeda',
                    reference_mismatch: 'nomor tagihan tidak cocok',
                    payment_not_found: 'pesanan tidak ditemukan'
                  }[x.reason] || x.reason}
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="adm-view" role="group" aria-label="Pilih tampilan">
          {[['daily', 'Harian'], ['group', 'Ringkasan Grup']].map(([id, label]) => (
            <button key={id} type="button" className={`pill ${view === id ? 'active' : ''}`} aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>
          ))}
        </div>

        {view === 'group' && <GroupSummary group={data?.group} sample={IS_DEMO} />}

        {view === 'daily' && <>
        <section className="adm-hero" aria-label="Perlu tindakan">
          <div>
            <span>Perlu tindakan</span>
            <strong className="tabular">{data ? actionTotal : '…'}</strong>
          </div>
          {firstTask
            ? <button type="button" className="btn" onClick={firstTask.go}>Mulai <ChevronRight size={16} /></button>
            : data && <span className="adm-done"><CheckCircle2 size={18} /> Beres</span>}
        </section>

        <div className="adm-tiles">
          {tiles.map((t) => (
            <button key={t.id} type="button" className="adm-tile" onClick={t.go}>
              <span className={`adm-ico t-${t.n > 0 ? t.tone : 'mute'}`}><t.icon size={20} aria-hidden="true" /></span>
              <strong className={`tabular c-${t.n > 0 ? t.tone : 'mute'}`}>{t.n}</strong>
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        <div className="adm-stats">
          {statCards.map((c) => (
            <button key={c.id} type="button" className="adm-stat" aria-expanded={openStat === c.id} onClick={() => setOpenStat(openStat === c.id ? '' : c.id)}>
              <span>{c.label} <ChevronRight size={16} aria-hidden="true" /></span>
              <strong className="tabular">{c.value}</strong>
              <small className="tabular">{c.note}</small>
              {c.meter !== undefined && <i className="adm-meter"><i style={{ width: `${c.meter}%` }} /></i>}
            </button>
          ))}
        </div>
        {openCard && (
          <div className="adm-detail adm-stat-detail" role="region" aria-label={`Rincian ${openCard.label}`}>
            {openCard.facts.map(([label, value]) => <Fact key={label} label={label}>{String(value)}</Fact>)}
          </div>
        )}

        <nav className="adm-nav" aria-label="Bagian dashboard" id="adm-work">
          {NAV.map(([id, label, Icon]) => (
            <button key={id} type="button" className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
              <Icon size={20} aria-hidden="true" />{label}
            </button>
          ))}
        </nav>

        {tab === 'messages' && IS_DEMO && <RemindersPanel data={data} />}

        {tab === 'bookings' && (
          <section className="adm-panel">
            <Head title="Pesanan kamar" count={bookings.length} />
            <div className="adm-filter">
              <label className="search-box">
                <Search size={16} aria-hidden="true" />
                <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Cari nama atau kode" aria-label="Cari kode, nama tamu, email, atau kamar" />
              </label>
              {bookingFilters.map(([id, label]) => (
                <button key={id} type="button" className={`pill ${bookingStatusFilter === id ? 'active' : ''}`} aria-pressed={bookingStatusFilter === id} onClick={() => setBookingStatusFilter(id)}>{label}</button>
              ))}
            </div>
            {filteredBookings.length === 0 && <div className="adm-empty">Tidak ada pesanan di sini.</div>}
            {filteredBookings.map((b) => {
              const look = bookingLook(b);
              const live = ['confirmed', 'pending_payment'].includes(b.status);
              const refund = b.payment?.status === 'refund_pending';
              const unpaid = live && b.payment?.status !== 'paid';
              return (
                <Row
                  key={b.id}
                  {...look}
                  title={b.guestName}
                  sub={`${b.roomName} · ${shortStay(b.checkIn, b.checkOut)}`}
                  amount={formatIDR(b.totalPrice)}
                  actions={(unpaid || refund) && (
                    <>
                      {unpaid && confirmButton(`paid:${b.id}`, 'Tandai lunas', () => handleMarkPaid(b.id), mainBtn)}
                      {refund && confirmButton(`refund:${b.id}`, 'Dana sudah dikembalikan', () => act(b.id, `/api/admin/bookings/${encodeURIComponent(b.id)}/mark-refunded`, 'Pengembalian dana dicatat.'), mainBtn)}
                    </>
                  )}
                >
                  <Fact label="Kode">{b.bookingCode}</Fact>
                  <Fact label="Kontak">{b.guestPhone}<br />{b.guestEmail}</Fact>
                  <Fact label="Menginap">{b.propertyName}<br />{formatDate(b.checkIn)} – {formatDate(b.checkOut)}<br />{b.nights} malam, {b.roomsCount} kamar</Fact>
                  <Fact label="Paket">{b.ratePlanLabel}</Fact>
                  <Fact label="Status">{bookingStatusView(b.status).label}<br />{formatPaymentBadge(b.payment, b.paymentMethod).label}</Fact>
                  {b.pmsSync && <Fact label="Sistem hotel">PMS: {b.pmsSync.status}</Fact>}
                  {b.preCheckIn && (
                    <Fact label="Permintaan check-in">
                      Tiba {b.preCheckIn.etaTime} · {b.preCheckIn.bedPreference} · {b.preCheckIn.floorPreference}{b.preCheckIn.airportTransfer ? ' · Jemput BIM' : ''}
                    </Fact>
                  )}
                  {live && <div className="adm-detail-actions">{confirmButton(`cancel:${b.id}`, 'Batalkan pesanan', () => handleAdminCancel(b.id), dangerBtn)}</div>}
                </Row>
              );
            })}
          </section>
        )}

        {tab === 'rooms' && (
          <section className="adm-panel">
            <Head title="Kuota & tarif" count={data?.rooms?.length || 0} info="Kuota adalah jumlah kamar per malam yang boleh dijual lewat website. Perubahan langsung berlaku di halaman pemesanan." />
            {(data?.rooms || []).map((room) => {
              const ed = roomEdits[room.id] || { availableUnits: room.availableUnits, basePrice: room.basePrice };
              return (
                <Row
                  key={room.id}
                  icon={Building2}
                  media={room.image ? <img src={room.image} alt="" className="adm-thumb" /> : null}
                  title={room.name}
                  sub={room.propertyName}
                  actions={<div className="adm-room-edit"><div className="form-field">
                        <label>Kuota</label>
                        <input
                          type="number"
                          min={0}
                          max={200}
                          value={ed.availableUnits}
                          onChange={(e) =>
                            setRoomEdits((prev) => ({
                              ...prev,
                              [room.id]: { ...ed, availableUnits: e.target.value }
                            }))
                          }
                        />
                      </div>

                      <div className="form-field">
                        <label>Tarif (Rp)</label>
                        <input
                          type="number"
                          min={200000}
                          step={10000}
                          value={ed.basePrice}
                          onChange={(e) =>
                            setRoomEdits((prev) => ({
                              ...prev,
                              [room.id]: { ...ed, basePrice: e.target.value }
                            }))
                          }
                        />
                      </div>

                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        
                        disabled={busyId === room.id}
                        onClick={() => handleSaveRoom(room.id)}
                      >
                        {busyId === room.id ? 'Menyimpan...' : 'Simpan'}
                      </button></div>}
                >
                  <Fact label="Tarif member Classic">{formatIDR(memberNightlyRate(Number(ed.basePrice || 0), 'Classic'))}</Fact>
                  <Fact label="Tarif member Platinum">{formatIDR(memberNightlyRate(Number(ed.basePrice || 0), 'Platinum'))}</Fact>
                </Row>
              );
            })}
          </section>
        )}

        {tab === 'padel' && (
          <>
            <section className="adm-panel">
              <Head title="Padel" count={padel.length} info="Lapangan BPC Lt. 4. Membatalkan pesanan otomatis melepas slotnya untuk pemain lain.">{exportButton('padel', 'padel')}</Head>
              {padel.length === 0 && <div className="adm-empty">Belum ada pesanan lapangan.</div>}
              {padel.map((p) => {
                const cancelled = p.status === 'cancelled';
                const refund = p.paymentStatus === 'refund_pending';
                const paid = p.paymentStatus === 'paid';
                const look = refund
                  ? { icon: Undo2, tone: 'red', state: 'Perlu refund' }
                  : cancelled
                  ? { icon: Ban, tone: 'mute', state: 'Dibatalkan' }
                  : paid
                  ? { icon: CheckCircle2, tone: 'green', state: 'Lunas' }
                  : { icon: Trophy, tone: 'gold', state: 'Bayar di lokasi' };
                return (
                  <Row
                    key={p.id}
                    {...look}
                    title={p.playerName}
                    sub={`${shortDay(p.date)} · ${p.timeLabel}`}
                    amount={formatIDR(p.totalPrice)}
                    actions={(refund || (!cancelled && !paid)) && (
                      <>
                        {refund && confirmButton(`refund:${p.id}`, 'Dana sudah dikembalikan', () => act(p.id, `/api/admin/padel/${encodeURIComponent(p.id)}/mark-refunded`, 'Pengembalian dana dicatat.'), mainBtn)}
                        {!cancelled && !paid && confirmButton(`paid:${p.id}`, 'Tandai lunas', () => act(p.id, `/api/admin/padel/${encodeURIComponent(p.id)}/mark-paid`, 'Pembayaran padel dicatat lunas.'), mainBtn)}
                      </>
                    )}
                  >
                    <Fact label="Kode">{p.bookingCode}</Fact>
                    <Fact label="Lapangan">{p.courtName}<br />{p.durationHours || 1} jam</Fact>
                    <Fact label="Telepon">{p.playerPhone}</Fact>
                    <Fact label="Tanggal">{formatDate(p.date)}</Fact>
                    <Fact label="Cara bayar">{p.paymentChannelLabel || 'Bayar di lokasi'}</Fact>
                    {!cancelled && <div className="adm-detail-actions">{confirmButton(`cancel:${p.id}`, 'Batalkan & lepas slot', () => handleAdminCancelPadel(p), dangerBtn)}</div>}
                  </Row>
                );
              })}
            </section>

            <section className="adm-panel">
              <Head title="Daftar tunggu" count={waitlist.length}>{exportButton('waitlist', 'daftar tunggu')}</Head>
              {waitlist.length === 0 && <div className="adm-empty">Tidak ada yang menunggu.</div>}
              {waitlist.map((w) => {
                const contacted = w.status === 'contacted';
                const cleanWa = String(w.playerPhone || '').replace(/[^0-9]/g, '').replace(/^0/, '62');
                const waText = encodeURIComponent(
                  `Halo ${w.playerName}, kabar baik dari BPC Padel Padang! Slot ${w.courtName} tanggal ${w.date} pukul ${w.timeLabel} WIB saat ini tersedia. Apakah ingin kami amankan?`
                );
                return (
                  <Row
                    key={w.id}
                    icon={contacted ? CheckCircle2 : Clock}
                    tone={contacted ? 'green' : 'gold'}
                    title={w.playerName}
                    sub={`${shortDay(w.date)} · ${w.timeLabel}`}
                    state={contacted ? 'Dihubungi' : 'Menunggu'}
                    actions={(
                      <>
                        {cleanWa && (
                          <a href={`https://wa.me/${cleanWa}?text=${waText}`} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">
                            <MessageCircle size={14} /> WhatsApp
                          </a>
                        )}
                        <button type="button" className={contacted ? 'btn btn-outline btn-sm' : mainBtn} disabled={busyId === w.id} onClick={() => handleToggleWaitlistContacted(w)}>
                          {contacted ? 'Tandai Menunggu' : 'Tandai Dihubungi'}
                        </button>
                      </>
                    )}
                  >
                    <Fact label="Telepon">{w.playerPhone}</Fact>
                    <Fact label="Lapangan">{w.courtName}</Fact>
                  </Row>
                );
              })}
            </section>
          </>
        )}

        {tab === 'members' && (
          <section className="adm-panel">
            <Head title="Member" count={(data?.members || []).length} info="Terbitkan kartu, ubah level, sesuaikan poin, dan lihat kartu beserta QR-nya.">
              {exportButton('members', 'member')}
              <button type="button" className={mainBtn} onClick={() => setShowNewMemberForm((v) => !v)}>
                <Plus size={15} /> {showNewMemberForm ? 'Tutup Form' : 'Kartu baru'}
              </button>
            </Head>
            {showNewMemberForm && (
                <form
                  onSubmit={handleCreateMember}
                  className="adm-form"
                >
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--ink)' }}>
                    Terbitkan Kartu Member Baru (Otomatis ID BSK &amp; QR Kasir)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
                    <div className="form-field">
                      <label>Nama Pemegang Kartu *</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        placeholder="Nama lengkap tamu / VIP"
                        value={newMemberForm.name}
                        onChange={(e) => setNewMemberForm((f) => ({ ...f, name: e.target.value }))}
                      />
                    </div>
                    <div className="form-field">
                      <label>Email</label>
                      <input
                        type="email"
                        placeholder="nama@email.com"
                        value={newMemberForm.email}
                        onChange={(e) => setNewMemberForm((f) => ({ ...f, email: e.target.value }))}
                      />
                    </div>
                    <div className="form-field">
                      <label>WhatsApp</label>
                      <input
                        type="tel"
                        placeholder="0812xxxxxxxx"
                        value={newMemberForm.whatsapp}
                        onChange={(e) => setNewMemberForm((f) => ({ ...f, whatsapp: e.target.value }))}
                      />
                    </div>
                    <div className="form-field">
                      <label>Level Kartu</label>
                      <select
                        value={newMemberForm.tier}
                        onChange={(e) => setNewMemberForm((f) => ({ ...f, tier: e.target.value }))}
                      >
                        {MEMBER_TIERS.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </div>
                    <div className="form-field">
                      <label>Saldo Poin Awal</label>
                      <input
                        type="number"
                        min={0}
                        max={1000000}
                        step={50}
                        value={newMemberForm.points}
                        onChange={(e) => setNewMemberForm((f) => ({ ...f, points: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={newMemberForm.rsvpResort}
                        onChange={(e) => setNewMemberForm((f) => ({ ...f, rsvpResort: e.target.checked }))}
                      />
                      Minta kabar peresmian Basko Resort (29 Mei 2027)
                    </label>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={busyId === 'new-member'}>
                      <Award size={13} /> {busyId === 'new-member' ? 'Menerbitkan...' : 'Terbitkan Kartu Sekarang'}
                    </button>
                  </div>
                </form>
              )}
            <div className="adm-filter">
              <label className="search-box">
                <Search size={16} aria-hidden="true" />
                <input type="text" value={memberSearch} onChange={(e) => setMemberSearch(e.target.value)} placeholder="Cari nama atau kode" aria-label="Cari nama, kode, email, atau WhatsApp member" />
              </label>
              {['ALL', 'Platinum', 'Gold', 'Silver', 'Classic'].map((t) => (
                <button key={t} type="button" className={`pill ${memberTierFilter === t ? 'active' : ''}`} aria-pressed={memberTierFilter === t} onClick={() => setMemberTierFilter(t)}>{t === 'ALL' ? 'Semua' : t}</button>
              ))}
            </div>
            {filteredMembers.length === 0 && <div className="adm-empty">{(data?.members || []).length === 0 ? 'Belum ada member.' : 'Member tidak ditemukan.'}</div>}
            {filteredMembers.map((m) => {
              const key = m.uid || m.id;
              const ed = memberEdits[key] || { tier: m.tier || 'Classic', points: Number(m.points) || 0 };
              const isPreviewOpen = previewMemberUid === key;
              return (
                <React.Fragment key={key}>
                  <Row
                    icon={Award}
                    title={m.name || 'Member Basko'}
                    sub={m.code}
                    state={m.tier || 'Classic'}
                    amount={`${(Number(m.points) || 0).toLocaleString('id-ID')} poin`}
                    actions={(
                      <button type="button" className="btn btn-outline btn-sm" aria-expanded={isPreviewOpen} onClick={() => setPreviewMemberUid(isPreviewOpen ? '' : key)}>
                        <CreditCard size={15} /> {isPreviewOpen ? 'Tutup Kartu' : 'Kartu & QR'}
                      </button>
                    )}
                  >
                    <Fact label="Email">{m.email}</Fact>
                    <Fact label="WhatsApp">{m.whatsapp}</Fact>
                    <Fact label="Menginap">{m.totalNights || 0} malam · {m.rsvpResort ? 'RSVP Resort Mei 2027' : 'Reguler'}</Fact>
                    <div className="admin-member-edit-row">
                          <div className="admin-member-field">
                            <label>Level Kartu</label>
                            <select
                              value={ed.tier}
                              onChange={(e) =>
                                setMemberEdits((prev) => ({
                                  ...prev,
                                  [key]: { ...ed, tier: e.target.value }
                                }))
                              }
                            >
                              {MEMBER_TIERS.map((t) => (
                                <option key={t} value={t}>{t}</option>
                              ))}
                            </select>
                          </div>

                          <div className="admin-member-field">
                            <label>Saldo Poin</label>
                            <input
                              type="number"
                              min={0}
                              max={5000000}
                              step={50}
                              value={ed.points}
                              onChange={(e) =>
                                setMemberEdits((prev) => ({
                                  ...prev,
                                  [key]: { ...ed, points: e.target.value }
                                }))
                              }
                            />
                          </div>

                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            style={{ height: 36 }}
                            disabled={busyId === `member-${key}`}
                            onClick={() => handleSaveMember(key)}
                          >
                            {busyId === `member-${key}` ? 'Menyimpan...' : 'Simpan Level & Poin'}
                          </button>

                          <button
                            type="button"
                            className="btn btn-gold btn-sm"
                            style={{ height: 36 }}
                            disabled={busyId === `bonus-${key}`}
                            onClick={() => handleQuickBonusPoints(m, 250)}
                          >
                            +250 Poin
                          </button>
</div>
                  </Row>
                  {isPreviewOpen && (
                    <div className="admin-member-card-preview">
                            <div className="admin-member-card-visual">
                              <img src={MEDIA.privilegeCard.primary} alt={`Kartu Basko Privilege ${m.name}`} />
                              <div className="admin-member-card-overlay">
                                <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.14em', color: 'var(--gold-bright)', textTransform: 'uppercase' }}>
                                  {(m.tier || 'Classic')} MEMBER
                                </span>
                                <strong style={{ fontSize: 14, letterSpacing: '0.08em', color: '#fff', marginTop: 2 }}>
                                  {m.code}
                                </strong>
                                <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.86)' }}>
                                  {m.name || 'Member Basko'} · {(Number(m.points) || 0).toLocaleString('id-ID')} pts
                                </span>
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                              <QrBadge value={`BASKO-MEMBER|${m.code}|${m.tier || 'Classic'}|${m.name || ''}`} size={84} label={`QR Member ${m.code}`} />
                              <div style={{ fontSize: 12, lineHeight: 1.5, color: 'rgba(255,255,255,0.82)', maxWidth: 220 }}>
                                <strong style={{ color: 'var(--gold-bright)', display: 'block', marginBottom: 3 }}>
                                  QR Kasir Hotel, Mall &amp; Padel
                                </strong>
                                Dicocokkan petugas dengan data member.
</div></div></div>
                  )}
                </React.Fragment>
              );
            })}
          </section>
        )}

        {tab === 'receipts' && (
          <>
            <section className="adm-panel">
              <Head title="Struk belanja" count={receipts.length} info="Cocokkan struk dengan tenant, lalu setujui atau tolak. Poin baru masuk setelah disetujui.">{exportButton('receipts', 'struk')}</Head>
              {receipts.length === 0 && <div className="adm-empty">Belum ada struk.</div>}
              {receipts.map((r) => {
                const pending = r.status === 'pending_review';
                const rejected = r.status === 'rejected';
                const revoked = r.status === 'revoked';
                const review = (decision, message) => act(r.id, `/api/admin/receipts/${encodeURIComponent(r.id)}/review`, message, { decision });
                return (
                  <Row
                    key={r.id}
                    icon={pending ? Receipt : rejected || revoked ? Ban : CheckCircle2}
                    tone={pending ? 'gold' : rejected || revoked ? 'mute' : 'green'}
                    title={r.tenant}
                    sub={r.mallName || mallName(r.mallId)}
                    state={pending ? 'Perlu diperiksa' : rejected ? 'Ditolak' : revoked ? 'Poin ditarik' : `+${r.pointsEarned} poin`}
                    amount={formatIDR(r.amount)}
                    actions={pending && (
                      <>
                        {confirmButton(`approve:${r.id}`, 'Setujui', () => review('approve', 'Struk disetujui, poin masuk.'), mainBtn)}
                        {confirmButton(`reject:${r.id}`, 'Tolak', () => review('reject', 'Struk ditolak.'))}
                      </>
                    )}
                  >
                    <Fact label="Nomor struk">{r.receiptNumber}</Fact>
                    <Fact label="Tanggal belanja">{formatDate(r.purchaseDate)}</Fact>
                    <Fact label="Member">{r.ownerEmail || r.ownerId}</Fact>
                    {(rejected || revoked) && r.revokedBy && <Fact label="Dibatalkan oleh">{r.revokedBy} ({r.revokeReason || 'Audit staf'})</Fact>}
                    {r.status === 'credited' && <div className="adm-detail-actions">{confirmButton(`revoke:${r.id}`, 'Batalkan poin', () => handleRevokeReceipt(r), dangerBtn)}</div>}
                  </Row>
                );
              })}
            </section>

            <section className="adm-panel">
              <Head title="Voucher" count={vouchers.length} />
              <form
                className="adm-inline"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await act('redeem', '/api/admin/vouchers/redeem', `Voucher ${redeemCode} sudah dipakai.`, { code: redeemCode })) setRedeemCode('');
                }}
              >
                <div className="form-field" style={{ flex: '1 1 220px', maxWidth: 320 }}>
                  <label htmlFor="redeem-code">Kode voucher dari pelanggan</label>
                  <input id="redeem-code" type="text" required value={redeemCode} onChange={(e) => setRedeemCode(e.target.value.trim().toUpperCase())} />
                </div>
                <button type="submit" className="btn btn-gold" disabled={busyId === 'redeem'}>{busyId === 'redeem' ? 'Memeriksa…' : 'Pakai voucher'}</button>
              </form>
              {vouchers.length === 0 && <div className="adm-empty">Belum ada voucher diklaim.</div>}
              {vouchers.map((v) => (
                <Row
                  key={v.id}
                  icon={Ticket}
                  tone={v.status === 'active' ? 'gold' : 'mute'}
                  title={v.voucherCode}
                  sub={v.tenant}
                  state={v.status === 'redeemed' ? 'Sudah dipakai' : v.status === 'expired' ? 'Kedaluwarsa' : 'Aktif'}
                >
                  <Fact label={v.kind === 'reward' ? 'Hadiah' : 'Promo'}>{v.title}</Fact>
                  <Fact label="Tempat">{v.mallName}</Fact>
                  {v.kind === 'reward' && <Fact label="Poin dipakai">{Number(v.pointsSpent).toLocaleString('id-ID')}</Fact>}
                  <Fact label="Berlaku">{v.period}</Fact>
                  <Fact label="Member">{v.ownerEmail || v.ownerId}</Fact>
                </Row>
              ))}
            </section>

            <section className="adm-panel">
              <Head title="Shuttle gratis" count={shuttle.length} info="Rute Hotel / Basko Grand Mall ke Basko City Mall dan sebaliknya.">{exportButton('shuttle', 'shuttle')}</Head>
              {shuttle.length === 0 && <div className="adm-empty">Belum ada penumpang.</div>}
              {shuttle.map((s) => {
                const boarded = s.status === 'boarded';
                const cancelled = s.status === 'cancelled';
                return (
                  <Row
                    key={s.id}
                    icon={cancelled ? Ban : boarded ? CheckCircle2 : Bus}
                    tone={cancelled ? 'mute' : boarded ? 'green' : 'gold'}
                    title={s.passengerName}
                    sub={`${shortDay(s.date)} · ${s.departureTime}`}
                    state={cancelled ? 'Dibatalkan' : boarded ? 'Sudah naik' : 'Belum naik'}
                    actions={!cancelled && (
                      <button type="button" className={boarded ? 'btn btn-outline btn-sm' : mainBtn} disabled={busyId === s.id} onClick={() => handleToggleShuttleBoarded(s)}>
                        {boarded ? 'Batal Naik' : 'Tandai Naik'}
                      </button>
                    )}
                  >
                    <Fact label="Kode">{s.passCode}</Fact>
                    <Fact label="Kursi">{s.seats} kursi, gratis</Fact>
                    <Fact label="Rute">{s.routeLabel}</Fact>
                    <Fact label="Telepon">{s.passengerPhone}</Fact>
                  </Row>
                );
              })}
            </section>
          </>
        )}

        {tab === 'inquiries' && (
          <>
            <section className="adm-panel">
              <Head title="Inquiry" count={inquiries.length} info="Pengajuan ballroom, MICE, dan sewa tempat di mal.">{exportButton('inquiries', 'inquiry')}</Head>
              {inquiries.length === 0 && <div className="adm-empty">Belum ada pengajuan.</div>}
              {inquiries.map((inq) => (
                <Row
                  key={inq.id}
                  icon={Megaphone}
                  tone={(inq.status || 'received') === 'received' ? 'gold' : 'green'}
                  title={inq.contactName}
                  sub={inq.propertyName}
                  actions={<select
                          aria-label="Status inquiry"
                          value={inq.status || 'received'}
                          disabled={busyId === inq.id}
                          onChange={(e) => handleInquiryStatus(inq.id, e.target.value)}
                        >
                          <option value="received">Baru Masuk</option>
                          <option value="contacted">Sudah Dihubungi</option>
                          <option value="proposal_sent">Proposal Terkirim</option>
                          <option value="closed">Selesai / Deal</option>
                        </select>}
                >
                  <Fact label="Kontak">{inq.contactPhone}<br />{inq.contactEmail}</Fact>
                  {inq.eventDate && <Fact label="Rencana">{formatDate(inq.eventDate)}</Fact>}
                  <Fact label="Kebutuhan">{inq.notes}</Fact>
                </Row>
              ))}
            </section>
            <section className="adm-panel">
              <Head title="Pembayaran & sistem hotel" />
              {[
                ['Xendit', gw.xenditConfigured, 'Aktif', 'Belum dipasang', 'Webhook', '/api/webhooks/xendit'],
                ['Duitku', gw.duitkuConfigured, `Aktif (${gw.duitkuEnv})`, 'Belum dipasang', 'Callback', '/api/webhooks/duitku'],
                ['Sistem hotel (PMS)', gw.pmsWebhookConfigured, 'Tersambung', 'Belum tersambung', 'Unduh data', '/api/admin/bookings-export?format=csv']
              ].map(([name, on, yes, no, label, path]) => (
                <Row key={name} icon={on ? CheckCircle2 : CreditCard} tone={on ? 'green' : 'mute'} title={name} state={on ? yes : no}>
                  <Fact label={label}>{path}</Fact>
                </Row>
              ))}
            </section>
          </>
        )}

        {tab === 'promos' && (
          <section className="adm-panel">
            <Head title="Promo mal" count={data?.mallPromos?.length || 0} info="Pilih tenant, pasang logo, lalu publikasikan promo langsung ke website.">
              <button type="button" className={mainBtn} onClick={() => setFormOpen(formOpen === 'promo' ? '' : 'promo')}>
                <Plus size={15} /> {formOpen === 'promo' ? 'Tutup Form' : 'Promo baru'}
              </button>
            </Head>
            {formOpen === 'promo' && (
              <form className="admin-promo-form-card" onSubmit={handleSubmitMallPromo}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 14.5, color: 'var(--ink)' }}>
                  {editingPromoId ? 'Edit Promo & Logo Tenant' : 'Tambah Promo & Logo Tenant Baru'}
                </strong>
                {editingPromoId && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setEditingPromoId('');
                      setPromoForm(EMPTY_PROMO_FORM);
                      setFormOpen('');
                    }}
                  >
                    Batal Edit
                  </button>
                )}
              </div>

              <div className="admin-promo-form-grid">
                <div className="form-field">
                  <label>Pilih Mall</label>
                  <select
                    value={promoForm.mallId}
                    onChange={(e) => handlePromoMallChange(e.target.value)}
                  >
                    <option value="basko-city-mall">Basko City Mall (Jl. Bypass KM 9 · 83 Tenant)</option>
                    <option value="basko-grand-mall">Basko Grand Mall (Jl. Prof. Dr. Hamka · 39 Tenant)</option>
                  </select>
                </div>

                <div className="form-field">
                  <label>Tenant Resmi ({mallTenantsForForm.length} Gerai Terdaftar)</label>
                  <select
                    value={promoForm.tenantId}
                    onChange={(e) => handlePromoTenantSelect(e.target.value)}
                  >
                    <option value="">-- Pilih Tenant Resmi --</option>
                    {mallTenantsForForm.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.unit || t.floor})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label>Nama Tenant Ditampilkan</label>
                  <input
                    type="text"
                    required
                    value={promoForm.tenant}
                    onChange={(e) => setPromoForm((p) => ({ ...p, tenant: e.target.value }))}
                    placeholder="Contoh: Uniqlo"
                  />
                </div>

                <div className="form-field">
                  <label>Unit / Lantai</label>
                  <input
                    type="text"
                    value={promoForm.unit}
                    onChange={(e) => setPromoForm((p) => ({ ...p, unit: e.target.value }))}
                    placeholder="Contoh: GF 4 atau 2F 12"
                  />
                </div>

                <div className="form-field">
                  <label>Label Kategori Promo</label>
                  <input
                    type="text"
                    required
                    value={promoForm.tag}
                    onChange={(e) => setPromoForm((p) => ({ ...p, tag: e.target.value }))}
                    placeholder="SEASON SALE / CULINARY / ENTERTAINMENT"
                  />
                </div>

                <div className="form-field">
                  <label>Periode Berlaku</label>
                  <input
                    type="text"
                    required
                    value={promoForm.period}
                    onChange={(e) => setPromoForm((p) => ({ ...p, period: e.target.value }))}
                    placeholder="Contoh: Setiap Akhir Pekan · Unit GF 4"
                  />
                </div>
              </div>

              <div className="form-field">
                <label>Judul Promo</label>
                <input
                  type="text"
                  required
                  value={promoForm.title}
                  onChange={(e) => setPromoForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Contoh: Diskon LifeWear s.d. 40% Khusus Member Basko Privilege"
                />
              </div>

              <div className="form-field">
                <label>Deskripsi Singkat Promo</label>
                <textarea
                  rows={2}
                  required
                  value={promoForm.desc}
                  onChange={(e) => setPromoForm((p) => ({ ...p, desc: e.target.value }))}
                  placeholder="Jelaskan mekanisme promo, syarat singkat, atau bonus member..."
                />
              </div>

              <div className="form-field">
                <label>Link Website Resmi Tenant / Halaman Promo (Opsional)</label>
                <input
                  type="url"
                  value={promoForm.websiteUrl || ''}
                  onChange={(e) => setPromoForm((p) => ({ ...p, websiteUrl: e.target.value }))}
                  placeholder="https://www.uniqlo.com/id/id/"
                />
              </div>

              {/* LOGO MANAGER: PRESET + UPLOAD + URL */}
              <div className="form-field">
                <label>Logo Tenant (Pilih Preset, Unggah File PNG/JPG/SVG maks. 250KB, atau Tempel URL HTTPS)</label>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    type="text"
                    style={{ flex: 1, minWidth: 220 }}
                    value={promoForm.logoUrl.startsWith('data:') ? '[Logo File Terunggah]' : promoForm.logoUrl}
                    onChange={(e) => setPromoForm((p) => ({ ...p, logoUrl: e.target.value }))}
                    placeholder="/images/logos/uniqlo.svg atau https://..."
                  />
                  <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer', margin: 0 }}>
                    <Upload size={13} /> Unggah File Logo
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      style={{ display: 'none' }}
                      onChange={handleLogoFileUpload}
                    />
                  </label>
                </div>

                <div className="admin-logo-picker-strip">
                  {logoPresets
                    .filter((lp) => lp.mallIds.includes(promoForm.mallId))
                    .map((lp) => (
                      <button
                        key={lp.id}
                        type="button"
                        className={`admin-logo-chip ${promoForm.logoUrl === lp.logoUrl ? 'active' : ''}`}
                        onClick={() => setPromoForm((p) => ({ ...p, logoUrl: lp.logoUrl }))}
                      >
                        <img src={lp.logoUrl} alt={lp.label} />
                        <span>{lp.label}</span>
                      </button>
                    ))}
                </div>
              </div>

              {/* LIVE PREVIEW */}
              <div className="admin-promo-preview-bar">
                <div className="promo-tenant-logo-box">
                  {promoForm.logoUrl ? (
                    <img src={promoForm.logoUrl} alt={promoForm.tenant || 'Preview Logo'} />
                  ) : (
                    <span className="promo-tenant-fallback">{(promoForm.tenant || 'B').slice(0, 2).toUpperCase()}</span>
                  )}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 700 }}>
                    PRATINJAU KARTU PROMO · {promoForm.mallId === 'basko-city-mall' ? 'Basko City Mall' : 'Basko Grand Mall'}
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--ink)' }}>
                    {promoForm.tenant || 'Nama Tenant'} {promoForm.unit ? `· Unit ${promoForm.unit}` : ''} — <span style={{ color: 'var(--brand)' }}>{promoForm.tag || 'PROMO'}</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                    {promoForm.title || 'Judul promo akan tampil di sini...'}
                  </div>
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={promoForm.active}
                    onChange={(e) => setPromoForm((p) => ({ ...p, active: e.target.checked }))}
                  />
                  Tampil Publik
                </label>
              </div>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                <button
                  type="submit"
                  className="btn btn-gold"
                  disabled={busyId === 'promo-form'}
                >
                  <Plus size={15} />
                  {busyId === 'promo-form'
                    ? 'Menyimpan...'
                    : editingPromoId
                    ? 'Simpan Perubahan Promo'
                    : 'Publikasikan Promo Mall'}
                </button>
              </div>
            </form>
            )}
            <div className="adm-filter">
              {[['ALL', 'Semua'], ['basko-city-mall', 'Basko City Mall'], ['basko-grand-mall', 'Basko Grand Mall']].map(([id, label]) => (
                <button key={id} type="button" className={`pill ${promoMallFilter === id ? 'active' : ''}`} aria-pressed={promoMallFilter === id} onClick={() => setPromoMallFilter(id)}>{label}</button>
              ))}
            </div>
            {filteredMallPromos.length === 0 && <div className="adm-empty">Belum ada promo.</div>}
            {filteredMallPromos.map((pr) => (
              <Row
                key={pr.id}
                icon={ShoppingBag}
                media={pr.logoUrl ? <span className="adm-logo"><img src={pr.logoUrl} alt="" /></span> : null}
                tone={pr.active === false ? 'mute' : 'green'}
                title={pr.tenant}
                sub={mallName(pr.mallId)}
                state={pr.active === false ? 'Disembunyikan' : 'Aktif'}
                actions={(
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => handleEditMallPromo(pr)}><Pencil size={14} /> Edit</button>
                )}
              >
                <Fact label="Promo">[{pr.tag}] {pr.title}</Fact>
                <Fact label="Isi">{pr.desc}</Fact>
                <Fact label="Berlaku">{pr.period}{pr.unit ? ` · Unit ${pr.unit}` : ''}</Fact>
                <div className="adm-detail-actions">
                  <button type="button" className="btn btn-outline btn-sm" disabled={busyId === pr.id} onClick={() => handleToggleMallPromoActive(pr)}>{pr.active === false ? 'Aktifkan' : 'Sembunyikan'}</button>
                  <button type="button" className={dangerBtn} disabled={busyId === pr.id} onClick={() => handleDeleteMallPromo(pr)}><Trash2 size={14} /> Hapus</button>
                </div>
              </Row>
            ))}
          </section>
        )}

        {tab === 'events' && (
          <section className="adm-panel">
            <Head title="Event" count={data?.mallEvents?.length || 0} info="Event dengan tanggal mulai dan selesai masuk ke kalender pelanggan dan bisa didaftar. Tanpa tanggal, event tampil sebagai Tanggal menyusul.">
              <button type="button" className={mainBtn} onClick={() => setFormOpen(formOpen === 'event' ? '' : 'event')}>
                <Plus size={15} /> {formOpen === 'event' ? 'Tutup Form' : 'Event baru'}
              </button>
            </Head>
            {formOpen === 'event' && (
              <form className="admin-promo-form-card" onSubmit={handleSubmitMallEvent}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 14.5, color: 'var(--ink)' }}>
                  {editingEventId ? 'Edit event' : 'Tambah event baru'}
                </strong>
                {editingEventId && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setEditingEventId('');
                      setEventForm(EMPTY_EVENT_FORM);
                      setFormOpen('');
                    }}
                  >
                    Batal Edit
                  </button>
                )}
              </div>

              <div className="admin-promo-form-grid">
                <div className="form-field">
                  <label htmlFor="event-place">Tempat</label>
                  <select
                    id="event-place"
                    value={eventForm.mallId}
                    onChange={(e) => setEventForm((p) => ({ ...p, mallId: e.target.value, location: eventPlace(e.target.value).area }))}
                  >
                    {EVENT_PLACES.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}
                  </select>
                </div>

                <div className="form-field">
                  <label>Kategori Event</label>
                  <input
                    type="text"
                    required
                    value={eventForm.category}
                    onChange={(e) => setEventForm((p) => ({ ...p, category: e.target.value }))}
                    placeholder="ATRIUM EVENT / SPORTS × MALL / FAMILY"
                  />
                </div>

                <div className="form-field">
                  <label>Judul Event</label>
                  <input
                    type="text"
                    required
                    value={eventForm.title}
                    onChange={(e) => setEventForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Contoh: Minangkabau Coffee & Culinary Festival"
                  />
                </div>

                <div className="form-field">
                  <label htmlFor="event-start">Mulai (WIB)</label>
                  <input id="event-start" type="datetime-local" value={eventForm.startAt} onChange={(e) => setEventForm((p) => ({ ...p, startAt: e.target.value, endAt: p.endAt && p.endAt > e.target.value ? p.endAt : '' }))} />
                </div>

                <div className="form-field">
                  <label htmlFor="event-end">Selesai (WIB)</label>
                  <input id="event-end" type="datetime-local" min={eventForm.startAt} required={Boolean(eventForm.startAt)} value={eventForm.endAt} onChange={(e) => setEventForm((p) => ({ ...p, endAt: e.target.value }))} />
                </div>

                <div className="form-field">
                  <label htmlFor="event-quota">Kuota orang (kosong = bebas)</label>
                  <input id="event-quota" type="number" min="0" inputMode="numeric" value={eventForm.quota} onChange={(e) => setEventForm((p) => ({ ...p, quota: e.target.value }))} />
                </div>

                <div className="form-field">
                  <label>Tulisan jadwal</label>
                  <input
                    type="text"
                    required
                    value={eventForm.dateLabel}
                    onChange={(e) => setEventForm((p) => ({ ...p, dateLabel: e.target.value }))}
                    placeholder="Sabtu – Minggu · 11.00 – 21.00 WIB"
                  />
                </div>

                <div className="form-field">
                  <label>Area / Lantai Spesifik</label>
                  <input
                    type="text"
                    required
                    value={eventForm.location}
                    onChange={(e) => setEventForm((p) => ({ ...p, location: e.target.value }))}
                  />
                </div>

                <div className="form-field">
                  <label>Catatan / Benefit Member</label>
                  <input
                    type="text"
                    value={eventForm.ctaNote}
                    onChange={(e) => setEventForm((p) => ({ ...p, ctaNote: e.target.value }))}
                    placeholder="Gratis Masuk · Bonus 2× Poin Basko Privilege"
                  />
                </div>
              </div>

              <div className="form-field">
                <label>Deskripsi Event</label>
                <textarea
                  rows={2}
                  required
                  value={eventForm.desc}
                  onChange={(e) => setEventForm((p) => ({ ...p, desc: e.target.value }))}
                  placeholder="Jelaskan daya tarik utama acara..."
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-gold" disabled={busyId === 'event-form'}>
                  <Plus size={15} />
                  {busyId === 'event-form'
                    ? 'Menyimpan...'
                    : editingEventId
                    ? 'Simpan Perubahan Event'
                    : 'Tampilkan event'}
                </button>
              </div>
            </form>
            )}
            {(data?.mallEvents || []).length === 0 && <div className="adm-empty">Belum ada event.</div>}
            {(data?.mallEvents || []).map((ev) => (
              <Row
                key={ev.id}
                icon={Calendar}
                title={ev.title}
                sub={`${eventWhen(ev)} · ${eventPlace(ev.mallId).name}`}
                state={ev.sample ? 'Contoh' : isDated(ev) ? '' : 'Isi tanggal'}
                amount={isDated(ev) ? `${Number(ev.registeredSeats) || 0}${ev.quota ? `/${ev.quota}` : ''} orang` : ''}
                actions={<button type="button" className="btn btn-outline btn-sm" onClick={() => handleEditMallEvent(ev)}><Pencil size={14} /> Edit</button>}
              >
                <Fact label="Jadwal">{ev.dateLabel}</Fact>
                <Fact label="Lokasi">{ev.location}</Fact>
                <Fact label="Pendaftar">
                  {(data?.eventRegistrations || []).filter((g) => g.eventId === ev.id && g.status === 'registered').map((g) => `${g.name} (${g.seats}) ${g.code}${g.phone ? ` ${g.phone}` : ''}`).join(' · ') || 'Belum ada'}
                </Fact>
                <Fact label="Kategori">{ev.category}</Fact>
                <Fact label="Isi">{ev.desc}</Fact>
                <div className="adm-detail-actions">
                  <button type="button" className={dangerBtn} disabled={busyId === ev.id} onClick={() => handleDeleteMallEvent(ev)}><Trash2 size={14} /> Hapus</button>
                </div>
              </Row>
            ))}
          </section>
        )}
        </>}
      </div>
    </main>
  );
}
