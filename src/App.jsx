import React, { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react';
import {
  MapPin,
  Calendar,
  Users,
  Search,
  Building2,
  ShoppingBag,
  BedDouble,
  Maximize2,
  Eye,
  Heart,
  Clock,
  Phone,
  Mail,
  ChevronDown,
  ChevronRight,
  Award,
  ShieldCheck,
  Utensils,
  Menu,
  X,
  LogOut,
  Ticket,
  ArrowRight,
  ArrowLeft,
  ExternalLink,
  Trophy,
  Receipt,
  Briefcase,
  Bus,
  CalendarDays,
  Images,
  Info,
  Map as MapIcon,
  MessageCircle,
  Moon,
  PartyPopper,
  Route,
  Sparkles,
  Sun
} from 'lucide-react';
import { auth, DEMO_USERS, IS_DEMO, ensureSignedIn, onUserChanged, signInDemo, signOutUser } from './firebase.js';
import {
  MEDIA,
  MALLS,
  BPC_PADEL,
  HOTEL_POLICIES,
  SEED_ROOMS,
  SEED_TENANTS,
  SUMBAR_TOURISM
} from './data/seedData.js';
import { getTenantBrandInfo } from './data/tenantBrands.js';
import {
  SEO_ROUTES,
  PADANG_CORRIDORS,
  PADANG_FAQS,
  normalizePathname,
  routeForView
} from './data/seoRoutes.js';
import { getTier, memberNightlyRate } from './data/membership.js';
import { apiFetch } from './lib/api.js';
import { formatIDR, formatDate } from './lib/format.js';
import { hasEnded, isDated, upcoming } from './lib/events.js';
import { currentTheme, saveTheme } from './lib/theme.js';
import { addDays, wibDate } from './lib/wib.js';
import SmartImage from './components/SmartImage.jsx';
import FloatingConcierge from './components/FloatingConcierge.jsx';
import WeekendPlanner from './components/WeekendPlanner.jsx';
import BottomNav from './components/BottomNav.jsx';
import InstallRow from './components/InstallRow.jsx';
import { EventRow, Fold, RoomRow } from './components/LifeParts.jsx';
import SaveButton from './components/SaveButton.jsx';
import { useSaved } from './lib/saved.js';
import ShuttleScheduleBar from './components/ShuttleScheduleBar.jsx';
import PadelOpenPlayBoard from './components/PadelOpenPlayBoard.jsx';
import RoomCompareDrawer from './components/RoomCompareDrawer.jsx';

const BookingModal = lazy(() => import('./components/BookingModal.jsx'));
const MyBookingsModal = lazy(() => import('./components/MyBookingsModal.jsx'));
const InquiryModal = lazy(() => import('./components/InquiryModal.jsx'));
const MembershipModal = lazy(() => import('./components/MembershipModal.jsx'));
const PadelBookingModal = lazy(() => import('./components/PadelBookingModal.jsx'));
const EventsView = lazy(() => import('./components/EventsView.jsx'));
const SynergyView = lazy(() => import('./components/SynergyView.jsx'));
const AdminDashboard = lazy(() => import('./components/AdminDashboard.jsx'));
const MallFloorMap = lazy(() => import('./components/MallFloorMap.jsx'));
const ReceiptClaimModal = lazy(() => import('./components/ReceiptClaimModal.jsx'));

const RESORT_ID = 'basko-city-resort';
const RESORT_INQUIRY = { type: 'corporate_mice', property: 'Basko Resort — Event & Minat Menginap' };
const cardLink = (open) => ({
  role: 'link',
  tabIndex: 0,
  onClick: open,
  onKeyDown: (e) => { if (e.key === 'Enter') open(); }
});
const EMPTY_ACCOUNT = { bookings: [], padelBookings: [], vouchers: [], inquiries: [], shuttleReservations: [], eventRegistrations: [], member: null };
const getDefaultDate = (offsetDays) => addDays(wibDate(), offsetDays);

function calcNights(checkIn, checkOut) {
  const start = new Date(checkIn);
  const end = new Date(checkOut);
  const diff = Math.round((end - start) / (1000 * 60 * 60 * 24));
  return Number.isFinite(diff) && diff > 0 ? diff : 1;
}

export default function App() {
  const initialRoutePath = typeof window !== 'undefined' ? normalizePathname(window.location.pathname) : '/';
  const initialRoute = SEO_ROUTES[initialRoutePath] || SEO_ROUTES['/'];

  const [user, setUser] = useState(null);
  const [rooms, setRooms] = useState(SEED_ROOMS);
  const [tenants, setTenants] = useState(SEED_TENANTS);
  const [mallPromos, setMallPromos] = useState([]);
  const [mallEvents, setMallEvents] = useState([]);
  const [copiedCorpCode, setCopiedCorpCode] = useState(false);
  const [showReceiptClaim, setShowReceiptClaim] = useState(false);
  const directoryRef = useRef(null);
  const [account, setAccount] = useState(EMPTY_ACCOUNT);
  const [accountError, setAccountError] = useState('');
  const { bookings, vouchers, member: memberProfile } = account;

  // Primary Portal View synced with clean SEO URLs: 'group' | 'hospitality' | 'malls' | 'padel' | 'tourism'
  const [activeView, setActiveView] = useState(initialRoute.view || 'group');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Basko Privilege Membership State
  const [membershipModalTab, setMembershipModalTab] = useState(initialRoute.openMembership ? 'card' : null);

  const [openDest, setOpenDest] = useState(''); // tips wisata yang sedang dibuka di HP
  const [helpOpen, setHelpOpen] = useState(false);
  const [theme, setTheme] = useState(currentTheme);
  useEffect(() => {
    // Dashboard admin punya pilihan terang/gelap sendiri.
    if (activeView !== 'admin') document.documentElement.dataset.theme = theme;
  }, [activeView, theme]);
  function toggleTheme() {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    saveTheme(nextTheme);
    setTheme(nextTheme);
  }

  // Hotel Booking Capsule State (only rendered inside Hospitality portal)
  const [searchParams, setSearchParams] = useState({
    propertyId: initialRoute.propertyId || 'all',
    checkIn: getDefaultDate(1),
    checkOut: getDefaultDate(2),
    adults: 2,
    children: 0,
    roomsCount: 1,
    ratePreference: 'breakfast'
  });
  const [guestMenuOpen, setGuestMenuOpen] = useState(false);
  const [selectedRatesByRoom, setSelectedRatesByRoom] = useState({});
  const [roomSort, setRoomSort] = useState('featured');
  const [savedOnly, setSavedOnly] = useState(false);
  const [compareRoomIds, setCompareRoomIds] = useState([]);

  function toggleCompareRoom(roomId) {
    setCompareRoomIds((prev) => {
      if (prev.includes(roomId)) return prev.filter((id) => id !== roomId);
      if (prev.length >= 3) return [...prev.slice(1), roomId];
      return [...prev, roomId];
    });
  }

  // Mall Explorer State
  const [activeMallId, setActiveMallId] = useState(initialRoute.mallId || 'basko-city-mall');
  const [tenantQuery, setTenantQuery] = useState('');
  const [tenantFloor, setTenantFloor] = useState('ALL');
  const [tenantCategory, setTenantCategory] = useState('ALL');
  const [showAllTenants, setShowAllTenants] = useState(false);

  // Sisa kamar per tanggal dari server: { [roomId]: { remainingUnits, available } }
  const [availabilityMap, setAvailabilityMap] = useState({});
  const [availabilityLoading, setAvailabilityLoading] = useState(false);

  // Modals
  const [bookingRoom, setBookingRoom] = useState(null);
  const [showMyBookings, setShowMyBookings] = useState(false);
  const [showPadelBooking, setShowPadelBooking] = useState(false); // true, atau tanggal yang langsung dibuka
  const roomBooked = useRef(false);
  const [inquiryModalState, setInquiryModalState] = useState(null);

  const roomListRef = useRef(null);

  function syncDocumentSeo(routePath) {
    const clean = normalizePathname(routePath);
    const meta = SEO_ROUTES[clean] || SEO_ROUTES['/'];
    document.title = meta.title;
    const descTag = document.querySelector('meta[name="description"]');
    if (descTag) descTag.setAttribute('content', meta.description);
    const canonTag = document.querySelector('link[rel="canonical"]');
    if (canonTag) canonTag.setAttribute('href', `${window.location.origin}${clean === '/' ? '' : clean}`);
  }

  useEffect(() => {
    function handlePopState() {
      const path = normalizePathname(window.location.pathname);
      const r = SEO_ROUTES[path] || SEO_ROUTES['/'];
      setActiveView(r.view || 'group');
      if (r.propertyId) setSearchParams((p) => ({ ...p, propertyId: r.propertyId }));
      if (r.mallId) {
        setActiveMallId(r.mallId);
        setTenantFloor('ALL');
        setTenantCategory('ALL');
        setTenantQuery('');
      }
      setMembershipModalTab(r.openMembership ? 'card' : null);
      syncDocumentSeo(path);
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleSaveMemberProfile = useCallback((member) => {
    if (member) setAccount((prev) => ({ ...prev, member }));
  }, []);

  // Semua data pribadi datang dari server. Jawaban untuk akun yang sudah berganti dibuang.
  const refreshAccount = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    try {
      const res = await apiFetch('/api/my-bookings', { requireAuth: true });
      if (auth.currentUser?.uid !== uid) return;
      setAccount({ ...EMPTY_ACCOUNT, ...res });
      setAccountError('');
    } catch (err) {
      if (auth.currentUser?.uid === uid) setAccountError(err.message);
    }
  }, []);

  const availabilityRequest = useRef(0);
  const refreshAvailability = useCallback(async () => {
    const { checkIn: ci, checkOut: co } = searchParams;
    if (!ci || !co || co <= ci) return;
    const requestId = ++availabilityRequest.current;
    setAvailabilityLoading(true);
    try {
      const data = await apiFetch(`/api/availability?${new URLSearchParams({ checkIn: ci, checkOut: co })}`);
      if (requestId !== availabilityRequest.current) return;
      setAvailabilityMap(Object.fromEntries((data?.availability || []).map((r) => [r.roomId, r])));
    } catch {
      // Tidak tahu sisa kamar: jangan tampilkan angka lama. Server tetap memeriksa saat memesan.
      if (requestId === availabilityRequest.current) setAvailabilityMap({});
    } finally {
      if (requestId === availabilityRequest.current) setAvailabilityLoading(false);
    }
  }, [searchParams.checkIn, searchParams.checkOut]);

  useEffect(() => {
    if (activeView === 'hospitality' || bookingRoom) {
      refreshAvailability();
    }
  }, [activeView, Boolean(bookingRoom), refreshAvailability]); // eslint-disable-line react-hooks/exhaustive-deps

  const tenantCount = (mallId) => tenants.filter((t) => t.mallId === mallId).length;
  const lowestRate = formatIDR(Math.min(...rooms.map((r) => Number(r.basePrice)).filter((n) => n > 0)));
  const isResortView = searchParams.propertyId === RESORT_ID;

  const nights = useMemo(
    () => calcNights(searchParams.checkIn, searchParams.checkOut),
    [searchParams.checkIn, searchParams.checkOut]
  );

  function switchView(nextView, opts = {}) {
    if (nextView === 'inquiry') {
      setInquiryModalState({
        type: 'ballroom_wedding',
        property: 'Grand Basko Hotel — Grand Ballroom'
      });
      return;
    }
    setActiveView(nextView);
    setMobileMenuOpen(false);
    if (opts.propertyId) {
      setSearchParams((p) => ({ ...p, propertyId: opts.propertyId }));
    } else if (nextView === 'hospitality' && !opts.keepProperty) {
      setSearchParams((p) => ({ ...p, propertyId: 'all' }));
    }
    if (opts.mallId) {
      setActiveMallId(opts.mallId);
      setTenantFloor('ALL');
      setTenantCategory('ALL');
      setTenantQuery('');
    }
    const targetPath = opts.route || routeForView(nextView, opts);
    if (typeof window !== 'undefined' && window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    } else if (nextView === 'events' && window.location.search) {
      // Sudah di halaman event: menekan "Event" menutup detail dan kembali ke kalender.
      window.history.pushState({}, '', targetPath);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
    syncDocumentSeo(targetPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const refreshMallPromos = useCallback(async () => {
    try {
      const resp = await fetch('/api/mall-promos');
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data?.promos)) {
          setMallPromos(data.promos);
        }
      }
    } catch {
      // biarkan kosong
    }
  }, []);

  const refreshMallEvents = useCallback(async () => {
    try {
      const resp = await fetch('/api/mall-events');
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data?.events)) {
          setMallEvents(data.events);
        }
      }
    } catch {
      // biarkan kosong
    }
  }, []);

  useEffect(() => {
    refreshMallPromos();
    refreshMallEvents();
  }, [refreshMallPromos, refreshMallEvents]);

  useEffect(() => {
    let active = true;
    async function loadCatalog() {
      try {
        const data = await apiFetch('/api/catalog');
        if (!active) return;
        if (data?.rooms?.length) setRooms(data.rooms);
        if (data?.tenants?.length) setTenants(data.tenants);
      } catch (err) {
        console.warn('Katalog memakai data bawaan:', err.message);
      }
    }
    loadCatalog();
    return () => {
      active = false;
    };
  }, []);

  // Voucher yang masih berlaku, dicari lewat id promonya.
  const claimedVouchers = useMemo(
    () => Object.fromEntries(vouchers.filter((v) => v.status === 'active').map((v) => [v.promoId, v])),
    [vouchers]
  );
  const [claimingPromoId, setClaimingPromoId] = useState('');
  const [claimError, setClaimError] = useState(null);
  const [copiedVoucherCode, setCopiedVoucherCode] = useState('');

  async function handleClaimMallPromo(promo) {
    setClaimingPromoId(promo.id);
    setClaimError(null);
    try {
      if (!(await ensureSignedIn())) return;
      await apiFetch('/api/vouchers/claim', { method: 'POST', requireAuth: true, body: { promoId: promo.id } });
      await refreshAccount();
    } catch (err) {
      setClaimError({ promoId: promo.id, message: err.message });
    } finally {
      setClaimingPromoId('');
    }
  }

  useEffect(() => {
    // Versi lama menyimpan profil di perangkat; di komputer bersama itu bocor ke pemakai berikutnya.
    try { localStorage.removeItem('basko_privilege_profile'); } catch { /* penyimpanan diblokir */ }
    return onUserChanged((currentUser) => {
      setUser(currentUser);
      setAccount(EMPTY_ACCOUNT);
      setAccountError('');
      if (currentUser) refreshAccount();
    });
  }, [refreshAccount]);

  const saved = useSaved();
  const savedRooms = saved.rooms.map((id) => rooms.find((r) => r.id === id)).filter(Boolean);
  const savedEvents = saved.events.map((id) => mallEvents.find((e) => e.id === id)).filter((e) => e && !hasEnded(e));
  const canFilterSaved = savedRooms.some((r) => searchParams.propertyId === 'all' || r.propertyId === searchParams.propertyId);
  const showSavedOnly = savedOnly && canFilterSaved;

  const filteredRooms = useMemo(() => {
    let list = rooms.filter((r) => searchParams.propertyId === 'all' || r.propertyId === searchParams.propertyId);
    if (showSavedOnly) list = list.filter((r) => saved.rooms.includes(r.id));
    if (roomSort === 'price_asc') list = [...list].sort((a, b) => a.basePrice - b.basePrice);
    else if (roomSort === 'price_desc') list = [...list].sort((a, b) => b.basePrice - a.basePrice);
    else if (roomSort === 'size_desc') list = [...list].sort((a, b) => b.sizeSqm - a.sizeSqm);
    return list;
  }, [rooms, searchParams.propertyId, roomSort, showSavedOnly, saved.rooms]);

  const activeMall = MALLS.find((m) => m.id === activeMallId) || MALLS[0];

  const mallAgenda = mallEvents.filter((e) => e.mallId === activeMall.id && !hasEnded(e)).sort((a, b) => Number(isDated(b)) - Number(isDated(a)) || String(a.startIso).localeCompare(String(b.startIso)));

  const mallCategories = useMemo(() => {
    const cats = new Set(tenants.filter((t) => t.mallId === activeMallId).map((t) => t.category));
    return ['ALL', ...Array.from(cats)];
  }, [tenants, activeMallId]);

  const filteredTenants = useMemo(() => {
    const q = tenantQuery.trim().toLowerCase();
    return tenants
      .filter((t) => {
        if (t.mallId !== activeMallId) return false;
        if (tenantFloor !== 'ALL' && t.floor !== tenantFloor) return false;
        if (tenantCategory !== 'ALL' && t.category !== tenantCategory) return false;
        if (q && !t.name.toLowerCase().includes(q) && !t.highlight.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => Number(Boolean(b.isAnchor)) - Number(Boolean(a.isAnchor)) || a.name.localeCompare(b.name));
  }, [tenants, activeMallId, tenantFloor, tenantCategory, tenantQuery]);

  const isTenantFiltered = Boolean(tenantQuery.trim() || tenantFloor !== 'ALL' || tenantCategory !== 'ALL');
  const visibleTenants = showAllTenants || isTenantFiltered ? filteredTenants : filteredTenants.slice(0, 12);

  // Dari halaman event: kamar untuk malam event, lalu padel besoknya bila dipilih "Pesan semua".
  function bookRoomForEvent({ room, day, padelDay = '' }) {
    setSearchParams((p) => ({ ...p, propertyId: room.propertyId, checkIn: day, checkOut: addDays(day, 1), roomsCount: 1 }));
    setAvailabilityMap({});
    roomBooked.current = false;
    setBookingRoom({ room, ratePlan: 'member_rate', padelDay });
  }
  function openEvent(ev) {
    switchView('events');
    window.history.replaceState({}, '', `/event-padang?event=${encodeURIComponent(ev.id)}`);
  }
  function openShuttle() {
    document.getElementById('shuttle')?.querySelector('.shuttle-header [aria-expanded="false"]')?.click();
    document.getElementById('shuttle')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function openPromos() {
    switchView('malls', { mallId: 'basko-city-mall' });
    setTimeout(() => document.getElementById('promo')?.scrollIntoView({ block: 'start' }), 120);
  }

  const scrollToRooms = useRef(false);
  function handleSearchSubmit(e) {
    e.preventDefault();
    setGuestMenuOpen(false);
    if (activeView !== 'hospitality') {
      // Dari beranda: buka halaman hotel dengan tanggal yang sama, langsung ke daftar kamar.
      scrollToRooms.current = true;
      switchView('hospitality', { propertyId: 'grand-basko-hotel' });
      return;
    }
    refreshAvailability();
    roomListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  useEffect(() => {
    if (activeView !== 'hospitality' || !scrollToRooms.current) return undefined;
    scrollToRooms.current = false;
    const timer = setTimeout(() => roomListRef.current?.scrollIntoView({ block: 'start' }), 80);
    return () => clearTimeout(timer);
  }, [activeView]);

  function getRoomSelectedRate(roomId) {
    return selectedRatesByRoom[roomId] || searchParams.ratePreference || 'breakfast';
  }

  function getRoomRatePrice(room, rateKey) {
    if (rateKey === 'member_rate') return memberNightlyRate(room.basePrice, memberProfile?.tier);
    if (rateKey === 'breakfast') return room.breakfastPrice;
    if (rateKey === 'stay_shop') return room.stayShopPrice;
    return room.basePrice;
  }

  const homeEvents = upcoming(mallEvents).filter((e) => !saved.events.includes(e.id)).slice(0, 3);
  const activeBookingsCount = bookings.filter((b) => ['confirmed', 'pending_payment'].includes(b.status)).length;

  const bookingSearch = (
                <form className={`booking-capsule ${activeView === 'hospitality' ? '' : 'no-property'}`} aria-label="Cari kamar Grand Basko Hotel" onSubmit={handleSearchSubmit}>
                  {activeView === 'hospitality' && (
                  <div className="capsule-field capsule-wide">
                    <label className="capsule-label" htmlFor="capsule-property">
                      <Building2 size={13} color="var(--brand)" /> Pilih Properti
                    </label>
                    <select
                      id="capsule-property"
                      className="capsule-select"
                      value={searchParams.propertyId}
                      onChange={(e) => setSearchParams((prev) => ({ ...prev, propertyId: e.target.value }))}
                    >
                      <option value="all">Semua hotel</option>
                      <option value="grand-basko-hotel">Grand Basko Hotel Padang</option>
                      <option value="basko-city-resort">Basko Resort (belum dibuka)</option>
                    </select>
                    <span className="capsule-sub">Mulai {lowestRate} per malam</span>
                  </div>

                  )}
                  <div className="capsule-field">
                    <label className="capsule-label" htmlFor="capsule-checkin">
                      <Calendar size={13} color="var(--brand)" /> Check-In
                    </label>
                    <input
                      id="capsule-checkin"
                      type="date"
                      className="capsule-input"
                      value={searchParams.checkIn}
                      min={getDefaultDate(0)}
                      onChange={(e) => {
                        const nextIn = e.target.value;
                        if (!nextIn) return;
                        setSearchParams((prev) => ({
                          ...prev,
                          checkIn: nextIn,
                          checkOut: prev.checkOut <= nextIn ? addDays(nextIn, 1) : prev.checkOut
                        }));
                      }}
                    />
                    <span className="capsule-sub">Mulai 14.00 WIB</span>
                  </div>

                  <div className="capsule-field">
                    <label className="capsule-label" htmlFor="capsule-checkout">
                      <Calendar size={13} color="var(--brand)" /> Check-Out
                    </label>
                    <input
                      id="capsule-checkout"
                      type="date"
                      className="capsule-input"
                      value={searchParams.checkOut}
                      min={addDays(searchParams.checkIn, 1)}
                      onChange={(e) => {
                        const nextOut = e.target.value;
                        if (!nextOut) return;
                        setSearchParams((prev) => ({
                          ...prev,
                          checkOut: nextOut <= prev.checkIn ? addDays(prev.checkIn, 1) : nextOut
                        }));
                      }}
                    />
                    <span className="capsule-sub">{nights} Malam</span>
                  </div>

                  <div className="capsule-field capsule-wide">
                    <span className="capsule-label">
                      <Users size={13} color="var(--brand)" /> Kamar &amp; Tamu
                    </span>
                    <button
                      type="button"
                      className="capsule-btn-trigger"
                      aria-expanded={guestMenuOpen}
                      onClick={() => setGuestMenuOpen((v) => !v)}
                    >
                      <span>{searchParams.roomsCount} Kamar · {searchParams.adults + searchParams.children} Tamu</span>
                      <ChevronDown size={15} />
                    </button>
                    <span className="capsule-sub">Pilih jumlah tamu</span>

                    {guestMenuOpen && (
                      <div className="guest-popover">
                        <div className="stepper-row">
                          <div>
                            <div className="stepper-title">Kamar</div>
                            <div className="stepper-sub">Maks. 5 kamar</div>
                          </div>
                          <div className="stepper-controls">
                            <button type="button" aria-label="Kurangi kamar" onClick={() => setSearchParams((p) => ({ ...p, roomsCount: Math.max(1, p.roomsCount - 1) }))}>−</button>
                            <strong>{searchParams.roomsCount}</strong>
                            <button type="button" aria-label="Tambah kamar" onClick={() => setSearchParams((p) => ({ ...p, roomsCount: Math.min(5, p.roomsCount + 1) }))}>+</button>
                          </div>
                        </div>
                        <div className="stepper-row">
                          <div>
                            <div className="stepper-title">Dewasa</div>
                            <div className="stepper-sub">Usia 6+ tahun</div>
                          </div>
                          <div className="stepper-controls">
                            <button type="button" aria-label="Kurangi dewasa" onClick={() => setSearchParams((p) => ({ ...p, adults: Math.max(1, p.adults - 1) }))}>−</button>
                            <strong>{searchParams.adults}</strong>
                            <button type="button" aria-label="Tambah dewasa" onClick={() => setSearchParams((p) => ({ ...p, adults: Math.min(10, p.adults + 1) }))}>+</button>
                          </div>
                        </div>
                        <div className="stepper-row">
                          <div>
                            <div className="stepper-title">Anak-Anak</div>
                            <div className="stepper-sub">Usia 0–5 tahun</div>
                          </div>
                          <div className="stepper-controls">
                            <button type="button" aria-label="Kurangi anak" onClick={() => setSearchParams((p) => ({ ...p, children: Math.max(0, p.children - 1) }))}>−</button>
                            <strong>{searchParams.children}</strong>
                            <button type="button" aria-label="Tambah anak" onClick={() => setSearchParams((p) => ({ ...p, children: Math.min(6, p.children + 1) }))}>+</button>
                          </div>
                        </div>
                        <button type="button" className="btn btn-primary btn-sm" style={{ width: '100%', marginTop: 12 }} onClick={() => setGuestMenuOpen(false)}>
                          Terapkan
                        </button>
                      </div>
                    )}
                  </div>

                  <button type="submit" id="hero-search-btn" className="capsule-cta btn-magnetic">
                    <Search size={16} /> Cek Kamar
                  </button>
                </form>
  );

  return (
    <div>
      {IS_DEMO && (
        <div className="demo-bar" role="note">
          <strong>Mode demo: semua data contoh, tidak ada uang sungguhan.</strong>
          {DEMO_USERS.map((u) => (
            <button key={u.id} type="button" aria-pressed={user?.uid === `demo-${u.id}`} onClick={() => signInDemo(u.id)}>{u.label}</button>
          ))}
          <button type="button" onClick={() => signInDemo(null)}>Keluar</button>
        </div>
      )}
      {/* Clean Single-Row Sticky Navigation (Basko Padang Ecosystem) */}
      <header className="navbar">
        <div className="container navbar-inner">
          <a
            href="/"
            className="brand-lockup"
            onClick={(e) => {
              e.preventDefault();
              switchView('group');
            }}
          >
            <img src="/images/basko-logo.png" alt="" className="brand-logo" width="40" height="40" />
            <div className="brand-text">
              <span className="brand-name">BASKO LIFESTYLE</span>
              <span className="brand-sub">Basko Group · Sumatera Barat</span>
            </div>
          </a>

          <nav className="unit-nav" aria-label="Menu Basko Lifestyle">
            <a
              href="/"
              id="nav-group"
              className={`unit-nav-link ${activeView === 'group' ? 'active' : ''}`}
              onClick={(e) => { e.preventDefault(); switchView('group'); }}
            >
              Beranda
            </a>
            <a
              href="/hotel-padang"
              id="nav-hospitality"
              className={`unit-nav-link ${activeView === 'hospitality' ? 'active' : ''}`}
              onClick={(e) => { e.preventDefault(); switchView('hospitality'); }}
            >
              Hotel &amp; Resort
            </a>
            <a
              href="/basko-city-mall"
              id="nav-malls"
              className={`unit-nav-link ${activeView === 'malls' ? 'active' : ''}`}
              onClick={(e) => { e.preventDefault(); switchView('malls', { mallId: 'basko-city-mall' }); }}
            >
              Basko Malls
            </a>
            <a
              href="/event-padang"
              id="nav-events"
              className={`unit-nav-link ${activeView === 'events' ? 'active' : ''}`}
              onClick={(e) => { e.preventDefault(); switchView('events'); }}
            >
              Event
            </a>
            <a
              href="/padel-padang"
              id="nav-padel"
              className={`unit-nav-link ${activeView === 'padel' ? 'active' : ''}`}
              onClick={(e) => { e.preventDefault(); switchView('padel'); }}
            >
              BPC Padel
            </a>
            <a
              href="/wisata-sumatera-barat"
              id="nav-tourism"
              className={`unit-nav-link ${activeView === 'tourism' ? 'active' : ''}`}
              onClick={(e) => { e.preventDefault(); switchView('tourism'); }}
            >
              Wisata
            </a>
          </nav>

          <div className="nav-actions">
            {activeView !== 'admin' && (
              <>
                <button type="button" className="nav-icon hp-only" aria-label="Bantuan" onClick={() => setHelpOpen((v) => !v)}><MessageCircle size={19} /></button>
                <button type="button" className="nav-icon" aria-label={theme === 'dark' ? 'Pakai tampilan terang' : 'Pakai tampilan gelap'} onClick={toggleTheme}>{theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}</button>
              </>
            )}
            <button
              type="button"
              id="my-bookings-btn"
              className="btn btn-outline btn-sm nav-wide"
              onClick={() => setShowMyBookings(true)}
            >
              <Ticket size={14} className="nav-ticket-icon" />
              Pesanan Saya
              {activeBookingsCount > 0 && <span className="badge-count">{activeBookingsCount}</span>}
            </button>

            {memberProfile?.active ? (
              <button
                type="button"
                id="header-signout-btn"
                className="btn btn-gold btn-sm nav-wide"
                onClick={() => setMembershipModalTab('card')}
                title={user?.email}
              >
                <Award size={14} /> <span className="tabular">{Number(memberProfile.points || 0).toLocaleString('id-ID')} poin</span>
              </button>
            ) : (
              <button
                type="button"
                id="header-signin-btn"
                className="btn btn-gold btn-sm nav-wide"
                onClick={() => setMembershipModalTab('card')}
              >
                {user ? 'Daftar Member' : 'Masuk / Member'}
              </button>
            )}

            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Menu"
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div style={{ padding: '14px 20px 20px', borderTop: '1px solid var(--border)', background: 'var(--surface)', display: 'grid', gap: 10 }}>
            <button type="button" className="btn btn-outline" onClick={() => switchView('group')}>Beranda</button>
            <button type="button" className="btn btn-outline" onClick={() => switchView('hospitality')}>Hotel &amp; Resort</button>
            <button type="button" className="btn btn-outline" onClick={() => switchView('malls', { mallId: 'basko-city-mall' })}>Basko City Mall &amp; Grand Mall</button>
            <button type="button" className="btn btn-outline" onClick={() => switchView('events')}>Kalender event</button>
            <button type="button" className="btn btn-outline" onClick={() => switchView('synergy')}>Satu kartu, semua Basko</button>
            <button type="button" className="btn btn-outline" onClick={() => switchView('padel')}>BPC Padel Padang (Lt. 4 Full AC)</button>
            <button type="button" className="btn btn-outline" onClick={() => switchView('tourism')}>Pariwisata Sumatera Barat</button>
            <button
              type="button"
              className="btn btn-gold"
              onClick={() => {
                setMobileMenuOpen(false);
                setMembershipModalTab('card');
              }}
            >
              <Award size={15} /> {user ? 'Kartu Member Basko Privilege' : 'Daftar / Masuk Basko Privilege'}
            </button>
            {user && (
              <button type="button" className="btn btn-outline" onClick={() => { setMobileMenuOpen(false); signOutUser(); }}>
                <LogOut size={14} /> Keluar ({user.email})
              </button>
            )}
          </div>
        )}
      </header>

      {/* Clean Breadcrumb Bar when inside a Business Unit sub-portal */}
      {activeView !== 'group' && activeView !== 'admin' && (
        <div className="subportal-bar">
          <div className="container subportal-bar-inner">
            <button type="button" className="back-link" onClick={() => switchView('group')}>
              <ArrowLeft size={14} /> Beranda
            </button>
            <span className="subportal-where">
              Destinasi:{' '}
              <strong style={{ color: 'var(--ink)' }}>
                {activeView === 'hospitality'
                  ? 'Grand Basko Hotel & Basko Resort Padang'
                  : activeView === 'malls'
                  ? 'Basko City Mall & Basko Grand Mall Padang'
                  : activeView === 'padel'
                  ? 'BPC Padang — Padel Indoor Full AC'
                  : activeView === 'events'
                  ? 'Event di mal, hotel, dan padel'
                  : activeView === 'synergy'
                  ? 'Basko Privilege di semua unit'
                  : activeView === 'admin'
                  ? 'Dashboard Operasional & Backend Basko Lifestyle'
                  : 'Pariwisata Sumatera Barat'}
              </strong>
            </span>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 1: BERANDA UTAMA BASKO PADANG (EKOSISTEM SUMATERA BARAT)         */}
      {/* ===================================================================== */}
      {activeView === 'group' && (
        <main id="top">
          {/* Calm Architectural Hero — Real Grand Basko Hotel Twilight Facade */}
          <section className="hero-wrap">
            <div className="hero-frame home">
              <div className="hero-media">
                <SmartImage
                  src={MEDIA.grandBaskoHero.primary}
                  srcSet={MEDIA.grandBaskoHero.srcSet}
                  className="hotel-facade"
                  fallback={MEDIA.grandBaskoHero.fallback}
                  alt="Grand Basko Hotel & Basko Grand Mall di Kota Padang, Sumatera Barat"
                  loading="eager"
                  fetchPriority="high"
                />
                <div className="hero-scrim" />
              </div>

              <div className="hero-content">
                <p className="hero-eyebrow">Hotel · Mal · Padel di Padang</p>
                <h1 className="hero-title">
                  Mau ke mana <br />
                  <em>hari ini?</em>
                </h1>
                <p className="hero-subtitle">
                  Pesan kamar Grand Basko Hotel langsung di sini. Basko Grand Mall dan lapangan padel hanya 45 meter dari hotel.
                </p>
              </div>
              <div className="booking-bar-shell">
{bookingSearch}
              </div>
            </div>

            <div className="container">
              <nav className="lf-quick" aria-label="Menu cepat">
                {[
                  ['Hotel', BedDouble, () => switchView('hospitality')],
                  ['Mal', ShoppingBag, () => switchView('malls', { mallId: 'basko-city-mall' })],
                  ['Padel', Trophy, () => { switchView('padel'); setShowPadelBooking(true); }],
                  ['Event', CalendarDays, () => switchView('events')],
                  ['Shuttle', Bus, openShuttle],
                  ['Voucher', Ticket, openPromos],
                  ['Struk', Receipt, () => setShowReceiptClaim(true)],
                  ['Wisata', MapPin, () => switchView('tourism')]
                ].map(([label, Icon, go]) => (
                  <button key={label} type="button" onClick={go}><span className="lf-ico"><Icon size={23} aria-hidden="true" /></span>{label}</button>
                ))}
              </nav>
            </div>
          </section>

          <section className="section-tight">
            <div className="container">
              <div className="privilege-strip" id="basko-privilege">
                <div className="privilege-strip-inner">
                  {/* Tactile Physical Metal Member Card with Interactive 3D Tilt */}
                  <button
                    type="button"
                    className="privilege-card-visual privilege-card-photo"
                    onClick={() => setMembershipModalTab('card')}
                    onMouseMove={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const x = (e.clientX - rect.left) / rect.width;
                      const y = (e.clientY - rect.top) / rect.height;
                      e.currentTarget.style.setProperty('--ry', `${((x - 0.5) * 14).toFixed(2)}deg`);
                      e.currentTarget.style.setProperty('--rx', `${((0.5 - y) * 10).toFixed(2)}deg`);
                      e.currentTarget.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
                      e.currentTarget.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.setProperty('--rx', '0deg');
                      e.currentTarget.style.setProperty('--ry', '0deg');
                    }}
                    aria-label="Buka Kartu Digital Basko Privilege"
                  >
                    <img
                      src={MEDIA.privilegeCard.primary}
                      alt="Kartu Basko Privilege Padang"
                      className="privilege-card-img"
                      loading="eager"
                    />
                    <span className="pcard-sheen" aria-hidden="true" />
                    <div className="pcard-photo-overlay">
                      <span className="pcard-photo-code tabular">
                        {memberProfile?.code || 'BASKO PRIVILEGE'}
                      </span>
                      <span className="pcard-photo-holder">
                        {memberProfile?.name || user?.displayName || 'HOTEL · MALL · PADEL'}
                      </span>
                    </div>
                  </button>

                  <div className="privilege-brand-col">
                    <span className="privilege-kicker">
                      <Award size={12} /> BASKO PRIVILEGE
                    </span>
                    <h2>
                      {memberProfile?.active
                        ? memberProfile.name || user?.displayName || 'Member Basko'
                        : 'Hemat mulai 5%'}
                    </h2>
                    <p className="privilege-sub">{memberProfile?.active ? `${Number(memberProfile.points || 0).toLocaleString('id-ID')} poin · ${memberProfile.tier}` : 'Gratis, langsung 250 poin'}</p>
                    <div className="privilege-pills">
                      <span>Kamar hemat 5–12%</span>
                      <span>Padel hemat 10%</span>
                      <span>1 poin tiap Rp 10.000</span>
                    </div>
                  </div>

                  <div className="privilege-actions-wrap">
                    <div className="privilege-actions">
                      <button
                        type="button"
                        className="btn btn-gold privilege-cta-primary btn-magnetic"
                        onClick={() => setMembershipModalTab('card')}
                      >
                        {memberProfile?.active ? 'Kartu & QR' : 'Ambil kartu'}
                        <ArrowRight size={14} />
                      </button>

                      {user ? (
                        <button
                          type="button"
                          className="privilege-cta-ghost"
                          onClick={() => setMembershipModalTab('discounts')}
                        >
                          Lihat Benefit <ArrowRight size={13} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="privilege-cta-ghost"
                          onClick={() => setMembershipModalTab('card')}
                        >
                          Masuk Member
                        </button>
                      )}
                    </div>

                    {!user && (
                      <button
                        type="button"
                        className="privilege-benefit-link"
                        onClick={() => setMembershipModalTab('discounts')}
                      >
                        Lihat Diskon &amp; 4 Level Member <ArrowRight size={12} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="section-tight">
            <div className="container">
              <button type="button" className="syn-strip" onClick={() => switchView('synergy')}>
                <span className="lf-row-text"><b>Satu kartu, semua Basko</b><small>Hitung poin dan hematnya</small></span>
                <span className="syn-strip-icons" aria-hidden="true">{[BedDouble, ShoppingBag, Trophy, Bus].map((Icon, i) => <span key={i} className="lf-ico"><Icon size={19} /></span>)}</span>
                <ChevronRight size={20} className="lf-chev" aria-hidden="true" />
              </button>
            </div>
          </section>

          {savedRooms.length + savedEvents.length > 0 && (
            <section className="section-tight">
              <div className="container">
                <div className="lf-title"><h2>Tersimpan</h2></div>
                <div className="lf-events">
                  {savedRooms.map((r) => <RoomRow key={r.id} room={r} onOpen={() => setBookingRoom({ room: r, ratePlan: getRoomSelectedRate(r.id) })} />)}
                  {savedEvents.map((e) => <EventRow key={e.id} event={e} onOpen={openEvent} />)}
                </div>
              </div>
            </section>
          )}

          <InstallRow />

          {homeEvents.length > 0 && (
            <section className="section-tight">
              <div className="container">
                <div className="lf-title"><h2>Event terdekat</h2><button type="button" className="lf-link" onClick={() => switchView('events')}>Semua</button></div>
                <div className="lf-events">{homeEvents.map((e) => <EventRow key={e.id} event={e} onOpen={openEvent} />)}</div>
              </div>
            </section>
          )}

          {/* SYMMETRICAL 2×2 BUSINESS UNITS DIRECTORY (ULTRA-CLEAN + HOVER REVEAL) */}
          <section id="unit-bisnis" className="section">
            <div className="container">
              <div className="section-header">
                <div>
                  <span className="section-kicker">Jelajahi</span>
                  <h2 className="section-title">
                    Semua tempat <span className="serif">di Basko</span>
                  </h2>
                </div>
              </div>

              <div className="unit-pairs-stack">
                {/* PAIR 1 (DI ATAS): 2 HOTEL & RESORT DISANDINGKAN */}
                <div>
                  <div className="unit-pair-header">
                    <span className="unit-pair-label">Menginap</span>
                  </div>
                  <div className="units-grid-2x2">
                    <article
                      className="unit-box"
                      {...cardLink(() => switchView('hospitality', { propertyId: 'grand-basko-hotel' }))}
                    >
                      <div className="unit-box-media">
                        <SmartImage src={MEDIA.grandBaskoCard.primary} fallback={MEDIA.grandBaskoHero.primary} alt="Grand Basko Hotel Padang" />
                        <div className="unit-hover-reveal">
                          <span className="unit-hover-hint">Grand Basko Hotel Padang</span>
                          <p>Kamar &amp; suite, Bajamba Restaurant, Grand Ballroom 1.200 tamu, 45 m ke Basko Grand Mall &amp; BPC Padel.</p>
                        </div>
                      </div>
                      <div className="unit-box-body">
                        <div className="unit-box-meta">
                          <span>Hotel Bintang 5</span>
                          <span className="unit-box-pill">Booking Online</span>
                        </div>
                        <h3 className="unit-box-title">Grand Basko Hotel</h3>
                        <div className="unit-box-footer">
                          <span className="unit-box-fact tabular">Mulai {lowestRate}</span>
                          <span className="unit-cta-pill btn-magnetic">
                            Pesan kamar <ArrowRight size={12} />
                          </span>
                        </div>
                      </div>
                    </article>

                    <article
                      className="unit-box"
                      {...cardLink(() => switchView('hospitality', { propertyId: 'basko-city-resort' }))}
                    >
                      <div className="unit-box-media">
                        <SmartImage src={MEDIA.baskoCityResort.primary} fallback={MEDIA.baskoCityResort.fallback} alt="Basko Resort" />
                        <div className="unit-hover-reveal">
                          <span className="unit-hover-hint">Peresmian 29 Mei 2027</span>
                          <p>Resort baru di Lt. 3 &amp; 4 Basko City Mall. Pemesanan kamar belum dibuka.</p>
                        </div>
                      </div>
                      <div className="unit-box-body">
                        <div className="unit-box-meta">
                          <span>Resort Baru</span>
                          <span className="unit-box-pill">Segera</span>
                        </div>
                        <h3 className="unit-box-title">Basko Resort</h3>
                        <div className="unit-box-footer">
                          <span className="unit-box-fact tabular">Peresmian 29 Mei 2027</span>
                          <span className="unit-cta-pill btn-magnetic">
                            Daftar minat <ArrowRight size={12} />
                          </span>
                        </div>
                      </div>
                    </article>
                  </div>
                </div>

                {/* PAIR 2: 2 MALL DISANDINGKAN (TENANT & PROMO) */}
                <div>
                  <div className="unit-pair-header">
                    <span className="unit-pair-label">Belanja</span>
                  </div>
                  <div className="units-grid-2x2">
                    <article
                      className="unit-box"
                      {...cardLink(() => switchView('malls', { mallId: 'basko-city-mall' }))}
                    >
                      <div className="unit-box-media">
                        <SmartImage src={MEDIA.baskoCityMall.primary} fallback={MEDIA.baskoCityMall.fallback} alt="Basko City Mall Padang" />
                        <div className="unit-hover-reveal">
                          <span className="unit-hover-hint">Jl. Bypass KM 9 · Padang</span>
                          <p>Mall terbesar di Sumbar: Uniqlo, Cinema XXI The Premiere (913 kursi), Hypermart, Fore Coffee, Samsung &amp; Funworld Bowling.</p>
                        </div>
                      </div>
                      <div className="unit-box-body">
                        <div className="unit-box-meta">
                          <span>Mall Terbesar</span>
                          <span className="unit-box-pill">{tenantCount('basko-city-mall')} Tenant</span>
                        </div>
                        <h3 className="unit-box-title">Basko City Mall</h3>
                        <div className="unit-box-footer">
                          <span className="unit-box-fact">Jl. Bypass KM 9</span>
                          <span className="unit-box-cta">
                            Lihat tenant <ArrowRight size={13} />
                          </span>
                        </div>
                      </div>
                    </article>

                    <article
                      className="unit-box"
                      {...cardLink(() => switchView('malls', { mallId: 'basko-grand-mall' }))}
                    >
                      <div className="unit-box-media">
                        <SmartImage src={MEDIA.baskoGrandMall.primary} fallback={MEDIA.baskoGrandMall.fallback} alt="Basko Grand Mall Padang" />
                        <div className="unit-hover-reveal">
                          <span className="unit-hover-hint">Jl. Prof. Dr. Hamka No. 2A</span>
                          <p>Terhubung langsung ke Grand Basko Hotel: Matahari Dept. Store, Digimap, Foodmart Fresh, Timezone &amp; J.CO.</p>
                        </div>
                      </div>
                      <div className="unit-box-body">
                        <div className="unit-box-meta">
                          <span>Terhubung Hotel</span>
                          <span className="unit-box-pill">{tenantCount('basko-grand-mall')} Tenant</span>
                        </div>
                        <h3 className="unit-box-title">Basko Grand Mall</h3>
                        <div className="unit-box-footer">
                          <span className="unit-box-fact">Jl. Prof. Dr. Hamka</span>
                          <span className="unit-box-cta">
                            Lihat tenant <ArrowRight size={13} />
                          </span>
                        </div>
                      </div>
                    </article>
                  </div>
                </div>

                {/* PAIR 3: BPC PADEL & PARIWISATA SUMATERA BARAT DISANDINGKAN */}
                <div>
                  <div className="unit-pair-header">
                    <span className="unit-pair-label">Olahraga &amp; wisata</span>
                  </div>
                  <div className="units-grid-2x2">
                    <article
                      className="unit-box"
                      {...cardLink(() => switchView('padel'))}
                    >
                      <div className="unit-box-media">
                        <SmartImage src={MEDIA.bpcPadel.primary} fallback={MEDIA.bpcPadel.fallback} alt="BPC Padang Indoor Full AC Padel" />
                        <div className="unit-hover-reveal">
                          <span className="unit-hover-hint">Lantai 4 Grand Basko · Full AC</span>
                          <p>2 lapangan padel indoor Full AC. Pilih jam lewat website, bayar di lokasi.</p>
                        </div>
                      </div>
                      <div className="unit-box-body">
                        <div className="unit-box-meta">
                          <span>Lt. 4 · Full AC</span>
                          <span className="unit-box-pill">2 lapangan</span>
                        </div>
                        <h3 className="unit-box-title">BPC Padel Padang</h3>
                        <div className="unit-box-footer">
                          <span className="unit-box-fact tabular">Mulai Rp 280 rb</span>
                          <span className="unit-box-cta">
                            Pilih jam <ArrowRight size={13} />
                          </span>
                        </div>
                      </div>
                    </article>

                    <article
                      className="unit-box"
                      {...cardLink(() => switchView('tourism'))}
                    >
                      <div className="unit-box-media">
                        <SmartImage src={MEDIA.sumbarHeritage.primary} fallback={MEDIA.sumbarHeritage.fallback} alt="Istano Basa Pagaruyung Pariwisata Sumatera Barat" />
                        <div className="unit-hover-reveal">
                          <span className="unit-hover-hint">Gerbang Wisata Ranah Minang</span>
                          <p>Eksplor Kawasan Mandeh, Istano Basa Pagaruyung, Lembah Harau, Pantai Padang &amp; Mentawai dari hotel.</p>
                        </div>
                      </div>
                      <div className="unit-box-body">
                        <div className="unit-box-meta">
                          <span>Ranah Minang</span>
                          <span className="unit-box-pill">6 Destinasi</span>
                        </div>
                        <h3 className="unit-box-title">Pariwisata Sumbar</h3>
                        <div className="unit-box-footer">
                          <span className="unit-box-fact">Basecamp 30 Mnt BIM</span>
                          <span className="unit-box-cta">
                            Eksplor <ArrowRight size={13} />
                          </span>
                        </div>
                      </div>
                    </article>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* VISUAL LIFESTYLE BENTO GALLERY (SHOW, DON'T TELL — ZERO PARAGRAPHS) */}
          <section className="section-tight" aria-label="Galeri Visual Basko Padang">
            <div className="container">
              <div className="section-header fold-hide" style={{ marginBottom: 18 }}>
                <div>
                  <span className="section-kicker">Galeri</span>
                  <h2 className="section-title">
                    Suasana <span className="serif">Basko Padang</span>
                  </h2>
                </div>
              </div>

              <Fold icon={Images} title="Galeri foto" sub="Hotel, mal, kuliner, wisata">
<div className="bento-photo-grid">
                <article
                  className="bento-tile bento-tile-lead"
                  {...cardLink(() => switchView('hospitality', { propertyId: 'grand-basko-hotel' }))}
                >
                  <SmartImage src={MEDIA.hotelPool.primary} fallback={MEDIA.hotelPool.fallback} alt="Kolam Renang Grand Basko Hotel Padang" />
                  <div className="bento-caption">
                    <span className="bento-tag">Grand Basko Hotel</span>
                    <h3>Kolam Renang Hotel</h3>
                  </div>
                </article>

                <article
                  className="bento-tile"
                  {...cardLink(() => switchView('malls', { mallId: 'basko-city-mall' }))}
                >
                  <SmartImage src={MEDIA.baskoCityMallAlt.primary} fallback={MEDIA.baskoCityMall.primary} alt="Atrium Maroko Basko City Mall" />
                  <div className="bento-caption">
                    <span className="bento-tag">Basko City Mall</span>
                    <h3>Atrium Maroko</h3>
                  </div>
                </article>

                <article
                  className="bento-tile"
                  {...cardLink(() => switchView('hospitality', { propertyId: 'grand-basko-hotel' }))}
                >
                  <SmartImage src={MEDIA.bajambaDining.primary} fallback={MEDIA.bajambaDining.fallback} alt="Bajamba Restaurant Padang" />
                  <div className="bento-caption">
                    <span className="bento-tag">Kuliner Minang</span>
                    <h3>Bajamba Dining</h3>
                  </div>
                </article>

                <article
                  className="bento-tile"
                  {...cardLink(() => setInquiryModalState({ type: 'ballroom_wedding', property: 'Grand Basko Hotel — Grand Ballroom' }))}
                >
                  <SmartImage src={MEDIA.grandBallroom.primary} fallback={MEDIA.grandBallroom.fallback} alt="Grand Ballroom 1.200 Tamu Padang" />
                  <div className="bento-caption">
                    <span className="bento-tag">MICE &amp; Wedding</span>
                    <h3>Grand Ballroom 1.200 Tamu</h3>
                  </div>
                </article>

                <article
                  className="bento-tile"
                  {...cardLink(() => switchView('tourism'))}
                >
                  <SmartImage src={MEDIA.sumbarMandeh.primary} fallback={MEDIA.sumbarMandeh.fallback} alt="Kawasan Bahari Mandeh Sumatera Barat" />
                  <div className="bento-caption">
                    <span className="bento-tag">Pariwisata Sumbar</span>
                    <h3>Kawasan Bahari Mandeh</h3>
                  </div>
                </article>
              </div>

</Fold>            </div>
          </section>

          <section className="section-tight" id="kawasan-padang">
            <div className="container">
              <div className="section-header" style={{ marginBottom: 18 }}>
                <div>
                  <span className="section-kicker">Lokasi</span>
                  <h2 className="section-title">
                    Dua kawasan, <span className="serif">satu kota</span>
                  </h2>
                </div>
              </div>

              <div className="corridor-grid">
                {PADANG_CORRIDORS.map((cor, idx) => {
                  const photo = idx === 0 ? MEDIA.grandBaskoCard : MEDIA.baskoCityMall;
                  const shortTags =
                    idx === 0
                      ? ['Grand Basko Hotel ★5', `Basko Grand Mall · ${tenantCount('basko-grand-mall')} Tenant`, 'BPC Padel Lt. 4 Full AC']
                      : [`Basko City Mall · ${tenantCount('basko-city-mall')} Tenant`, 'Uniqlo & Cinema XXI', 'Basko Resort (2027)'];
                  return (
                    <article
                      key={cor.id}
                      className="corridor-visual-card"
                      onClick={() => {
                        if (cor.targetRoute === '/basko-city-mall') {
                          switchView('malls', { mallId: 'basko-city-mall', route: '/basko-city-mall' });
                        } else {
                          switchView('hospitality', { propertyId: 'grand-basko-hotel', route: '/grand-basko-hotel' });
                        }
                      }}
                    >
                      <div className="corridor-visual-media">
                        <SmartImage src={photo.primary} fallback={photo.fallback} alt={cor.title} />
                        <span className="corridor-photo-badge">{cor.badge}</span>
                      </div>
                      <div className="corridor-visual-body">
                        <h3>{cor.title}</h3>
                        <p className="corridor-sub">{cor.subtitle}</p>
                        <div className="corridor-tag-row">
                          {shortTags.map((t) => (
                            <span key={t} className="corridor-mini-pill">{t}</span>
                          ))}
                        </div>
                        <span className="corridor-link">
                          {cor.ctaLabel} <ArrowRight size={14} />
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>

              <div style={{ marginTop: 18 }} id="shuttle">
                <ShuttleScheduleBar
                  compact
                  highlightOrigin="hotel"
                  user={user}
                  memberProfile={memberProfile}
                  onBooked={refreshAccount}
                />
              </div>
            </div>
          </section>

          {/* FAQ LOKAL PADANG & SUMATERA BARAT (MINIMALIS COLLAPSIBLE + SEO FAQ SCHEMA) */}
          <section className="section-tight" id="faq-padang">
            <div className="container">
              <div className="section-header fold-hide">
                <div>
                  <span className="section-kicker">Informasi Pengunjung</span>
                  <h2 className="section-title">
                    Pertanyaan Seputar <span className="serif">Basko Lifestyle</span>
                  </h2>
                </div>
              </div>

              <Fold icon={Info} title="Tanya jawab" sub="Lokasi, jam, dan cara pesan">
<div className="faq-list">
                {PADANG_FAQS.map((item) => (
                  <details key={item.q} className="faq-item">
                    <summary>{item.q}</summary>
                    <p>{item.a}</p>
                  </details>
                ))}
              </div>

</Fold>            </div>
          </section>
        </main>
      )}

      {/* ===================================================================== */}
      {/* VIEW 2: PORTAL HOTEL & RESORT (FULL ONLINE BOOKING ENGINE)            */}
      {/* ===================================================================== */}
      {activeView === 'hospitality' && (
        <main id="top">
          <section className="hero-wrap">
            <div className="hero-frame hotel">
              <div className="hero-media">
                <SmartImage
                  src={isResortView ? MEDIA.baskoCityResort.primary : MEDIA.grandBaskoHero.primary}
                  srcSet={isResortView ? undefined : MEDIA.grandBaskoHero.srcSet}
                  className={isResortView ? undefined : 'hotel-facade'}
                  fallback={MEDIA.grandBaskoHero.fallback}
                  alt="Grand Basko Hotel & Basko Resort"
                />
                <div className="hero-scrim" />
              </div>

              <div className="hero-content" style={{ paddingBottom: 28 }}>
                <p className="hero-eyebrow">Basko Hospitality · Reservasi Langsung Resmi</p>
                <h1 className="hero-title">
                  {isResortView ? (
                    <>
                      Basko Resort, <br />
                      <em>dibuka 2027</em>
                    </>
                  ) : (
                    <>
                      Menginap di <br />
                      <em>Grand Basko Hotel</em>
                    </>
                  )}
                </h1>
                <p className="hero-subtitle">
                  {isResortView
                    ? 'Resort baru di lantai 3 & 4 Basko City Mall. Peresmian 29 Mei 2027; pemesanan kamar dibuka setelahnya.'
                    : 'Kamar dan suite di Jl. Prof. Dr. Hamka No. 2A dengan Bajamba Restaurant, Grand Ballroom 1.200 tamu, hanya 45 m ke Basko Grand Mall & terhubung ke BPC Padel Lt. 4.'}
                </p>
              </div>

              {/* Floating Capsule Booking Widget (Accor / IHG style) */}
              <div className="booking-bar-shell">
                {bookingSearch}
              </div>
            </div>
          </section>

          <section ref={roomListRef} className="section">
            <div className="container">
              <div className="section-header">
                <div>
                  <span className="section-kicker">Reservasi Kamar Online</span>
                  <h2 className="section-title">
                    Pilih Kamar &amp; <span className="serif">Paket Tarif</span>
                  </h2>
                  <p className="section-desc">
                    Pilih tarif kamar saja, tarif member, termasuk sarapan, atau paket Stay &amp; Shop. Harga belum termasuk pajak &amp; layanan 11%.
                  </p>
                </div>
              </div>

              {/* 1-Tap Smart Date Quick-Pills (Traveloka / Accor Express UX) */}
              {(() => {
                const todayIso = getDefaultDate(0);
                const tomorrowIso = getDefaultDate(1);
                const nowDay = new Date(`${todayIso}T00:00:00Z`).getUTCDay(); // 0=Sun..6=Sat
                const daysToFri = nowDay <= 5 ? 5 - nowDay : 6;
                const friIso = getDefaultDate(daysToFri === 0 ? 7 : daysToFri);
                const sunIso = addDays(friIso, 2);

                const presets = [
                  { id: 'tonight', label: 'Malam Ini (1 Mlm)', checkIn: todayIso, checkOut: tomorrowIso },
                  { id: 'tomorrow', label: 'Besok (1 Mlm)', checkIn: tomorrowIso, checkOut: addDays(tomorrowIso, 1) },
                  { id: 'weekend', label: 'Akhir Pekan (Jum–Min)', checkIn: friIso, checkOut: sunIso }
                ];

                return (
                  <div className="quick-date-pills" aria-label="Pilih tanggal cepat">
                    <span className="quick-date-label">Pilih Cepat:</span>
                    {presets.map((pr) => {
                      const isActive = searchParams.checkIn === pr.checkIn && searchParams.checkOut === pr.checkOut;
                      return (
                        <button
                          key={pr.id}
                          type="button"
                          className={`quick-date-chip ${isActive ? 'active' : ''}`}
                          onClick={() =>
                            setSearchParams((prev) => ({
                              ...prev,
                              checkIn: pr.checkIn,
                              checkOut: pr.checkOut
                            }))
                          }
                        >
                          {pr.label}
                        </button>
                      );
                    })}
                  </div>
                );
              })()}

              <div className="room-filter-bar">

                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div className="search-summary-pill">
                    <Calendar size={14} />
                    {formatDate(searchParams.checkIn)} – {formatDate(searchParams.checkOut)} · {nights} malam
                  </div>
                  {/* Rancangan: stok dan harga kamar nanti dari sistem hotel. Belum tersambung, jadi hanya tampil di demo. */}
                  {IS_DEMO && !isResortView && (
                    <span className="hotel-link"><Building2 size={15} aria-hidden="true" /> Tersambung sistem hotel <em className="lf-tag">Contoh</em></span>
                  )}
                  <select
                    aria-label="Urutkan kamar"
                    style={{ border: '1px solid var(--border-strong)', borderRadius: 10, padding: '8px 12px', fontSize: 13, fontWeight: 600, background: 'var(--surface)' }}
                    value={roomSort}
                    onChange={(e) => setRoomSort(e.target.value)}
                  >
                    <option value="featured">Urutkan: Rekomendasi</option>
                    <option value="price_asc">Harga: Terendah</option>
                    <option value="price_desc">Harga: Tertinggi</option>
                    <option value="size_desc">Luas Kamar: Terluas</option>
                  </select>
                  {canFilterSaved && (
                    <button type="button" className="saved-chip" aria-pressed={showSavedOnly} onClick={() => setSavedOnly((v) => !v)}><Heart size={16} aria-hidden="true" /> Tersimpan</button>
                  )}
                </div>
              </div>

              {compareRoomIds.length > 0 && (
                <RoomCompareDrawer
                  rooms={rooms.filter((r) => compareRoomIds.includes(r.id))}
                  onRemove={(id) => setCompareRoomIds((prev) => prev.filter((x) => x !== id))}
                  onClear={() => setCompareRoomIds([])}
                  onSelectRoom={(r) => setBookingRoom({ room: r, ratePlan: getRoomSelectedRate(r.id) })}
                />
              )}

              {isResortView && (
                <div className="empty-note" style={{ marginBottom: 20 }}>
                  <h3 style={{ margin: '0 0 6px', fontSize: 20 }}>Kamar Basko Resort belum bisa dipesan</h3>
                  <p style={{ margin: '0 0 14px' }}>Resort diresmikan 29 Mei 2027. Tinggalkan kontak Anda, tim kami akan memberi kabar saat pemesanan dibuka. Untuk menginap sekarang, pilih Grand Basko Hotel.</p>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-gold" onClick={() => setInquiryModalState(RESORT_INQUIRY)}>Daftar minat</button>
                    <button type="button" className="btn btn-outline" onClick={() => switchView('hospitality', { propertyId: 'grand-basko-hotel' })}>Lihat kamar Grand Basko Hotel</button>
                  </div>
                </div>
              )}
              <div className="rooms-stack">
                {filteredRooms.map((room) => {
                  const selectedRateKey = getRoomSelectedRate(room.id);
                  const nightly = getRoomRatePrice(room, selectedRateKey);
                  const totalStay = nightly * nights * searchParams.roomsCount;
                  const liveAvail = availabilityMap[room.id];
                  const remainingUnits = liveAvail?.remainingUnits;
                  const known = typeof remainingUnits === 'number';
                  const canBook = !known || remainingUnits >= searchParams.roomsCount;
                  const isLowStock = known && canBook && remainingUnits <= 2;
                  const tier = getTier(memberProfile?.tier);

                  const rateRows = [
                    { id: 'room_only', label: 'Kamar saja', sub: 'Batal gratis H-1', price: room.basePrice },
                    { id: 'member_rate', label: `Member ${tier.name} -${tier.discountPct}%`, sub: 'Khusus anggota aktif', price: getRoomRatePrice(room, 'member_rate') },
                    { id: 'breakfast', label: 'Termasuk Sarapan', sub: '06.00–10.00 Bajamba', price: room.breakfastPrice },
                    { id: 'stay_shop', label: 'Stay & Shop Mall', sub: 'Sarapan + voucher mall', price: room.stayShopPrice }
                  ];

                  return (
                    <article key={room.id} className="room-card">
                      <div className="room-media">
                        <SmartImage src={room.image} fallback={room.fallbackImage} alt={room.name} />
                        <SaveButton kind="rooms" id={room.id} name={room.name} />
                      </div>

                      <div className="room-info">
                        <span className="room-cat">{room.propertyName} · {room.category}</span>
                        <h3 className="room-name">{room.name}</h3>
                        <div className="room-specs">
                          <span><Maximize2 size={14} color="var(--brand)" /> {room.sizeSqm} m²</span>
                          <span><Users size={14} color="var(--brand)" /> Maks. {room.maxGuests} Tamu</span>
                          <span><BedDouble size={14} color="var(--brand)" /> {room.bedType}</span>
                          <span><Eye size={14} color="var(--brand)" /> {room.viewType}</span>
                        </div>
                        <p className="room-desc">{room.description}</p>
                        <div className="amenity-list">
                          {(room.amenities || []).map((am) => (
                            <span key={am} className="amenity-tag">{am}</span>
                          ))}
                        </div>
                      </div>

                      <div className="room-rates">
                        <div className="rate-options">
                          {rateRows.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              className={`rate-option ${selectedRateKey === opt.id ? 'selected' : ''}`}
                              onClick={() => setSelectedRatesByRoom((prev) => ({ ...prev, [room.id]: opt.id }))}
                            >
                              <div>
                                <span className="rate-option-name">{opt.label}</span>
                                <span className="rate-option-sub">{opt.sub}</span>
                              </div>
                              <span className="rate-option-price tabular">{formatIDR(opt.price)}</span>
                            </button>
                          ))}
                        </div>

                        <div className="room-price-summary">
                          <div className="price-label">
                            <span>{rateRows.find((o) => o.id === selectedRateKey)?.label}, per malam</span>
                            <span
                              className="avail-tag"
                              style={
                                !canBook
                                  ? { background: 'var(--danger-bg)', color: 'var(--danger)', borderColor: 'var(--danger-line)' }
                                  : isLowStock
                                  ? { background: 'var(--gold-soft)', color: 'var(--brand)', borderColor: 'var(--gold-line)' }
                                  : undefined
                              }
                            >
                              {!known
                                ? availabilityLoading ? 'Mengecek ketersediaan…' : 'Ketersediaan dicek saat memesan'
                                : !canBook
                                ? remainingUnits === 0
                                  ? 'Penuh di tanggal ini'
                                  : `Hanya tersisa ${remainingUnits} kamar`
                                : isLowStock
                                ? `Sisa ${remainingUnits} kamar`
                                : 'Tersedia'}
                            </span>
                          </div>
                          <div className="price-main tabular">{formatIDR(nightly)}</div>
                          <div className="price-total tabular">
                            {nights} malam ({searchParams.roomsCount} kamar): <strong>{formatIDR(totalStay)}</strong>
                          </div>
                          <button
                            type="button"
                            className={`btn btn-gold ${canBook ? 'btn-magnetic' : ''}`}
                            style={{ width: '100%', padding: '12px 16px', opacity: canBook ? 1 : 0.55 }}
                            disabled={!canBook}
                            onClick={() => setBookingRoom({ room, ratePlan: selectedRateKey })}
                          >
                            {canBook ? (
                              <>
                                Pesan kamar <ArrowRight size={15} />
                              </>
                            ) : (
                              'Tidak cukup kamar'
                            )}
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ width: '100%', marginTop: 8, fontSize: 12 }}
                            onClick={() => toggleCompareRoom(room.id)}
                          >
                            {compareRoomIds.includes(room.id) ? '✓ Dalam Perbandingan' : '+ Bandingkan Kamar Ini'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              <div style={{ margin: '24px 0' }}>
                <ShuttleScheduleBar
                  compact
                  highlightOrigin="hotel"
                  user={user}
                  memberProfile={memberProfile}
                  onBooked={refreshAccount}
                />
              </div>

              {/* Verified Traveloka / Tiket.com Policies & Landmarks */}
              <Fold icon={Clock} title="Jam, sarapan, dan jarak" sub="Check-in, anak, bandara">
<div className="ota-info-strip">
                <div>
                  <span className="section-kicker">Kebijakan Akomodasi</span>
                  <h3 style={{ margin: '0 0 14px', fontSize: 20, fontWeight: 800 }}>Standar Grand Basko Hotel</h3>
                  <ul className="property-highlights">
                    <li><Clock size={15} color="var(--brand)" style={{ marginTop: 3 }} /> <span><strong>Check-in:</strong> {HOTEL_POLICIES.checkIn} · <strong>Check-out:</strong> {HOTEL_POLICIES.checkOut}</span></li>
                    <li><Utensils size={15} color="var(--brand)" style={{ marginTop: 3 }} /> <span><strong>Sarapan:</strong> {HOTEL_POLICIES.breakfastHours}</span></li>
                    <li><Users size={15} color="var(--brand)" style={{ marginTop: 3 }} /> <span><strong>Anak:</strong> {HOTEL_POLICIES.childrenPolicy}</span></li>
                    <li><ShieldCheck size={15} color="var(--brand)" style={{ marginTop: 3 }} /> <span><strong>Bandara:</strong> {HOTEL_POLICIES.airportDistance}</span></li>
                  </ul>
                </div>

                <div>
                  <span className="section-kicker">Lokasi Strategis Padang Utara</span>
                  <h3 style={{ margin: '0 0 14px', fontSize: 20, fontWeight: 800 }}>Jarak ke Destinasi Sekitar</h3>
                  <div className="landmark-chips">
                    {HOTEL_POLICIES.landmarks.map((lm) => (
                      <div key={lm.name} className="landmark-chip">
                        <span style={{ fontWeight: 600, color: 'var(--ink-2)' }}>{lm.name}</span>
                        <strong style={{ color: 'var(--brand)', whiteSpace: 'nowrap' }}>{lm.dist}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

</Fold>
              {/* CORPORATE & GOVERNMENT B2B RATE PORTAL (IHG Business Edge / Marriott Corporate Style) */}
              <Fold icon={Briefcase} title="Tarif kantor −15%" sub="Instansi, BUMN, kampus, perusahaan">
<div className="corp-b2b-strip">
                <div style={{ maxWidth: 620 }}>
                  <span className="section-kicker" style={{ color: 'var(--gold-bright)', marginBottom: 4 }}>
                    <Briefcase size={12} style={{ display: 'inline', marginRight: 5, verticalAlign: '-1px' }} />
                    Basko Corporate &amp; Government Desk · Sumatera Barat
                  </span>
                  <h3 style={{ margin: '0 0 6px', fontSize: 20, fontWeight: 800, color: '#fff' }}>
                    Tarif Khusus Instansi Pemerintah, BUMN, Universitas &amp; Korporasi (-15%)
                  </h3>
                  <p style={{ margin: 0, fontSize: 13.5, color: 'rgba(255,255,255,0.78)', lineHeight: 1.6 }}>
                    Dapatkan diskon langsung 15% untuk perjalanan dinas di Padang dengan kode kontrak <strong>CORPSUMBAR</strong>, invoice resmi perusahaan, serta blok kamar &amp; Grand Ballroom 1.200 tamu.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-gold btn-magnetic"
                    onClick={() => {
                      navigator.clipboard?.writeText('CORPSUMBAR').catch(() => {});
                      setCopiedCorpCode(true);
                      setTimeout(() => setCopiedCorpCode(false), 2400);
                    }}
                  >
                    {copiedCorpCode ? 'Kode CORPSUMBAR Tersalin! ✓' : 'Salin Kode CORPSUMBAR (-15%)'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.28)' }}
                    onClick={() =>
                      setInquiryModalState({
                        type: 'corporate_mice',
                        property: 'Grand Basko Hotel — Grand Ballroom'
                      })
                    }
                  >
                    Ajukan Kontrak B2B / MICE
                  </button>
                </div>
              </div>

</Fold>            </div>
          </section>

          <section className="section-tight">
            <div className="container">
              <Fold icon={PartyPopper} title="Restoran dan ballroom" sub="Reservasi meja, pernikahan, rapat">
<div className="lifestyle-grid">
                <div className="editorial-card">
                  <SmartImage src={MEDIA.bajambaDining.primary} fallback={MEDIA.bajambaDining.fallback} alt="Bajamba Restaurant" />
                  <div className="editorial-scrim" />
                  <div className="editorial-body">
                    <span className="section-kicker" style={{ color: 'var(--gold-bright)' }}>All-Day Dining &amp; Nata Spa</span>
                    <h3>Bajamba Restaurant &amp; Wellness</h3>
                    <p>Hidangan Minangkabau, Nusantara, Chinese &amp; Western, sarapan prasmanan 06.00–10.00 WIB, serta kolam renang indoor &amp; outdoor.</p>
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ background: 'rgba(255,255,255,0.12)', color: '#fff', borderColor: 'rgba(255,255,255,0.3)' }}
                      onClick={() =>
                        setInquiryModalState({
                          type: 'corporate_mice',
                          property: 'Grand Basko Hotel — Bajamba Restaurant & Wellness'
                        })
                      }
                    >
                      Reservasi Meja &amp; Dining
                    </button>
                  </div>
                </div>

                <div className="editorial-card">
                  <SmartImage src={MEDIA.grandBallroom.primary} fallback={MEDIA.grandBallroom.fallback} alt="Grand Ballroom" />
                  <div className="editorial-scrim" />
                  <div className="editorial-body">
                    <span className="section-kicker" style={{ color: 'var(--gold-bright)' }}>Weddings &amp; Corporate MICE</span>
                    <h3>Grand Ballroom 1.200 Tamu</h3>
                    <p>Ruang perjamuan megah di Kota Padang untuk pernikahan adat, gala dinner, dan konferensi nasional.</p>
                    <button
                      type="button"
                      className="btn btn-gold"
                      onClick={() =>
                        setInquiryModalState({
                          type: 'ballroom_wedding',
                          property: 'Grand Basko Hotel — Grand Ballroom'
                        })
                      }
                    >
                      Konsultasi &amp; Booking Ballroom
                    </button>
                  </div>
                </div>
              </div>

</Fold>            </div>
          </section>
        </main>
      )}

      {/* ===================================================================== */}
      {/* VIEW 3: PORTAL BASKO MALLS (PROMO & DIREKTORI TENANT)                 */}
      {/* ===================================================================== */}
      {activeView === 'malls' && (
        <main id="top" className="section-tight">
          <div className="container">
            <div className="section-header">
              <div>
                <span className="section-kicker">Basko Retail &amp; Lifestyle Malls</span>
                <h1 className="section-title" style={{ fontSize: 'clamp(30px, 3.8vw, 42px)' }}>
                  Tenant, Denah &amp; <span className="serif">Info Mal</span>
                </h1>
                <p className="section-desc">
                  Cari gerai, lantai, jam buka, dan lokasi Basko City Mall serta Basko Grand Mall Padang.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-outline mall-lease-btn"
                onClick={() =>
                  setInquiryModalState({
                    type: 'mall_leasing',
                    property: `${activeMall.name} — Leasing & Atrium Event`
                  })
                }
              >
                Ajukan Sewa Gerai / Event Atrium
              </button>
            </div>

            <div className="mall-showcase">
              <div className="mall-top-tabs">
                <div className="mall-tab-group" role="tablist">
                  {MALLS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`mall-tab-btn ${activeMallId === m.id ? 'active' : ''}`}
                      onClick={() => {
                        setActiveMallId(m.id);
                        setTenantFloor('ALL');
                        setTenantCategory('ALL');
                        setTenantQuery('');
                        setShowAllTenants(false);
                        const nextPath = m.id === 'basko-grand-mall' ? '/basko-grand-mall' : '/basko-city-mall';
                        if (typeof window !== 'undefined' && window.location.pathname !== nextPath) {
                          window.history.pushState({}, '', nextPath);
                        }
                        syncDocumentSeo(nextPath);
                      }}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', fontSize: 13, color: 'var(--muted)', fontWeight: 600 }}>
                  <span style={{ whiteSpace: 'nowrap' }}><Clock size={14} style={{ display: 'inline', marginRight: 5 }} /> {activeMall.hours}</span>
                  <span style={{ whiteSpace: 'nowrap' }}><Mail size={14} style={{ display: 'inline', marginRight: 5 }} /> {activeMall.email}</span>
                </div>
              </div>

              <div className="mall-hero-grid">
                <div className="mall-photo-card">
                  <SmartImage src={activeMall.image} fallback={activeMall.fallbackImage} alt={activeMall.name} loading="eager" fetchPriority="high" />
                </div>

                <div>
                  <span className="section-kicker">{activeMall.opened}</span>
                  <h2 style={{ margin: '0 0 8px', fontSize: 30, fontWeight: 800, letterSpacing: '-0.025em' }}>
                    {activeMall.name}
                  </h2>
                  <p style={{ margin: '0 0 10px', fontSize: 14, color: 'var(--ink-2)', fontWeight: 600 }}>
                    <MapPin size={14} color="var(--brand)" style={{ display: 'inline', marginRight: 6 }} />
                    {activeMall.address}{' '}
                    <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${activeMall.name} Padang`)}`} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--brand)' }}>Buka peta</a>
                  </p>
                  <p style={{ margin: 0, fontSize: 14.5, color: 'var(--muted)', lineHeight: 1.7 }}>
                    {activeMall.architect}. Destinasi belanja, kuliner, bioskop, dan hiburan keluarga kebanggaan masyarakat Sumatera Barat.
                  </p>

                  <div className="mall-metrics-grid tabular">
                    {activeMall.metrics.map((met) => (
                      <div key={met.label} className="metric-box">
                        <div className="metric-value">{met.value}</div>
                        <div className="metric-label">{met.label}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* INTERACTIVE TENANT DIRECTORY */}
              <div ref={directoryRef} className="directory-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
                  <h3 style={{ margin: 0, fontSize: 21, fontWeight: 800 }}>Cari tenant di {activeMall.name}</h3>
                  <span style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 600 }}>{filteredTenants.length} gerai</span>
                </div>

                <div className="directory-controls">
                  <div className="search-box">
                    <Search size={16} color="var(--muted)" />
                    <input
                      type="text"
                      value={tenantQuery}
                      onChange={(e) => setTenantQuery(e.target.value)}
                      placeholder="Nama tenant, misalnya Uniqlo"
                      aria-label="Cari tenant"
                    />
                  </div>
                  <div className="scroll-pills">
                    {(activeMallId === 'basko-city-mall' ? ['ALL', 'GF', '1F', '2F', 'SB'] : ['ALL', 'GF', '1F', '2F']).map((fl) => (
                      <button key={fl} type="button" className={`pill ${tenantFloor === fl ? 'active' : ''}`} onClick={() => setTenantFloor(fl)}>
                        {fl === 'ALL' ? 'Semua Lantai' : `Lantai ${fl}`}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="scroll-pills" style={{ marginBottom: 22 }}>
                  {mallCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`pill ${tenantCategory === cat ? 'active' : ''}`}
                      style={{ padding: '6px 13px', fontSize: 12 }}
                      onClick={() => setTenantCategory(cat)}
                    >
                      {cat === 'ALL' ? 'Semua Kategori' : cat}
                    </button>
                  ))}
                </div>

                {filteredTenants.length === 0 ? (
                  <div
                    style={{
                      padding: '36px 24px',
                      textAlign: 'center',
                      borderRadius: 18,
                      background: 'var(--mist)',
                      border: '1px solid var(--border)'
                    }}
                  >
                    <p style={{ margin: '0 0 14px', fontSize: 14.5, color: 'var(--ink-2)', fontWeight: 600 }}>
                      Tidak ada gerai yang cocok dengan pencarian di {activeMall.name}.
                    </p>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        setTenantQuery('');
                        setTenantFloor('ALL');
                        setTenantCategory('ALL');
                      }}
                    >
                      Reset Filter Direktori
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="tenant-grid">
                      {visibleTenants.map((tenant) => {
                        const brand = getTenantBrandInfo(tenant.name);
                        return (
                          <div key={tenant.id} className="tenant-card">
                            <div className="tenant-head-row">
                              {brand.logoUrl && (
                                <div className="tenant-card-logo">
                                  <img src={brand.logoUrl} alt={`Logo ${tenant.name}`} loading="lazy" />
                                </div>
                              )}
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div className="tenant-top" style={{ marginBottom: 2 }}>
                                  <span className="tenant-name">{tenant.name}</span>
                                  <span className="tenant-floor">{tenant.floor} · {tenant.unit}</span>
                                </div>
                                <span className="tenant-cat">{tenant.category}</span>
                              </div>
                            </div>
                            {!/^Gerai resmi/i.test(tenant.highlight || '') && <p className="tenant-desc">{tenant.highlight}</p>}
                            {(tenant.isAnchor || brand.websiteUrl) && (
                              <div className="tenant-card-footer">
                                {tenant.isAnchor ? (
                                  <strong style={{ color: 'var(--brand)', fontSize: 12 }}>Tenant utama</strong>
                                ) : (
                                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>Gerai Resmi</span>
                                )}
                                {brand.websiteUrl && (
                                  <a
                                    href={brand.websiteUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="tenant-ext-link"
                                    title={`Buka website resmi ${tenant.name}`}
                                  >
                                    Website <ExternalLink size={11} />
                                  </a>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {!isTenantFiltered && filteredTenants.length > 12 && (
                      <div className="directory-load-more">
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => setShowAllTenants((v) => !v)}
                        >
                          {showAllTenants
                            ? 'Tampilkan lebih sedikit'
                            : `Tampilkan semua ${filteredTenants.length} gerai`}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* PROMO: hanya yang diisi admin */}
              <div className="promo-section-bar" id="promo">
                <h3 style={{ margin: '0 0 16px', fontSize: 22, fontWeight: 800 }}>Promo di {activeMall.name}</h3>
                {(() => {
                  const list = mallPromos.filter((p) => p.mallId === activeMall.id && p.active !== false);
                  if (!list.length) return <p className="empty-note">Belum ada promo yang diumumkan untuk mal ini.</p>;
                  return (
                    <div className="promo-grid">
                      {list.map((pr) => {
                        const claimed = claimedVouchers[pr.id];
                        const brandInfo = getTenantBrandInfo(pr.tenant);
                        const resolvedLogo = pr.logoUrl || brandInfo.logoUrl;
                        const resolvedWebsite = pr.websiteUrl || brandInfo.websiteUrl;
                        const initials = String(pr.tenant || 'B')
                          .split(/\s+/)
                          .filter(Boolean)
                          .slice(0, 2)
                          .map((w) => w[0])
                          .join('')
                          .toUpperCase();
                        return (
                          <div key={pr.id} className="promo-card">
                            <div className="promo-tenant-header">
                              <div className="promo-tenant-logo-box">
                                {resolvedLogo ? (
                                  <img src={resolvedLogo} alt={`Logo ${pr.tenant}`} loading="lazy" />
                                ) : (
                                  <span className="promo-tenant-fallback">{initials}</span>
                                )}
                              </div>
                              <div className="promo-tenant-meta">
                                <div className="promo-tenant-name-row">
                                  <span className="promo-tenant-brand">{pr.tenant}</span>
                                  {(pr.unit || pr.floor) && (
                                    <span className="promo-tenant-unit">
                                      {pr.unit ? `Unit ${pr.unit}` : `Lt. ${pr.floor}`}
                                    </span>
                                  )}
                                </div>
                                {pr.sample ? <span className="sample-tag">CONTOH</span> : <span className="promo-tag" style={{ marginBottom: 0 }}>{pr.tag}</span>}
                              </div>
                            </div>
                            <h4>{pr.title}</h4>
                            <p>{pr.desc}</p>
                            <div className="promo-foot" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span>{pr.period}</span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                {resolvedWebsite && (
                                  <a
                                    href={resolvedWebsite}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="tenant-ext-link"
                                    title={`Kunjungi website resmi ${pr.tenant}`}
                                  >
                                    Website <ExternalLink size={11} />
                                  </a>
                                )}
                                {claimed ? (
                                  <button
                                    type="button"
                                    className="btn btn-gold btn-sm"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(claimed.voucherCode).catch(() => {});
                                      setCopiedVoucherCode(claimed.voucherCode);
                                      setTimeout(() => setCopiedVoucherCode(''), 2000);
                                    }}
                                  >
                                    <Ticket size={12} /> {copiedVoucherCode === claimed.voucherCode ? 'Tersalin!' : claimed.voucherCode}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-outline btn-sm"
                                    disabled={Boolean(claimingPromoId)}
                                    onClick={() => handleClaimMallPromo(pr)}
                                  >
                                    <Ticket size={12} /> {claimingPromoId === pr.id ? 'Mengambil…' : 'Ambil voucher'}
                                  </button>
                                )}
                              </div>
                            </div>
                            {claimError?.promoId === pr.id && <p role="alert" style={{ margin: '8px 0 0', color: 'var(--danger)', fontWeight: 600 }}>{claimError.message}</p>}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* O2O SYNERGY: SHOPPING RECEIPT -> HOTEL POINTS */}
              <div className="receipt-synergy-bar">
                <div style={{ maxWidth: 600 }}>
                  <span className="section-kicker" style={{ color: 'var(--gold-bright)', marginBottom: 4 }}>
                    Poin member
                  </span>
                  <h4 style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 800, color: '#fff' }}>
                    Kumpulkan poin dari struk belanja
                  </h4>
                  <p style={{ margin: 0, fontSize: 13, color: 'rgba(255,255,255,0.78)', lineHeight: 1.55 }}>
                    Belanja minimal Rp 50.000 di tenant {activeMall.name} mendapat 1 poin tiap Rp 10.000. Poin masuk setelah petugas memeriksa struk.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-gold btn-magnetic"
                  onClick={() => setShowReceiptClaim(true)}
                >
                  <Receipt size={15} /> Klaim Poin Struk Belanja <ArrowRight size={14} />
                </button>
              </div>

              {/* INTERACTIVE ARCHITECTURAL MALL FLOOR MAP */}
              <Fold icon={MapIcon} title="Denah lantai" sub="Letak gerai dan fasilitas">
<Suspense fallback={<div style={{ padding: 20, textAlign: 'center', fontSize: 13, color: 'var(--muted)' }}>Memuat peta lantai mall...</div>}>
                <MallFloorMap
                  mallId={activeMall.id}
                  tenants={tenants}
                  onSelectFloorDirectory={(floorCode) => {
                    setTenantFloor(floorCode);
                    setShowAllTenants(true);
                    directoryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  onNavigateView={switchView}
                />
              </Suspense>

</Fold>
              {/* LIVE ATRIUM EVENTS CALENDAR (FIRESTORE + GOOGLE CALENDAR) */}
              {mallAgenda.length > 0 && (
                <div className="lf-mall-events">
                  <div className="lf-title"><h3>Acara di {activeMall.name}</h3><button type="button" className="lf-link" onClick={() => switchView('events')}>Kalender</button></div>
                  <div className="lf-events">{mallAgenda.map((e) => <EventRow key={e.id} event={e} onOpen={openEvent} />)}</div>
                </div>
              )}

              {/* FREE SHUTTLE TRANSPORT: GRAND BASKO HOTEL / BGM <-> BASKO CITY MALL */}
              <div style={{ padding: '0 24px 20px' }}>
                <ShuttleScheduleBar
                  compact
                  highlightOrigin={activeMallId === 'basko-city-mall' ? 'bcm' : 'hotel'}
                  user={user}
                  memberProfile={memberProfile}
                  onBooked={refreshAccount}
                />
              </div>

              {/* SMART 1-TAP WEEKEND DAY-OUT PLANNER + CINEMA XXI QUICK ACCESS */}
              <Fold icon={Route} title="Rencana sehari" sub="Pilihan jalan akhir pekan">
<WeekendPlanner onNavigateView={switchView} />

</Fold>
            </div>
          </div>
        </main>
      )}

      {/* ===================================================================== */}
      {/* VIEW 4: PORTAL BPC PADANG — PADEL INDOOR FULL AC                      */}
      {/* ===================================================================== */}
      {activeView === 'padel' && (
        <main id="top" className="section-tight">
          <div className="container">
            <div className="section-header">
              <div>
                <span className="section-kicker">Basko Sports &amp; Lifestyle Club</span>
                <h1 className="section-title" style={{ fontSize: 'clamp(28px, 3.6vw, 40px)' }}>
                  BPC Padang · <span className="serif">Padel Indoor Full AC</span>
                </h1>
                <p className="section-desc">
                  Dua lapangan padel indoor ber-AC di Lt. 4 Grand Basko.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-gold btn-lg btn-magnetic" onClick={() => setShowPadelBooking(true)}>
                  Booking Slot Online <ArrowRight size={16} />
                </button>
                <a href={BPC_PADEL.bookingUrl} target="_blank" rel="noopener noreferrer" className="btn btn-outline">
                  AYO <ExternalLink size={14} />
                </a>
              </div>
            </div>

            <div className="padel-showcase">
              <div className="padel-left-col">
                <div className="padel-media">
                  <SmartImage src={BPC_PADEL.image} fallback={BPC_PADEL.fallbackImage} alt={BPC_PADEL.name} loading="eager" fetchPriority="high" />
                </div>

                <div className="padel-quick-bar">
                  <span className="section-kicker" style={{ color: 'var(--gold-bright)', marginBottom: 0 }}>
                    Benefit Member Basko Privilege
                  </span>
                  <h4>Hemat 10% tarif lapangan</h4>
                  <p>
                    Potongan otomatis untuk anggota aktif. Bayar di BPC Padel saat datang.
                  </p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                    <button type="button" className="btn btn-gold btn-sm" onClick={() => setMembershipModalTab('card')}>
                      {memberProfile?.active ? 'Kartu Member Saya' : 'Daftar Member Gratis'}
                    </button>
                    <a href="tel:+6282285134179" className="btn btn-outline btn-sm" style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.22)' }}>
                      <Phone size={13} /> {BPC_PADEL.phone}
                    </a>
                  </div>
                </div>
              </div>

              <div className="padel-content">
                <div>
                  <span className="section-kicker">{BPC_PADEL.hours}</span>
                  <h2 style={{ margin: '0 0 8px', fontSize: 28, fontWeight: 800, letterSpacing: '-0.025em' }}>
                    {BPC_PADEL.name}
                  </h2>
                  <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-2)', fontWeight: 500 }}>
                    <MapPin size={14} color="var(--brand)" style={{ display: 'inline', marginRight: 6 }} />
                    {BPC_PADEL.location}
                  </p>
                </div>

                <div className="mall-metrics-grid tabular" style={{ marginTop: 0 }}>
                  {BPC_PADEL.metrics.map((m) => (
                    <div key={m.label} className="metric-box">
                      <div className="metric-value">{m.value}</div>
                      <div className="metric-label">{m.label}</div>
                    </div>
                  ))}
                </div>

                <div>
                  <h3 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 800 }}>Tarif &amp; Sesi Main (Court BPC 1 &amp; BPC 2)</h3>
                  <div className="padel-session-grid">
                    {BPC_PADEL.sessions.map((s) => (
                      <div key={s.id} className="padel-session-row">
                        <div>
                          <strong style={{ fontSize: 14, display: 'block' }}>{s.label} · {s.time}</strong>
                          <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>{s.note}</span>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <strong className="tabular" style={{ fontSize: 15.5, color: 'var(--brand)' }}>
                            {formatIDR(s.price)}
                          </strong>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 'auto' }}>
                  <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={() => setShowPadelBooking(true)}>
                    Pilih Jam &amp; Booking Court <ArrowRight size={15} />
                  </button>
                  <button type="button" className="btn btn-outline" onClick={() => switchView('hospitality', { propertyId: 'grand-basko-hotel' })}>
                    Lihat kamar hotel
                  </button>
                </div>
              </div>
            </div>

            <div style={{ marginTop: 20 }}>
              <ShuttleScheduleBar
                compact
                highlightOrigin="hotel"
                user={user}
                memberProfile={memberProfile}
                onBooked={refreshAccount}
              />
            </div>

            <Fold icon={Users} title="Cari teman main" sub="Gabung atau buat ajakan">
<PadelOpenPlayBoard
              user={user}
              memberProfile={memberProfile}
            />

</Fold>
            <div className="lf-gap">
              <span className="section-kicker fold-hide">Promo &amp; Program Klub</span>
              <h3 className="fold-hide" style={{ margin: '0 0 18px', fontSize: 22, fontWeight: 800 }}>Program BPC Padang</h3>
              <Fold icon={Sparkles} title="Program klub" sub="Kelas, komunitas, dan promo">
<div className="promo-grid-3">
                {BPC_PADEL.promos.map((pr) => (
                  <div key={pr.title} className="promo-card">
                    <span className="promo-tag">{pr.tag}</span>
                    <h4>{pr.title}</h4>
                    <p>{pr.desc}</p>
                    <div className="promo-foot"><span>{pr.validity}</span></div>
                  </div>
                ))}
              </div>

</Fold>            </div>
          </div>
        </main>
      )}

      {/* ===================================================================== */}
      {/* VIEW 5: PORTAL PARIWISATA SUMATERA BARAT                              */}
      {/* ===================================================================== */}
      {activeView === 'tourism' && (
        <main id="top" className="section-tight">
          <div className="container">
            <div className="section-header">
              <div>
                <span className="section-kicker">{SUMBAR_TOURISM.eyebrow}</span>
                <h1 className="section-title" style={{ fontSize: 'clamp(28px, 3.6vw, 40px)' }}>
                  Gerbang Wisata <span className="serif">Sumatera Barat</span>
                </h1>
                <p className="section-desc">{SUMBAR_TOURISM.desc}</p>
              </div>
              <button
                type="button"
                className="btn btn-gold btn-lg"
                onClick={() => switchView('hospitality', { propertyId: 'grand-basko-hotel' })}
              >
                Booking Hotel Basecamp <ArrowRight size={16} />
              </button>
            </div>

            <div className="kpi-strip tabular" style={{ marginTop: 0, marginBottom: 32 }}>
              {SUMBAR_TOURISM.metrics.map((m) => (
                <div key={m.label} className="kpi-item">
                  <div className="kpi-value">{m.value}</div>
                  <div className="kpi-label">{m.label}</div>
                </div>
              ))}
            </div>

            <div className="unit-pair-header">
              <span className="unit-pair-label">6 Destinasi Ikonik Ranah Minang</span>
            </div>

            <div className="tourism-grid">
              {SUMBAR_TOURISM.destinations.map((dest) => (
                <article
                  key={dest.id}
                  className={`tourism-card ${openDest === dest.id ? 'open' : ''}`}
                  role="button"
                  tabIndex={0}
                  aria-expanded={openDest === dest.id}
                  onClick={() => setOpenDest((id) => (id === dest.id ? '' : dest.id))}
                  onKeyDown={(e) => { if (e.key === 'Enter') setOpenDest((id) => (id === dest.id ? '' : dest.id)); }}
                >
                  <div className="tourism-media">
                    <SmartImage src={dest.image} fallback={MEDIA.sumbarHeritage.primary} alt={dest.name} loading="eager" />
                    <div className="tourism-hover-tip">
                      <span className="unit-hover-hint">Tips Concierge Basko</span>
                      <p>{dest.desc}</p>
                      <p style={{ color: 'var(--gold-bright)', fontWeight: 700 }}>{dest.baskoTip}</p>
                    </div>
                  </div>
                  <div className="tourism-body">
                    <div className="unit-box-meta">
                      <span>{dest.category} · {dest.region}</span>
                      <span className="unit-box-pill">{dest.distance}</span>
                    </div>
                    <h3 style={{ margin: '2px 0 0', fontSize: 19, fontWeight: 800, color: 'var(--ink)' }}>{dest.name}</h3>
                    <div style={{ fontSize: 12.5, color: 'var(--muted)', fontWeight: 600 }}>{dest.badge}</div>
                  </div>
                </article>
              ))}
            </div>

            <div style={{ marginTop: 40 }}>
              <div className="section-header" style={{ marginBottom: 22 }}>
                <div>
                  <span className="section-kicker">Sinergi Stay &amp; Explore · 3H2M</span>
                  <h2 className="section-title" style={{ fontSize: 'clamp(24px, 3vw, 32px)' }}>
                    Itinerary Wisata <span className="serif">Bersama Basko Group</span>
                  </h2>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() =>
                    setInquiryModalState({
                      type: 'corporate_mice',
                      property: 'Grand Basko Hotel — Grand Ballroom'
                    })
                  }
                >
                  Konsultasi Rombongan / Concierge
                </button>
              </div>

              <Fold icon={Route} title="Rencana 3 hari 2 malam" sub="Contoh perjalanan dari hotel">
<div className="itinerary-grid">
                {SUMBAR_TOURISM.itinerary.map((step) => (
                  <div key={step.day} className="itinerary-card">
                    <span className="promo-tag">{step.day}</span>
                    <h4 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>{step.title}</h4>
                    <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.6 }}>{step.desc}</p>
                  </div>
                ))}
              </div>

</Fold>            </div>
          </div>
        </main>
      )}

      {activeView === 'synergy' && (
        <Suspense fallback={<div className="lf-page">Memuat…</div>}>
          <SynergyView
            rooms={rooms}
            memberProfile={memberProfile}
            onCard={() => setMembershipModalTab('card')}
            onOpen={{
              hotel: () => switchView('hospitality', { propertyId: 'grand-basko-hotel' }),
              cityMall: () => switchView('malls', { mallId: 'basko-city-mall' }),
              grandMall: () => switchView('malls', { mallId: 'basko-grand-mall' }),
              padel: () => switchView('padel'),
              shuttle: () => {
                switchView('group');
                setTimeout(openShuttle, 150);
              },
              resort: () => switchView('hospitality', { propertyId: RESORT_ID })
            }}
          />
        </Suspense>
      )}

      {activeView === 'events' && (
        <Suspense fallback={<div className="lf-page">Memuat kalender…</div>}>
          <EventsView
            events={mallEvents}
            rooms={rooms}
            registrations={account.eventRegistrations || []}
            user={user}
            memberProfile={memberProfile}
            onBookRoom={bookRoomForEvent}
            onBookPadel={(date) => setShowPadelBooking(date)}
            onRefresh={() => Promise.all([refreshAccount(), refreshMallEvents()])}
          />
        </Suspense>
      )}

      {/* ===================================================================== */}
      {/* VIEW 6: DASHBOARD OPERASIONAL & BACKEND (`/admin`)                    */}
      {/* ===================================================================== */}
      {activeView === 'admin' && (
        <Suspense fallback={<div style={{ padding: 60, textAlign: 'center', fontSize: 14, color: 'var(--muted)' }}>Memuat Dashboard Operasional Basko Lifestyle...</div>}>
          <AdminDashboard
            user={user}
            onBackHome={() => switchView('group')}
            onMallPromosUpdated={refreshMallPromos}
            onMallEventsUpdated={refreshMallEvents}
            onCatalogUpdated={() => {
              fetch('/api/catalog')
                .then((r) => (r.ok ? r.json() : null))
                .then((d) => {
                  if (Array.isArray(d?.rooms) && d.rooms.length) setRooms(d.rooms);
                })
                .catch(() => {});
            }}
          />
        </Suspense>
      )}

      {/* FOOTER */}
      <footer className="footer">
        <div className="container">
          <div className="footer-grid">
            <div>
              <div className="brand-lockup" style={{ marginBottom: 14 }}>
                <img src="/images/basko-logo.png" alt="" className="brand-logo" width="40" height="40" />
                <div className="brand-text">
                  <span className="brand-name" style={{ color: '#fff' }}>BASKO LIFESTYLE</span>
                  <span className="brand-sub" style={{ color: 'rgba(255,255,255,0.55)' }}>Basko Group · Sumatera Barat</span>
                </div>
              </div>
              <p style={{ fontSize: 13.5, lineHeight: 1.7, maxWidth: 340, margin: 0 }}>
                Basko Group di Kota Padang: hotel bintang lima, dua mal, padel indoor Full AC, dan gerbang pariwisata Sumatera Barat.
              </p>
            </div>

            <div>
              <h5>Hospitality &amp; Sports</h5>
              <ul>
                <li><a href="/grand-basko-hotel" onClick={(e) => { e.preventDefault(); switchView('hospitality', { propertyId: 'grand-basko-hotel' }); }}>Grand Basko Hotel Padang</a></li>
                <li><a href="/basko-city-resort" onClick={(e) => { e.preventDefault(); switchView('hospitality', { propertyId: 'basko-city-resort' }); }}>Basko Resort (2027)</a></li>
                <li><a href="/padel-padang" onClick={(e) => { e.preventDefault(); switchView('padel'); }}>BPC Padang — Padel Full AC</a></li>
              </ul>
            </div>

            <div>
              <h5>Malls, Wisata &amp; Member</h5>
              <ul>
                <li><a href="/basko-city-mall" onClick={(e) => { e.preventDefault(); switchView('malls', { mallId: 'basko-city-mall' }); }}>Basko City Mall</a></li>
                <li><a href="/basko-grand-mall" onClick={(e) => { e.preventDefault(); switchView('malls', { mallId: 'basko-grand-mall' }); }}>Basko Grand Mall</a></li>
                <li><a href="/event-padang" onClick={(e) => { e.preventDefault(); switchView('events'); }}>Kalender Event</a></li>
                <li><a href="/sinergi-basko" onClick={(e) => { e.preventDefault(); switchView('synergy'); }}>Satu Kartu, Semua Basko</a></li>
                <li><a href="/wisata-sumatera-barat" onClick={(e) => { e.preventDefault(); switchView('tourism'); }}>Pariwisata Sumatera Barat</a></li>
                <li><a href="/basko-privilege" onClick={(e) => { e.preventDefault(); setMembershipModalTab('card'); }}>Daftar Member Basko Privilege</a></li>
              </ul>
            </div>

            <div>
              <h5>Kontak Resmi Padang</h5>
              <ul>
                <li>Grand Basko Hotel: (0751) 448-8888</li>
                <li>BPC Padel Padang: 0822-8513-4179</li>
                <li>Basko Grand Mall: 0811-7084-100</li>
                <li>Basko City Mall: info@baskocitymall.com</li>
              </ul>
            </div>
          </div>

          <div className="footer-bottom">
            <span>© 2026 Basko Lifestyle · PT Basko Minang Plaza (Basko Group). Seluruh hak cipta dilindungi.</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <span>Padang, Sumatera Barat, Indonesia</span>
            </span>
          </div>
        </div>
      </footer>

      {/* MODALS (CODE-SPLIT LAZY CHUNKS) */}
      <Suspense fallback={null}>
        {bookingRoom && (
          <BookingModal
            room={bookingRoom.room}
            initialRatePlan={bookingRoom.ratePlan}
            searchParams={searchParams}
            remainingUnits={availabilityMap[bookingRoom.room.id]?.remainingUnits}
            user={user}
            memberProfile={memberProfile}
            onClose={() => {
              const { padelDay } = bookingRoom;
              setBookingRoom(null);
              if (padelDay && roomBooked.current) setShowPadelBooking(padelDay);
            }}
            onOpenMembership={() => setMembershipModalTab('card')}
            onOpenBookings={() => { setBookingRoom(null); setShowMyBookings(true); }}
            onUpdateSearchParams={(patch) => setSearchParams((p) => ({ ...p, ...patch }))}
            onBookingChanged={(booked) => { if (typeof booked === 'boolean') roomBooked.current = booked; refreshAvailability(); refreshAccount(); }}
          />
        )}

        {showPadelBooking && (
          <PadelBookingModal
            initialDate={typeof showPadelBooking === 'string' ? showPadelBooking : ''}
            user={user}
            memberProfile={memberProfile}
            onBooked={refreshAccount}
            onOpenMembership={() => setMembershipModalTab('card')}
            onClose={() => setShowPadelBooking(false)}
          />
        )}

        {showMyBookings && (
          <MyBookingsModal
            user={user}
            account={account}
            loadError={accountError}
            onRefresh={() => { refreshAccount(); refreshAvailability(); refreshMallEvents(); }}
            onClose={() => setShowMyBookings(false)}
          />
        )}

        {inquiryModalState && (
          <InquiryModal
            defaultType={inquiryModalState.type}
            defaultProperty={inquiryModalState.property}
            user={user}
            onClose={() => setInquiryModalState(null)}
          />
        )}

        {membershipModalTab && (
          <MembershipModal
            user={user}
            initialTab={membershipModalTab}
            rooms={rooms}
            onOpenReceipt={() => { setMembershipModalTab(null); setShowReceiptClaim(true); }}
            memberProfile={memberProfile}
            onSaveProfile={handleSaveMemberProfile}
            onRedeemed={(member) => { handleSaveMemberProfile(member); refreshAccount(); }}
            onClose={() => {
              setMembershipModalTab(null);
              if (typeof window !== 'undefined' && window.location.pathname === '/basko-privilege') {
                window.history.replaceState({}, '', '/');
                syncDocumentSeo('/');
              }
            }}
          />
        )}

        {showReceiptClaim && (
          <ReceiptClaimModal
            user={user}
            defaultMallId={activeMallId}
            memberProfile={memberProfile}
            tenants={tenants}
            onOpenMembership={() => { setShowReceiptClaim(false); setMembershipModalTab('card'); }}
            onClose={() => setShowReceiptClaim(false)}
          />
        )}
      </Suspense>

      {activeView !== 'admin' && (
        <BottomNav activeView={activeView} count={activeBookingsCount} onView={(v) => switchView(v)} onOrders={() => setShowMyBookings(true)} onMember={() => setMembershipModalTab('card')} />
      )}
      {activeView !== 'admin' && (
        <FloatingConcierge
          open={helpOpen}
          setOpen={setHelpOpen}
          onNavigateView={switchView}
          onOpenReceiptClaim={() => setShowReceiptClaim(true)}
          onOpenMembership={() => setMembershipModalTab('card')}
        />
      )}
    </div>
  );
}

