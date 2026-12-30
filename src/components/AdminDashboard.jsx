import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ShieldCheck,
  RefreshCw,
  Download,
  Building2,
  CreditCard,
  Trophy,
  Award,
  Megaphone,
  CheckCircle2,
  Ban,
  Search,
  ExternalLink,
  Sliders,
  ArrowLeft,
  ShoppingBag,
  Plus,
  Pencil,
  Trash2,
  Upload,
  Calendar,
  Receipt,
  Eye,
  ArrowRight,
  Sparkles,
  TrendingUp,
  Printer,
  MessageCircle
} from 'lucide-react';
import {
  auth,
  signInWithGoogle,
  getStandaloneUrl,
  isEmbeddedPreview
} from '../firebase.js';
import { SEED_TENANTS, TENANT_LOGO_PRESETS, MEDIA } from '../data/seedData.js';
import { ADMIN_OPERATIONAL_FLOW, buildAdminPreviewOverview } from '../data/adminPreviewData.js';
import { getTenantBrandInfo } from '../data/tenantBrands.js';
import { apiFetch } from '../lib/api.js';
import { formatPaymentBadge } from '../lib/voucherUtils.js';
import QrBadge from './QrBadge.jsx';

const MEMBER_TIERS = ['Classic', 'Silver', 'Gold', 'Platinum'];

const EMPTY_MEMBER_FORM = {
  name: '',
  email: '',
  whatsapp: '',
  tier: 'Gold',
  points: 500,
  rsvpResort: false
};

const BACKEND_MODULES_PREVIEW = [
  'Reservasi Hotel & Xendit/Duitku',
  'Kuota & Tarif Kamar Real-Time',
  'Slot BPC Padel & Waitlist',
  'Terbit & Edit Kartu Member VIP',
  'Audit Struk Mall & Voucher O2O',
  'Manifest Basko Free Shuttle',
  'CMS Promo & Logo Tenant Mall',
  'Event Atrium, Inquiry & PMS Sync'
];

function formatIDR(num) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(num || 0);
}

const EMPTY_PROMO_FORM = {
  mallId: 'basko-city-mall',
  tenantId: 'bcm-uniqlo',
  tenant: 'Uniqlo',
  floor: 'GF',
  unit: 'GF 4',
  logoUrl: '/images/logos/uniqlo.svg',
  websiteUrl: 'https://www.uniqlo.com/id/id/',
  tag: 'SEASON SALE',
  title: '',
  desc: '',
  period: 'Berlaku Bulan Ini',
  active: true
};

const EMPTY_EVENT_FORM = {
  mallId: 'basko-city-mall',
  title: '',
  category: 'ATRIUM EVENT',
  location: 'Main Atrium Maroko · GF Basko City Mall',
  dateLabel: 'Sabtu – Minggu · 11.00 – 21.00 WIB',
  desc: '',
  ctaNote: 'Gratis Masuk · Bonus Poin Basko Privilege',
  externalUrl: '',
  active: true
};

export default function AdminDashboard({
  user,
  onBackHome,
  onCatalogUpdated,
  onMallPromosUpdated,
  onMallEventsUpdated
}) {
  const [tab, setTab] = useState('bookings');
  const [data, setData] = useState(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [bookingStatusFilter, setBookingStatusFilter] = useState('ALL');
  const [memberSearch, setMemberSearch] = useState('');
  const [memberTierFilter, setMemberTierFilter] = useState('ALL');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [forbidden, setForbidden] = useState(false);
  const [popupFallback, setPopupFallback] = useState(false);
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

  const isPreview = Boolean(previewMode && (!user || forbidden));

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3800);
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

  const enterPreviewMode = useCallback(() => {
    const demo = buildAdminPreviewOverview();
    setPreviewMode(true);
    setErrorMsg('');
    setData(demo);
    hydrateEditsFromOverview(demo);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [hydrateEditsFromOverview]);

  const guardPreviewWrite = () => {
    if (!isPreview) return false;
    showToast('Mode Preview Visual (Simulasi) — Klik "Masuk Google Admin" untuk menyimpan perubahan ke Firestore.');
    return true;
  };

  const loadOverview = useCallback(async () => {
    if (!auth.currentUser) return;
    setLoading(true);
    setErrorMsg('');
    setForbidden(false);
    try {
      const res = await apiFetch('/api/admin/overview', { requireAuth: true });
      setPreviewMode(false);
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
    } else if (!previewMode) {
      setData(null);
      setForbidden(false);
    }
  }, [user, previewMode, loadOverview]);

  async function handleAdminSignIn() {
    setErrorMsg('');
    setPopupFallback(false);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code = err?.code || '';
      if (
        isEmbeddedPreview() ||
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/unauthorized-domain'
      ) {
        setPopupFallback(true);
        setErrorMsg('Pop-up login diblokir. Buka halaman ini di tab browser baru untuk masuk.');
      } else {
        setErrorMsg('Gagal masuk dengan akun Google.');
      }
    }
  }

  async function handleExportCsv(dataset = 'bookings') {
    if (guardPreviewWrite()) return;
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
      a.download = `basko-padang-${key}-${new Date().toISOString().slice(0, 10)}.csv`;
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
    if (guardPreviewWrite()) return;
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
    if (guardPreviewWrite()) return;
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
    if (guardPreviewWrite()) return;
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
    if (guardPreviewWrite()) return;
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
    if (guardPreviewWrite()) return;
    setBusyId(bookingId);
    try {
      await apiFetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}/mark-paid`, {
        method: 'POST',
        requireAuth: true
      });
      showToast('Pembayaran ditandai LUNAS & tersinkronisasi ke PMS Outbox.');
      await loadOverview();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menandai lunas.');
    } finally {
      setBusyId('');
    }
  }

  async function handleAdminCancel(bookingId) {
    if (guardPreviewWrite()) return;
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
    if (guardPreviewWrite()) return;
    const ed = roomEdits[roomId];
    if (!ed) return;
    setBusyId(roomId);
    try {
      await apiFetch(`/api/admin/rooms/${encodeURIComponent(roomId)}`, {
        method: 'PATCH',
        requireAuth: true,
        body: {
          availableUnits: Number(ed.availableUnits),
          basePrice: Number(ed.basePrice)
        }
      });
      showToast('Kuota & tarif kamar diperbarui real-time di Firestore.');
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
    if (guardPreviewWrite()) return;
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
      showToast(`Kartu VIP ${res?.member?.code || ''} (${res?.member?.tier || newMemberForm.tier}) berhasil diterbitkan.`);
      setNewMemberForm(EMPTY_MEMBER_FORM);
      setShowNewMemberForm(false);
      await loadOverview();
      if (res?.member?.uid || res?.member?.id) {
        setPreviewMemberUid(res.member.uid || res.member.id);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menerbitkan kartu member VIP.');
    } finally {
      setBusyId('');
    }
  }

  async function handleSaveMember(uid) {
    if (guardPreviewWrite()) return;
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
          points: Number(ed.points) || 0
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
    if (guardPreviewWrite()) return;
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
    if (guardPreviewWrite()) return;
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
    if (guardPreviewWrite()) return;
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
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleToggleMallPromoActive(pr) {
    if (guardPreviewWrite()) return;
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
    if (guardPreviewWrite()) return;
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
    if (guardPreviewWrite()) return;
    setBusyId('event-form');
    setErrorMsg('');
    try {
      const endpoint = editingEventId
        ? `/api/admin/mall-events/${encodeURIComponent(editingEventId)}`
        : '/api/admin/mall-events';
      const method = editingEventId ? 'PATCH' : 'POST';
      await apiFetch(endpoint, { method, requireAuth: true, body: eventForm });
      showToast(editingEventId ? 'Event atrium berhasil diperbarui.' : 'Event atrium baru dipublikasikan ke halaman mall.');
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
      active: ev.active !== false
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleDeleteMallEvent(ev) {
    if (guardPreviewWrite()) return;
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
        if (b.status === 'cancelled' || b.payment?.status !== 'paid') return false;
      } else if (bookingStatusFilter === 'PENDING') {
        if (b.status === 'cancelled' || b.payment?.status === 'paid') return false;
      } else if (bookingStatusFilter === 'PRECHECKIN') {
        if (!b.preCheckIn) return false;
      } else if (bookingStatusFilter === 'CANCELLED') {
        if (b.status !== 'cancelled') return false;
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

  // Unauthenticated or Non-Admin Executive Split Gate (with 1-Click Read-Only Visual Preview Tour)
  if ((!user || forbidden) && !previewMode) {
    return (
      <main className="admin-gate-section">
        <div className="container" style={{ maxWidth: 1120 }}>
          <div className="admin-gate-split">
            {/* LEFT: DARK OBSIDIAN-NAVY OPERATIONAL FLOW SHOWCASE */}
            <div className="admin-gate-showcase">
              <img
                src={MEDIA.grandBaskoHero.primary}
                alt=""
                aria-hidden="true"
                className="admin-gate-showcase-bg"
              />
              <div>
                <span className="admin-cmd-pill gold" style={{ marginBottom: 12 }}>
                  <Sparkles size={12} /> BASKO PADANG · COMMAND CENTER
                </span>
                <h1 style={{ margin: '0 0 8px', fontSize: 'clamp(24px, 2.8vw, 32px)', fontWeight: 800, lineHeight: 1.18, letterSpacing: '-0.02em', color: '#fff' }}>
                  Alur Operasional Terpadu <span className="serif" style={{ color: 'var(--gold-bright)' }}>Hotel, Mall, Padel &amp; Member.</span>
                </h1>
                <p style={{ margin: 0, fontSize: 13.5, color: 'rgba(255,255,255,0.75)', lineHeight: 1.6 }}>
                  Satu konsol real-time di Cloud Firestore Enterprise untuk mengontrol reservasi, pelunasan Xendit/Duitku, kartu member metal VIP, dan konten promo mall.
                </p>
              </div>

              <div className="admin-gate-flow-list">
                {ADMIN_OPERATIONAL_FLOW.map((item) => (
                  <div key={item.step} className="admin-gate-flow-item">
                    <span className="admin-gate-flow-num">{item.step}</span>
                    <div>
                      <strong>{item.title}</strong>
                      <span>{item.desc}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="admin-gate-vip-strip">
                <img
                  src={MEDIA.privilegeCard.primary}
                  alt="Kartu Metal Basko Privilege"
                  className="admin-gate-vip-thumb"
                />
                <div style={{ fontSize: 12.5, lineHeight: 1.45 }}>
                  <strong style={{ color: 'var(--gold-bright)', display: 'block' }}>
                    Penerbitan Kartu VIP &amp; QR Kasir Aktif
                  </strong>
                  <span style={{ color: 'rgba(255,255,255,0.78)' }}>
                    Kelola level Classic → Platinum, saldo poin &amp; export laporan CSV PMS 1-klik.
                  </span>
                </div>
              </div>
            </div>

            {/* RIGHT: CRISP EXECUTIVE LOGIN & 8-MODULE READINESS CONSOLE */}
            <div className="admin-gate-auth">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                <div className="admin-gate-icon" style={{ marginBottom: 0 }}>
                  <ShieldCheck size={26} />
                </div>
                <div>
                  <span className="section-kicker" style={{ display: 'block', marginBottom: 2 }}>
                    Operations Console · 8 Modul Aktif
                  </span>
                  <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: 'var(--ink)' }}>
                    Masuk Dashboard Staf &amp; Admin
                  </h2>
                </div>
              </div>

              <p style={{ margin: '0 0 16px', fontSize: 13.5, color: 'var(--muted)', lineHeight: 1.6 }}>
                {forbidden
                  ? `Akun ${user?.email} belum terdaftar di ADMIN_EMAILS Basko Padang. Anda tetap dapat melihat simulasi alur dashboard di bawah, atau hubungi admin untuk aktivasi akses staf.`
                  : 'Masuk dengan akun Google manajemen/staf Basko Padang untuk mengelola data transaksi real-time, atau lihat preview visual 8 tab dashboard sekarang:'}
              </p>

              <div className="admin-modules-preview-grid">
                {BACKEND_MODULES_PREVIEW.map((mod) => (
                  <div key={mod} className="admin-module-chip">
                    <CheckCircle2 size={14} color="#059669" style={{ flexShrink: 0 }} />
                    <span>{mod}</span>
                  </div>
                ))}
              </div>

              {errorMsg && (
                <div className="alert-box alert-error" role="alert" style={{ textAlign: 'left', marginBottom: 16 }}>
                  <div>{errorMsg}</div>
                  {popupFallback && (
                    <a href={getStandaloneUrl()} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm" style={{ marginTop: 10 }}>
                      <ExternalLink size={14} /> Buka di Tab Baru
                    </a>
                  )}
                </div>
              )}

              <div style={{ display: 'grid', gap: 10 }}>
                {!user && (
                  <button type="button" className="btn btn-primary btn-lg" style={{ justifyContent: 'center' }} onClick={handleAdminSignIn}>
                    <ShieldCheck size={16} /> Masuk Google (Admin / Staf)
                  </button>
                )}
                <button
                  id="admin-preview-tour-btn"
                  type="button"
                  className="btn btn-gold"
                  style={{ justifyContent: 'center' }}
                  onClick={enterPreviewMode}
                >
                  <Eye size={15} /> Lihat Preview Visual Dashboard (8 Tab)
                </button>
                <button type="button" className="btn btn-outline" style={{ justifyContent: 'center' }} onClick={onBackHome}>
                  <ArrowLeft size={14} /> Kembali ke Beranda Basko Padang
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const stats = data?.stats || {};
  const gw = data?.gateway || {};
  const collectionPct =
    Number(stats.grossHotelVolume) > 0
      ? Math.min(100, Math.round((Number(stats.paidRevenue || 0) / Number(stats.grossHotelVolume)) * 100))
      : 0;
  const totalIncomingFlow =
    (stats.confirmedBookings || 0) +
    (data?.padelBookings?.length || 0) +
    (data?.shuttleReservations?.length || 0);

  return (
    <main className="section-tight" style={{ background: '#f8fafc', minHeight: 'calc(100vh - 76px)' }}>
      <div className="container">
        {isPreview && (
          <div className="admin-preview-banner" role="status">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Eye size={16} />
              <span>
                <strong>Mode Preview Visual (Simulasi UI):</strong> Jelajahi seluruh alur 8 tab Admin. Masuk Google Admin untuk mengelola data real Firestore.
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {!user && (
                <button type="button" className="btn btn-primary btn-sm" onClick={handleAdminSignIn}>
                  Masuk Google Admin
                </button>
              )}
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setPreviewMode(false)}>
                Kembali ke Login
              </button>
            </div>
          </div>
        )}

        {/* DARK OBSIDIAN-NAVY EXECUTIVE COMMAND BANNER */}
        <div className="admin-cmd-banner">
          <div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              <span className="admin-cmd-pill gold">
                <ShieldCheck size={12} /> BASKO PADANG · COMMAND CENTER
              </span>
              <span className="admin-cmd-pill">
                Gateway: {gw.activeProvider === 'xendit' ? 'Xendit Live' : gw.activeProvider === 'duitku' ? 'Duitku Live' : 'Xendit / Duitku Ready'}
              </span>
              <span className="admin-cmd-pill">
                PMS: {gw.pmsWebhookConfigured ? 'Webhook Aktif' : 'Firestore Outbox'}
              </span>
            </div>
            <h1 style={{ margin: '0 0 4px', fontSize: 'clamp(22px, 2.8vw, 31px)', fontWeight: 800, letterSpacing: '-0.02em', color: '#fff' }}>
              Dashboard Operasional &amp; Backend
            </h1>
            <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.72)' }}>
              Akses aktif: <strong style={{ color: '#fff' }}>{data?.adminEmail || user?.email}</strong>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-gold btn-sm"
              onClick={() => {
                setTab('members');
                setShowNewMemberForm(true);
              }}
            >
              <Plus size={14} /> Kartu Member VIP
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', border: '1px solid rgba(255,255,255,0.2)' }}
              onClick={() => (isPreview ? enterPreviewMode() : loadOverview())}
              disabled={loading}
            >
              <RefreshCw size={14} /> {loading ? 'Memuat...' : 'Segarkan'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', border: '1px solid rgba(255,255,255,0.2)' }}
              onClick={() => (guardPreviewWrite() ? null : handleExportCsv('bookings'))}
            >
              <Download size={14} /> Export CSV
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', border: '1px solid rgba(255,255,255,0.2)' }}
              onClick={() => window.print()}
            >
              <Printer size={14} /> Cetak Shift
            </button>
          </div>
        </div>

        {toast && (
          <div className="alert-box" style={{ background: '#ecfdf5', borderColor: '#a7f3d0', color: '#065f46', marginBottom: 16 }}>
            <CheckCircle2 size={15} style={{ display: 'inline', marginRight: 6, verticalAlign: 'text-bottom' }} />
            {toast}
          </div>
        )}

        {errorMsg && (
          <div className="alert-box alert-error" role="alert" style={{ marginBottom: 16 }}>
            {errorMsg}
          </div>
        )}

        {/* INTERACTIVE 4-STAGE VISUAL OPERATIONAL FLOW PIPELINE */}
        <div className="admin-flow-pipeline" aria-label="Alur Kerja Operasional Admin">
          <button
            type="button"
            className={`admin-flow-step-card ${tab === 'bookings' || tab === 'padel' ? 'active' : ''}`}
            onClick={() => setTab('bookings')}
          >
            <div className="admin-flow-step-head">
              <span className="admin-flow-step-badge">01 · MASUK</span>
              <ArrowRight size={14} color="var(--gold)" />
            </div>
            <div className="admin-flow-step-title">Reservasi &amp; Slot Aktif</div>
            <div className="admin-flow-step-metric tabular">
              {totalIncomingFlow} transaksi (Hotel · Padel · Shuttle)
            </div>
          </button>

          <button
            type="button"
            className={`admin-flow-step-card ${tab === 'receipts' ? 'active' : ''}`}
            onClick={() => setTab('receipts')}
          >
            <div className="admin-flow-step-head">
              <span className="admin-flow-step-badge">02 · VERIFIKASI</span>
              <ArrowRight size={14} color="var(--gold)" />
            </div>
            <div className="admin-flow-step-title">Bayar, Struk &amp; Boarding</div>
            <div className="admin-flow-step-metric tabular">
              {stats.mallReceiptsCount ?? 0} struk · {data?.shuttleReservations?.length || 0} shuttle
            </div>
          </button>

          <button
            type="button"
            className={`admin-flow-step-card ${tab === 'members' ? 'active' : ''}`}
            onClick={() => setTab('members')}
          >
            <div className="admin-flow-step-head">
              <span className="admin-flow-step-badge">03 · LOYALITAS</span>
              <ArrowRight size={14} color="var(--gold)" />
            </div>
            <div className="admin-flow-step-title">Kartu Member VIP</div>
            <div className="admin-flow-step-metric tabular">
              {stats.membersCount ?? 0} member · {(stats.totalPointsIssued ?? 0).toLocaleString('id-ID')} poin
            </div>
          </button>

          <button
            type="button"
            className={`admin-flow-step-card ${tab === 'promos' || tab === 'events' || tab === 'inquiries' ? 'active' : ''}`}
            onClick={() => setTab('promos')}
          >
            <div className="admin-flow-step-head">
              <span className="admin-flow-step-badge">04 · KONTEN &amp; PMS</span>
              <CheckCircle2 size={14} color="#059669" />
            </div>
            <div className="admin-flow-step-title">Promo Mall &amp; Inquiry</div>
            <div className="admin-flow-step-metric tabular">
              {data?.mallPromos?.length || 0} promo · {data?.inquiries?.length || 0} inquiry CRM
            </div>
          </button>
        </div>

        {/* EXECUTIVE KPI CARDS WITH ICON BADGES & COLLECTION METER */}
        <div className="admin-kpi-grid tabular">
          <div className="admin-kpi-card">
            <div className="admin-kpi-head">
              <span className="admin-kpi-label">Omzet Hotel Terkonfirmasi</span>
              <span className="admin-kpi-icon gold"><TrendingUp size={16} /></span>
            </div>
            <strong className="admin-kpi-val">{formatIDR(stats.grossHotelVolume)}</strong>
            <span className="admin-kpi-sub">
              Lunas {collectionPct}% ({formatIDR(stats.paidRevenue)}) · Menunggu {formatIDR(stats.pendingRevenue)}
            </span>
            <div className="admin-meter-track" title={`Pelunasan ${collectionPct}%`}>
              <div className="admin-meter-fill" style={{ width: `${collectionPct}%` }} />
            </div>
          </div>

          <div className="admin-kpi-card">
            <div className="admin-kpi-head">
              <span className="admin-kpi-label">Reservasi Kamar</span>
              <span className="admin-kpi-icon navy"><Building2 size={16} /></span>
            </div>
            <strong className="admin-kpi-val">{stats.confirmedBookings ?? 0} Aktif</strong>
            <span className="admin-kpi-sub">
              Total {stats.totalBookings ?? 0} · {stats.preCheckInsCount ?? 0} Express Pre-Check-In
            </span>
          </div>

          <div className="admin-kpi-card">
            <div className="admin-kpi-head">
              <span className="admin-kpi-label">BPC Padel Indoor Lt. 4</span>
              <span className="admin-kpi-icon emerald"><Trophy size={16} /></span>
            </div>
            <strong className="admin-kpi-val">{stats.padelBookingsCount ?? 0} Sesi</strong>
            <span className="admin-kpi-sub">
              Omzet {formatIDR(stats.padelRevenue)} · {data?.padelWaitlist?.length || 0} waitlist
            </span>
          </div>

          <div className="admin-kpi-card">
            <div className="admin-kpi-head">
              <span className="admin-kpi-label">Basko Privilege &amp; Mall</span>
              <span className="admin-kpi-icon amber"><Award size={16} /></span>
            </div>
            <strong className="admin-kpi-val">{stats.membersCount ?? 0} Member</strong>
            <span className="admin-kpi-sub">
              {(stats.totalPointsIssued ?? 0).toLocaleString('id-ID')} poin · {stats.mallReceiptsCount ?? 0} struk ({formatIDR(stats.mallReceiptsVolume)})
            </span>
          </div>
        </div>

        {/* 2-COLUMN COMMAND WORKSPACE: GROUPED SIDEBAR + MAIN PANE */}
        <div className="admin-workspace-shell">
          <aside className="admin-sidebar" aria-label="Navigasi Modul Admin">
            <div>
              <div className="admin-nav-group-title">Operasional Harian</div>
              <div className="admin-nav-group-list">
                <button type="button" className={`admin-nav-item ${tab === 'bookings' ? 'active' : ''}`} onClick={() => setTab('bookings')}>
                  <span className="admin-nav-item-left"><Building2 size={14} /> Reservasi Hotel</span>
                  <span className="admin-nav-count">{data?.bookings?.length || 0}</span>
                </button>
                <button type="button" className={`admin-nav-item ${tab === 'rooms' ? 'active' : ''}`} onClick={() => setTab('rooms')}>
                  <span className="admin-nav-item-left"><Sliders size={14} /> Kuota &amp; Tarif</span>
                  <span className="admin-nav-count">{data?.rooms?.length || 0}</span>
                </button>
                <button type="button" className={`admin-nav-item ${tab === 'padel' ? 'active' : ''}`} onClick={() => setTab('padel')}>
                  <span className="admin-nav-item-left"><Trophy size={14} /> BPC Padel</span>
                  <span className="admin-nav-count">{data?.padelBookings?.length || 0}</span>
                </button>
              </div>
            </div>

            <div>
              <div className="admin-nav-group-title">Loyalitas &amp; Shuttle</div>
              <div className="admin-nav-group-list">
                <button type="button" className={`admin-nav-item ${tab === 'members' ? 'active' : ''}`} onClick={() => setTab('members')}>
                  <span className="admin-nav-item-left"><Award size={14} /> Kartu Member VIP</span>
                  <span className="admin-nav-count">{data?.members?.length || 0}</span>
                </button>
                <button type="button" className={`admin-nav-item ${tab === 'receipts' ? 'active' : ''}`} onClick={() => setTab('receipts')}>
                  <span className="admin-nav-item-left"><Receipt size={14} /> Struk &amp; Shuttle</span>
                  <span className="admin-nav-count">{(data?.mallReceipts?.length || 0) + (data?.shuttleReservations?.length || 0)}</span>
                </button>
              </div>
            </div>

            <div>
              <div className="admin-nav-group-title">Konten &amp; Integrasi</div>
              <div className="admin-nav-group-list">
                <button type="button" className={`admin-nav-item ${tab === 'promos' ? 'active' : ''}`} onClick={() => setTab('promos')}>
                  <span className="admin-nav-item-left"><ShoppingBag size={14} /> Promo &amp; Logo Mall</span>
                  <span className="admin-nav-count">{data?.mallPromos?.length || 0}</span>
                </button>
                <button type="button" className={`admin-nav-item ${tab === 'events' ? 'active' : ''}`} onClick={() => setTab('events')}>
                  <span className="admin-nav-item-left"><Calendar size={14} /> Event Atrium</span>
                  <span className="admin-nav-count">{data?.mallEvents?.length || 0}</span>
                </button>
                <button type="button" className={`admin-nav-item ${tab === 'inquiries' ? 'active' : ''}`} onClick={() => setTab('inquiries')}>
                  <span className="admin-nav-item-left"><Megaphone size={14} /> Inquiry &amp; PMS</span>
                  <span className="admin-nav-count">{data?.inquiries?.length || 0}</span>
                </button>
              </div>
            </div>
          </aside>

          <div className="admin-workspace-main">
        {/* TAB 1: HOTEL RESERVATIONS & PAYMENTS */}
        {tab === 'bookings' && (
          <div className="admin-panel">
            <div className="admin-panel-toolbar">
              <div className="search-box" style={{ maxWidth: 340 }}>
                <Search size={15} color="var(--muted)" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari kode BSK, nama tamu, email, kamar..."
                />
              </div>
              <div className="admin-status-filter-row">
                {[
                  { id: 'ALL', label: 'Semua' },
                  { id: 'PENDING', label: 'Menunggu Bayar' },
                  { id: 'PAID', label: 'Lunas' },
                  { id: 'PRECHECKIN', label: 'Pre-Check-In' },
                  { id: 'CANCELLED', label: 'Dibatalkan' }
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`pill ${bookingStatusFilter === f.id ? 'active' : ''}`}
                    style={{ padding: '6px 12px', fontSize: 12 }}
                    onClick={() => setBookingStatusFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredBookings.length === 0 ? (
              <div className="admin-empty">Tidak ada reservasi kamar yang sesuai filter saat ini.</div>
            ) : (
              <div className="admin-list">
                {filteredBookings.map((b) => {
                  const payBadge = formatPaymentBadge(b.payment, b.paymentMethod);
                  const accentClass =
                    b.status === 'cancelled'
                      ? 'accent-cancelled'
                      : payBadge.status === 'paid'
                      ? 'accent-paid'
                      : 'accent-pending';
                  return (
                    <div key={b.id} className={`admin-row-card ${accentClass}`}>
                      <div className="admin-row-top">
                        <div>
                          <strong style={{ fontSize: 15.5, color: 'var(--brand)', letterSpacing: '0.03em' }}>
                            {b.bookingCode}
                          </strong>
                          <span style={{ marginLeft: 8, fontSize: 13.5, fontWeight: 800, color: 'var(--ink)' }}>
                            {b.guestName}
                          </span>
                          <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 2 }}>
                            {b.propertyName} · {b.roomName} ({b.ratePlanLabel}) · {b.checkIn} → {b.checkOut} ({b.nights} mlm, {b.roomsCount} kmr)
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                            {b.guestEmail} · {b.guestPhone}
                            {b.pmsSync && ` · PMS: ${b.pmsSync.status}`}
                          </div>
                          {b.preCheckIn && (
                            <div style={{ fontSize: 12, color: '#065f46', fontWeight: 700, marginTop: 4 }}>
                              Express Check-In: Tiba {b.preCheckIn.etaTime} · {b.preCheckIn.bedPreference} · {b.preCheckIn.floorPreference}
                              {b.preCheckIn.airportTransfer ? ' · Jemput BIM' : ''}
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5 }}>
                          <strong className="tabular" style={{ fontSize: 16 }}>{formatIDR(b.totalPrice)}</strong>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                            <span className={`status-pill ${b.status === 'cancelled' ? 'status-cancelled' : 'status-confirmed'}`}>
                              {b.status === 'cancelled' ? <Ban size={11} /> : <CheckCircle2 size={11} />}
                              {b.status === 'cancelled' ? 'Dibatalkan' : 'Aktif'}
                            </span>
                            {b.status !== 'cancelled' && (
                              <span
                                className={`pay-status-chip tone-${payBadge.tone}`}
                                style={payBadge.tone === 'hotel' ? { background: '#eef2ff', color: '#1e3a8a' } : undefined}
                              >
                                <CreditCard size={11} /> {payBadge.label}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {b.status === 'confirmed' && (
                        <div className="admin-row-actions">
                          {payBadge.status !== 'paid' && (
                            <button
                              type="button"
                              className="btn btn-gold btn-sm"
                              disabled={busyId === b.id}
                              onClick={() => (guardPreviewWrite() ? null : handleMarkPaid(b.id))}
                            >
                              <CheckCircle2 size={13} /> {busyId === b.id ? 'Menyimpan...' : 'Tandai Lunas'}
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            disabled={busyId === b.id}
                            onClick={() => (guardPreviewWrite() ? null : handleAdminCancel(b.id))}
                          >
                            Batalkan Reservasi
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: ROOM QUOTA & RATE MANAGER (WITH ROOM PHOTO THUMBNAILS) */}
        {tab === 'rooms' && (
          <div className="admin-panel">
            <div className="admin-panel-toolbar" style={{ marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Kuota Kamar &amp; Tarif Harian</h3>
                <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--muted)' }}>
                  Ubah kuota kamar dan tarif dasar — langsung tersinkron ke halaman booking publik &amp; Firestore.
                </p>
              </div>
            </div>
            <div className="admin-list">
              {(data?.rooms || []).map((room) => {
                const ed = roomEdits[room.id] || { availableUnits: room.availableUnits, basePrice: room.basePrice };
                const quotaPct = Math.min(100, Math.round((Number(ed.availableUnits || 0) / 30) * 100));
                return (
                  <div key={room.id} className="admin-row-card">
                    <div className="admin-room-edit-grid">
                      <div className="admin-room-thumb-cell">
                        {room.image && (
                          <img src={room.image} alt={room.name} className="admin-room-thumb" />
                        )}
                        <div style={{ minWidth: 0 }}>
                          <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--brand)', textTransform: 'uppercase' }}>
                            {room.propertyName}
                          </span>
                          <h4 style={{ margin: '2px 0', fontSize: 15.5, fontWeight: 800 }}>{room.name}</h4>
                          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                            Member -12%: {formatIDR(Math.round(Number(ed.basePrice || 0) * 0.88))}
                          </span>
                          <div className="admin-meter-track" style={{ maxWidth: 180 }}>
                            <div className="admin-meter-fill" style={{ width: `${quotaPct}%` }} />
                          </div>
                        </div>
                      </div>

                      <div className="form-field">
                        <label>Kuota Kamar</label>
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
                        <label>Tarif Dasar (Rp / Malam)</label>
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
                        style={{ alignSelf: 'end', height: 42 }}
                        disabled={busyId === room.id}
                        onClick={() => (guardPreviewWrite() ? null : handleSaveRoom(room.id))}
                      >
                        {busyId === room.id ? 'Menyimpan...' : 'Simpan'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: BPC PADEL SLOT BOOKINGS & WAITLIST */}
        {tab === 'padel' && (
          <div style={{ display: 'grid', gap: 18 }}>
            <div className="admin-panel">
              <div className="admin-panel-toolbar">
                <div>
                  <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                    Jadwal &amp; Booking Court BPC Padel ({(data?.padelBookings || []).length})
                  </h3>
                  <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--muted)' }}>
                    Kelola sesi lapangan Lt. 4 Full AC — pembatalan otomatis melepas slot agar bisa dipesan pemain lain.
                  </p>
                </div>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => handleExportCsv('padel')}>
                  <Download size={13} /> Export CSV Padel
                </button>
              </div>
              {(data?.padelBookings || []).length === 0 ? (
                <div className="admin-empty">Belum ada booking slot BPC Padel Lt. 4 yang masuk.</div>
              ) : (
                <div className="admin-list">
                  {(data?.padelBookings || []).map((p) => {
                    const isCancelled = p.status === 'cancelled';
                    return (
                      <div key={p.id} className={`admin-row-card ${isCancelled ? 'accent-cancelled' : 'accent-paid'}`}>
                        <div className="admin-row-top">
                          <div>
                            <strong style={{ color: 'var(--brand)' }}>{p.bookingCode}</strong> · <strong>{p.playerName}</strong>
                            <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>
                              {p.courtName} · {p.date} ({p.timeLabel} WIB · {p.durationHours || 1} Jam) · {p.playerPhone}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                            <strong className="tabular">{formatIDR(p.totalPrice)}</strong>
                            <span className={`status-pill ${isCancelled ? 'status-cancelled' : 'status-confirmed'}`}>
                              {isCancelled ? <Ban size={11} /> : <CheckCircle2 size={11} />}
                              {isCancelled ? 'Dibatalkan' : `${p.paymentChannelLabel || 'Terkonfirmasi'}`}
                            </span>
                          </div>
                        </div>
                        {!isCancelled && (
                          <div className="admin-row-actions">
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              style={{ color: '#b91c1c', borderColor: '#fecaca' }}
                              disabled={busyId === p.id}
                              onClick={() => handleAdminCancelPadel(p)}
                            >
                              <Ban size={12} /> {busyId === p.id ? 'Melepas Slot...' : 'Batalkan & Lepas Slot'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="admin-panel">
              <div className="admin-panel-toolbar">
                <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 800 }}>
                  Antrean Waitlist Slot Kosong ({data?.padelWaitlist?.length || 0})
                </h3>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => handleExportCsv('waitlist')}>
                  <Download size={13} /> Export CSV Waitlist
                </button>
              </div>
              {(data?.padelWaitlist || []).length === 0 ? (
                <div className="admin-empty">Belum ada pemain di daftar tunggu (Waitlist) slot penuh.</div>
              ) : (
                <div className="admin-list">
                  {(data?.padelWaitlist || []).map((w) => {
                    const isContacted = w.status === 'contacted';
                    const cleanWa = String(w.playerPhone || '').replace(/[^0-9]/g, '').replace(/^0/, '62');
                    const waText = encodeURIComponent(
                      `Halo ${w.playerName}, kabar baik dari BPC Padel Padang! Slot ${w.courtName} tanggal ${w.date} pukul ${w.timeLabel} WIB saat ini tersedia. Apakah ingin kami amankan?`
                    );
                    return (
                      <div key={w.id} className={`admin-row-card ${isContacted ? 'accent-paid' : 'accent-pending'}`}>
                        <div className="admin-row-top">
                          <div>
                            <strong>{w.playerName}</strong> · <span style={{ color: 'var(--brand)', fontWeight: 700 }}>{w.playerPhone}</span>
                            <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 2 }}>
                              {w.courtName} · {w.date} ({w.timeLabel} WIB)
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span className="status-pill status-confirmed">
                              {isContacted ? 'Sudah Dihubungi ✓' : 'Menunggu Slot'}
                            </span>
                            {cleanWa && (
                              <a
                                href={`https://wa.me/${cleanWa}?text=${waText}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn btn-outline btn-sm"
                              >
                                <MessageCircle size={12} /> WhatsApp
                              </a>
                            )}
                            <button
                              type="button"
                              className={`btn btn-sm ${isContacted ? 'btn-outline' : 'btn-gold'}`}
                              disabled={busyId === w.id}
                              onClick={() => handleToggleWaitlistContacted(w)}
                            >
                              {isContacted ? 'Tandai Menunggu' : 'Tandai Dihubungi'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: BASKO PRIVILEGE MEMBERS & VIP CARD MANAGEMENT */}
        {tab === 'members' && (
          <div style={{ display: 'grid', gap: 16 }}>
            <div className="admin-panel">
              <div className="admin-panel-toolbar">
                <div>
                  <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                    Manajemen Kartu Member Basko Privilege ({(data?.members || []).length})
                  </h3>
                  <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--muted)' }}>
                    Terbitkan kartu VIP baru, cari member, ubah level (Classic / Silver / Gold / Platinum), sesuaikan poin, &amp; pratinjau kartu metal + QR kasir.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-gold btn-sm"
                    onClick={() => setShowNewMemberForm((v) => !v)}
                  >
                    <Plus size={13} /> {showNewMemberForm ? 'Tutup Form' : 'Terbitkan Kartu Member VIP'}
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => handleExportCsv('members')}>
                    <Download size={13} /> Export CSV Member
                  </button>
                </div>
              </div>

              {showNewMemberForm && (
                <form
                  onSubmit={handleCreateMember}
                  style={{
                    marginBottom: 18,
                    padding: 16,
                    borderRadius: 16,
                    background: '#f8fafc',
                    border: '1.5px solid var(--gold)',
                    display: 'grid',
                    gap: 12
                  }}
                >
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--ink)' }}>
                    Terbitkan Kartu Member VIP Baru (Otomatis ID BSK &amp; QR Kasir)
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
                      Undangan VIP Pre-Opening Basko City Resort (Mei 2027)
                    </label>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={busyId === 'new-member'}>
                      <Award size={13} /> {busyId === 'new-member' ? 'Menerbitkan...' : 'Terbitkan Kartu Sekarang'}
                    </button>
                  </div>
                </form>
              )}

              {/* SEARCH & TIER FILTER BAR FOR SCALABLE MEMBER MANAGEMENT */}
              <div className="admin-panel-toolbar" style={{ marginBottom: 14 }}>
                <div className="search-box" style={{ maxWidth: 320 }}>
                  <Search size={15} color="var(--muted)" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Cari nama, kode BSK, email, WA..."
                  />
                </div>
                <div className="admin-status-filter-row">
                  {['ALL', 'Platinum', 'Gold', 'Silver', 'Classic'].map((tierOpt) => (
                    <button
                      key={tierOpt}
                      type="button"
                      className={`pill ${memberTierFilter === tierOpt ? 'active' : ''}`}
                      style={{ padding: '6px 12px', fontSize: 12 }}
                      onClick={() => setMemberTierFilter(tierOpt)}
                    >
                      {tierOpt === 'ALL' ? 'Semua Level' : tierOpt}
                    </button>
                  ))}
                </div>
              </div>

              {filteredMembers.length === 0 ? (
                <div className="admin-empty">
                  {(data?.members || []).length === 0
                    ? 'Belum ada member Basko Privilege terdaftar. Klik “Terbitkan Kartu Member VIP” untuk membuat kartu pertama.'
                    : 'Tidak ada member yang sesuai pencarian atau filter level.'}
                </div>
              ) : (
                <div className="admin-list">
                  {filteredMembers.map((m) => {
                    const key = m.uid || m.id;
                    const ed = memberEdits[key] || { tier: m.tier || 'Classic', points: Number(m.points) || 0 };
                    const isPreviewOpen = previewMemberUid === key;
                    return (
                      <div key={key} className="admin-row-card">
                        <div className="admin-row-top">
                          <div>
                            <strong style={{ fontSize: 15 }}>{m.name || 'Member Basko'}</strong>
                            <span className="gateway-pill" style={{ marginLeft: 8 }}>{(m.tier || 'Classic').toUpperCase()}</span>
                            <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 2 }}>
                              ID: <strong>{m.code}</strong> {m.email ? `· ${m.email}` : ''} {m.whatsapp ? `· ${m.whatsapp}` : ''}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right' }} className="tabular">
                            <strong style={{ color: 'var(--brand)', fontSize: 15 }}>
                              {(Number(m.points) || 0).toLocaleString('id-ID')} poin
                            </strong>
                            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                              {m.totalNights || 0} malam · {m.rsvpResort ? 'RSVP Resort Mei 2027 ✓' : 'Reguler'}
                            </div>
                          </div>
                        </div>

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

                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ height: 36 }}
                            onClick={() => setPreviewMemberUid(isPreviewOpen ? '' : key)}
                          >
                            <CreditCard size={13} /> {isPreviewOpen ? 'Tutup Kartu' : 'Kartu Metal & QR'}
                          </button>
                        </div>

                        {isPreviewOpen && (
                          <div className="admin-member-card-preview">
                            <div className="admin-member-card-visual">
                              <img src={MEDIA.privilegeCard.primary} alt={`Kartu Basko Privilege ${m.name}`} />
                              <div className="admin-member-card-overlay">
                                <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.14em', color: 'var(--gold-bright)', textTransform: 'uppercase' }}>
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
                                Tunjukkan ke resepsionis atau kasir tenant Basko Padang untuk verifikasi diskon member otomatis.
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 8: AUDIT STRUK BELANJA MALL & VOUCHER */}
        {tab === 'receipts' && (
          <div style={{ display: 'grid', gap: 18 }}>
            <div className="admin-panel">
              <div className="admin-panel-toolbar">
                <div>
                  <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                    Audit Struk Belanja Mall → Poin Basko Privilege
                  </h3>
                  <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--muted)' }}>
                    Verifikasi klaim struk BCM/BGM. Jika ditemukan struk duplikat atau tidak valid, klik <strong>Batalkan Poin</strong> untuk memotong saldo poin member secara atomik.
                  </p>
                </div>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => handleExportCsv('receipts')}>
                  <Download size={13} /> Export CSV Struk
                </button>
              </div>
              {(data?.mallReceipts || []).length === 0 ? (
                <div className="admin-empty">Belum ada klaim struk belanja mall yang masuk.</div>
              ) : (
                <div className="admin-list">
                  {(data?.mallReceipts || []).map((r) => {
                    const isRevoked = r.status === 'revoked';
                    return (
                      <div key={r.id} className="admin-row-card">
                        <div className="admin-row-top">
                          <div>
                            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                              <strong style={{ color: 'var(--brand)' }}>#{r.receiptNumber}</strong>
                              <strong>{r.tenant}</strong>
                              <span className="gateway-pill">
                                {r.mallName || (r.mallId === 'basko-city-mall' ? 'Basko City Mall' : 'Basko Grand Mall')}
                              </span>
                              <span className={`status-pill ${isRevoked ? 'status-cancelled' : 'status-confirmed'}`}>
                                {isRevoked ? <Ban size={11} /> : <CheckCircle2 size={11} />}
                                {isRevoked ? 'Dibatalkan' : 'Terkredit'}
                              </span>
                            </div>
                            <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 3 }}>
                              Member: {r.ownerEmail || r.ownerId} · Tanggal Belanja: {r.purchaseDate}
                            </div>
                            {isRevoked && r.revokedBy && (
                              <div style={{ fontSize: 11.5, color: '#b91c1c', marginTop: 3 }}>
                                Dibatalkan oleh {r.revokedBy} ({r.revokeReason || 'Audit staf'})
                              </div>
                            )}
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                            <div className="tabular" style={{ textAlign: 'right' }}>
                              <strong>{formatIDR(r.amount)}</strong>
                              <div style={{ fontSize: 12, color: isRevoked ? '#b91c1c' : '#065f46', fontWeight: 700 }}>
                                {isRevoked ? `-${r.pointsEarned} poin ditarik` : `+${r.pointsEarned} poin`}
                              </div>
                            </div>
                            {!isRevoked && (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                style={{ color: '#b91c1c', borderColor: '#fecaca' }}
                                disabled={busyId === r.id}
                                onClick={() => handleRevokeReceipt(r)}
                              >
                                <Ban size={12} /> {busyId === r.id ? 'Memproses...' : 'Batalkan Poin'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="admin-panel">
              <h3 style={{ margin: '0 0 12px', fontSize: 17, fontWeight: 800 }}>
                Voucher Promo Mall Diklaim ({data?.vouchers?.length || 0})
              </h3>
              {(data?.vouchers || []).length === 0 ? (
                <div className="admin-empty">Belum ada voucher promo mall yang diklaim pengunjung.</div>
              ) : (
                <div className="admin-list">
                  {(data?.vouchers || []).map((v) => (
                    <div key={v.id} className="admin-row-card">
                      <div className="admin-row-top">
                        <div>
                          <strong style={{ color: 'var(--brand)' }}>{v.voucherCode}</strong> · <strong>{v.tenant}</strong>
                          <span className="gateway-pill" style={{ marginLeft: 8 }}>{v.mallName}</span>
                          <div style={{ fontSize: 13, color: 'var(--ink-2)', marginTop: 3 }}>{v.title}</div>
                          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                            Member: {v.ownerEmail || v.ownerId} · Berlaku: {v.period}
                          </div>
                        </div>
                        <span className="status-pill status-confirmed">
                          <CheckCircle2 size={11} /> Aktif
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="admin-panel">
              <div className="admin-panel-toolbar">
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                  Manifest Basko Free Shuttle · Hotel/BGM ⇄ BCM ({data?.shuttleReservations?.length || 0})
                </h3>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => handleExportCsv('shuttle')}>
                  <Download size={13} /> Export CSV Shuttle
                </button>
              </div>
              {(data?.shuttleReservations || []).length === 0 ? (
                <div className="admin-empty">Belum ada reservasi kursi Free Shuttle yang masuk.</div>
              ) : (
                <div className="admin-list">
                  {(data?.shuttleReservations || []).map((s) => (
                    <div key={s.id} className="admin-row-card">
                      <div className="admin-row-top">
                        <div>
                          <strong style={{ color: 'var(--brand)' }}>{s.passCode}</strong> · <strong>{s.passengerName}</strong>
                          <span className="gateway-pill" style={{ marginLeft: 8 }}>{s.seats} Kursi · GRATIS</span>
                          <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 3 }}>
                            {s.routeLabel} · {s.date} pukul <strong>{s.departureTime} WIB</strong> {s.passengerPhone ? `· ${s.passengerPhone}` : ''}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className={`status-pill ${s.status === 'cancelled' ? 'status-cancelled' : 'status-confirmed'}`}>
                            {s.status === 'cancelled' ? <Ban size={11} /> : <CheckCircle2 size={11} />}
                            {s.status === 'cancelled' ? 'Dibatalkan' : s.status === 'boarded' ? 'Sudah Naik ✓' : 'Boarding Aktif'}
                          </span>
                          {s.status !== 'cancelled' && (
                            <button
                              type="button"
                              className={`btn btn-sm ${s.status === 'boarded' ? 'btn-outline' : 'btn-gold'}`}
                              disabled={busyId === s.id}
                              onClick={() => handleToggleShuttleBoarded(s)}
                            >
                              {s.status === 'boarded' ? 'Batal Naik' : 'Tandai Naik'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: INQUIRIES CRM & GATEWAY INTEGRATION */}
        {tab === 'inquiries' && (
          <div style={{ display: 'grid', gap: 18 }}>
            <div className="admin-panel">
              <div className="admin-panel-toolbar">
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Pengajuan Ballroom, MICE &amp; Leasing Mall</h3>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => handleExportCsv('inquiries')}>
                  <Download size={13} /> Export CSV Inquiry
                </button>
              </div>
              {(data?.inquiries || []).length === 0 ? (
                <div className="admin-empty">Belum ada pengajuan inquiry masuk.</div>
              ) : (
                <div className="admin-list">
                  {(data?.inquiries || []).map((inq) => (
                    <div key={inq.id} className="admin-row-card">
                      <div className="admin-row-top">
                        <div>
                          <strong>{inq.propertyName}</strong>
                          <div style={{ fontSize: 13, color: 'var(--ink-2)', marginTop: 4 }}>{inq.notes}</div>
                          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                            PIC: {inq.contactName} · {inq.contactPhone} · {inq.contactEmail}
                            {inq.eventDate ? ` · Rencana: ${inq.eventDate}` : ''}
                          </div>
                        </div>
                        <select
                          aria-label="Status inquiry"
                          value={inq.status || 'received'}
                          disabled={busyId === inq.id}
                          onChange={(e) => handleInquiryStatus(inq.id, e.target.value)}
                          style={{ border: '1px solid var(--border-strong)', borderRadius: 10, padding: '8px 10px', fontSize: 12.5, fontWeight: 700, background: '#fff' }}
                        >
                          <option value="received">Baru Masuk</option>
                          <option value="contacted">Sudah Dihubungi</option>
                          <option value="proposal_sent">Proposal Terkirim</option>
                          <option value="closed">Selesai / Deal</option>
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="admin-panel">
              <h3 style={{ margin: '0 0 10px', fontSize: 17, fontWeight: 800 }}>Kesiapan Integrasi Payment Gateway &amp; PMS Hotel</h3>
              <div className="admin-integration-grid">
                <div className="admin-int-item">
                  <strong>Xendit Invoice v2</strong>
                  <span>Status: {gw.xenditConfigured ? 'Aktif (Production)' : 'Siap Diaktifkan (Sandbox)'}</span>
                  <code>Webhook: /api/webhooks/xendit</code>
                </div>
                <div className="admin-int-item">
                  <strong>Duitku Payment v2</strong>
                  <span>Status: {gw.duitkuConfigured ? `Aktif (${gw.duitkuEnv})` : 'Siap Diaktifkan (Sandbox)'}</span>
                  <code>Callback: /api/webhooks/duitku</code>
                </div>
                <div className="admin-int-item">
                  <strong>PMS / ERP Hotel Sync</strong>
                  <span>Status: {gw.pmsWebhookConfigured ? 'Push Webhook Aktif' : 'Firestore pms_outbox + CSV Export'}</span>
                  <code>Export: /api/admin/bookings-export?format=csv</code>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: MALL PROMO & TENANT LOGO CMS */}
        {tab === 'promos' && (
          <div className="admin-panel">
            <div className="admin-panel-toolbar" style={{ marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                  Kelola Promo &amp; Logo Tenant Mall
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted)' }}>
                  Pilih tenant resmi Basko City Mall / Basko Grand Mall, pasang logo (preset, unggah file PNG/SVG, atau URL HTTPS), dan publikasikan promo langsung ke website publik.
                </p>
              </div>
            </div>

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

            {/* FILTER & LIST EXISTING PROMOS */}
            <div className="admin-panel-toolbar">
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className={`pill ${promoMallFilter === 'ALL' ? 'active' : ''}`} onClick={() => setPromoMallFilter('ALL')}>
                  Semua ({data?.mallPromos?.length || 0})
                </button>
                <button type="button" className={`pill ${promoMallFilter === 'basko-city-mall' ? 'active' : ''}`} onClick={() => setPromoMallFilter('basko-city-mall')}>
                  Basko City Mall
                </button>
                <button type="button" className={`pill ${promoMallFilter === 'basko-grand-mall' ? 'active' : ''}`} onClick={() => setPromoMallFilter('basko-grand-mall')}>
                  Basko Grand Mall
                </button>
              </div>
            </div>

            {filteredMallPromos.length === 0 ? (
              <div className="admin-empty">Belum ada promo mall tersimpan.</div>
            ) : (
              <div className="admin-list">
                {filteredMallPromos.map((pr) => (
                  <div key={pr.id} className="admin-row-card">
                    <div className="admin-row-top">
                      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flex: 1, minWidth: 220 }}>
                        <div className="promo-tenant-logo-box">
                          {pr.logoUrl ? (
                            <img src={pr.logoUrl} alt={`Logo ${pr.tenant}`} />
                          ) : (
                            <span className="promo-tenant-fallback">{(pr.tenant || 'B').slice(0, 2).toUpperCase()}</span>
                          )}
                        </div>
                        <div>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 15 }}>{pr.tenant}</strong>
                            <span className="gateway-pill">
                              {pr.mallId === 'basko-city-mall' ? 'Basko City Mall' : 'Basko Grand Mall'}
                            </span>
                            {pr.unit && <span className="promo-tenant-unit">Unit {pr.unit}</span>}
                            <span className={`status-pill ${pr.active === false ? 'status-cancelled' : 'status-confirmed'}`}>
                              {pr.active === false ? 'Disembunyikan' : 'Aktif'}
                            </span>
                          </div>
                          <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ink)', marginTop: 4 }}>
                            [{pr.tag}] {pr.title}
                          </div>
                          <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 2 }}>{pr.desc}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--brand)', fontWeight: 700, marginTop: 4 }}>{pr.period}</div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => handleEditMallPromo(pr)}
                        >
                          <Pencil size={13} /> Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={busyId === pr.id}
                          onClick={() => handleToggleMallPromoActive(pr)}
                        >
                          {pr.active === false ? 'Aktifkan' : 'Sembunyikan'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={{ color: '#b91c1c', borderColor: '#fecaca' }}
                          disabled={busyId === pr.id}
                          onClick={() => handleDeleteMallPromo(pr)}
                        >
                          <Trash2 size={13} /> Hapus
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 7: MALL ATRIUM EVENTS CALENDAR CMS */}
        {tab === 'events' && (
          <div className="admin-panel">
            <div className="admin-panel-toolbar" style={{ marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                  Kelola Kalender Event Atrium &amp; Komunitas
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted)' }}>
                  Publikasikan agenda pameran, bazar kuliner Minang, turnamen mini padel, atau event akhir pekan di Basko City Mall &amp; Basko Grand Mall — lengkap dengan tombol simpan Google Calendar otomatis.
                </p>
              </div>
            </div>

            <form className="admin-promo-form-card" onSubmit={handleSubmitMallEvent}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 14.5, color: 'var(--ink)' }}>
                  {editingEventId ? 'Edit Event Atrium' : 'Tambah Event Atrium Baru'}
                </strong>
                {editingEventId && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setEditingEventId('');
                      setEventForm(EMPTY_EVENT_FORM);
                    }}
                  >
                    Batal Edit
                  </button>
                )}
              </div>

              <div className="admin-promo-form-grid">
                <div className="form-field">
                  <label>Lokasi Mall</label>
                  <select
                    value={eventForm.mallId}
                    onChange={(e) =>
                      setEventForm((p) => ({
                        ...p,
                        mallId: e.target.value,
                        location:
                          e.target.value === 'basko-city-mall'
                            ? 'Main Atrium Maroko · GF Basko City Mall'
                            : 'Atrium GF · Basko Grand Mall'
                      }))
                    }
                  >
                    <option value="basko-city-mall">Basko City Mall</option>
                    <option value="basko-grand-mall">Basko Grand Mall</option>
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
                  <label>Jadwal &amp; Jam</label>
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
                    : 'Publikasikan Event Atrium'}
                </button>
              </div>
            </form>

            <div className="admin-list">
              {(data?.mallEvents || []).map((ev) => (
                <div key={ev.id} className="admin-row-card">
                  <div className="admin-row-top">
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 15 }}>{ev.title}</strong>
                        <span className="gateway-pill">
                          {ev.mallId === 'basko-city-mall' ? 'Basko City Mall' : 'Basko Grand Mall'}
                        </span>
                        <span className="promo-tenant-unit">{ev.category}</span>
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--brand)', fontWeight: 700, marginTop: 4 }}>
                        {ev.dateLabel} · {ev.location}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 2 }}>{ev.desc}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => handleEditMallEvent(ev)}>
                        <Pencil size={13} /> Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ color: '#b91c1c', borderColor: '#fecaca' }}
                        disabled={busyId === ev.id}
                        onClick={() => handleDeleteMallEvent(ev)}
                      >
                        <Trash2 size={13} /> Hapus
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
          </div>
        </div>
      </div>
    </main>
  );
}
