import React, { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, getDocs, onSnapshot, query, where, orderBy } from 'firebase/firestore';
import {
  MapPin,
  Calendar,
  Users,
  Search,
  Star,
  Check,
  Building2,
  ShoppingBag,
  BedDouble,
  Maximize2,
  Eye,
  Clock,
  Phone,
  Mail,
  ChevronDown,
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
  Megaphone,
  Receipt,
  Briefcase
} from 'lucide-react';
import {
  auth,
  db,
  OperationType,
  handleFirestoreError,
  signInWithGoogle,
  signOutUser
} from './firebase.js';
import {
  MEDIA,
  MALLS,
  BPC_PADEL,
  HOTEL_POLICIES,
  SEED_ROOMS,
  SEED_TENANTS,
  SEED_MALL_PROMOS,
  SEED_MALL_EVENTS,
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
import { apiFetch } from './lib/api.js';
import SmartImage from './components/SmartImage.jsx';
import FloatingConcierge from './components/FloatingConcierge.jsx';
import WeekendPlanner from './components/WeekendPlanner.jsx';
import AtriumEventsStrip from './components/AtriumEventsStrip.jsx';
import ShuttleScheduleBar from './components/ShuttleScheduleBar.jsx';
import PadelOpenPlayBoard from './components/PadelOpenPlayBoard.jsx';
import RoomCompareDrawer from './components/RoomCompareDrawer.jsx';

const BookingModal = lazy(() => import('./components/BookingModal.jsx'));
const MyBookingsModal = lazy(() => import('./components/MyBookingsModal.jsx'));
const InquiryModal = lazy(() => import('./components/InquiryModal.jsx'));
const MembershipModal = lazy(() => import('./components/MembershipModal.jsx'));
const PadelBookingModal = lazy(() => import('./components/PadelBookingModal.jsx'));
const AdminDashboard = lazy(() => import('./components/AdminDashboard.jsx'));
const MallFloorMap = lazy(() => import('./components/MallFloorMap.jsx'));
const ReceiptClaimModal = lazy(() => import('./components/ReceiptClaimModal.jsx'));

function formatIDR(num) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(num || 0);
}

function getDefaultDate(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return getDefaultDate(days);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function calcNights(checkIn, checkOut) {
  const start = new Date(checkIn);
  const end = new Date(checkOut);
  const diff = Math.round((end - start) / (1000 * 60 * 60 * 24));
  return Number.isFinite(diff) && diff > 0 ? diff : 1;
}

const SYNERGY_PROGRAMS = [
  {
    id: 'stay_shop',
    num: '01 · STAY + SHOP',
    tabTitle: 'Hotel & Mall',
    tabSub: 'Akses 45 m & voucher belanja',
    kicker: 'Hospitality × Retail',
    headline: 'Menginap, Belanja & Nonton dalam Satu Kawasan.',
    desc: 'Grand Basko Hotel menyatu langsung dengan Basko Grand Mall, sementara Basko City Resort hadir di Lt. 3 & 4 Basko City Mall.',
    points: [
      'Paket Stay & Shop termasuk sarapan Bajamba & voucher belanja mall.',
      'Akses langsung ke Uniqlo, Cinema XXI The Premiere & 83 tenant.',
      'Member Basko Privilege dapat diskon s.d. 15% di resto & tenant mall.'
    ],
    ctaLabel: 'Buka Portal Hotel & Resort',
    targetView: 'hospitality',
    image: MEDIA.baskoCityMallAlt.primary
  },
  {
    id: 'stay_play',
    num: '02 · STAY + PLAY',
    tabTitle: 'Hotel & Padel',
    tabSub: 'Padel Full AC Lt. 4 & Free Gym',
    kicker: 'Hospitality × Sports Club',
    headline: 'Dari Kamar Bintang 5 Langsung ke Court Padel Full AC.',
    desc: 'BPC Padang hadir di Lantai 4 Grand Basko Hotel & Mall — lapangan padel indoor Full AC pertama di atas hotel & mall di Padang.',
    points: [
      'Rating 5.0 di AYO dengan 2 court karpet sintetis premium Full AC.',
      'Tarif promo mulai Rp 280.000/sesi + termasuk 2 dus air & akses gym.',
      'Relaksasi langsung usai main di kolam renang hotel & Nata Spa (-20% member).'
    ],
    ctaLabel: 'Buka Portal BPC Padel',
    targetView: 'padel',
    image: MEDIA.bpcPadelAlt.primary
  },
  {
    id: 'stay_explore',
    num: '03 · STAY + EXPLORE',
    tabTitle: 'Wisata Sumbar',
    tabSub: 'Mandeh, Pagaruyung & Harau',
    kicker: 'Gerbang Pariwisata Sumatera Barat',
    headline: 'Basecamp Terbaik Menjelajahi Keindahan Ranah Minang.',
    desc: 'Hanya 30 menit dari Bandara Minangkabau, hotel & mall Basko Group menjadi titik awal ternyaman menuju ikon wisata Sumatera Barat.',
    points: [
      '9 menit ke Pantai Padang & Kota Tua, 15 menit ke Dermaga Mentawai.',
      'Day-trip nyaman ke Kawasan Bahari Mandeh, Istano Pagaruyung & Lembah Harau.',
      'Layanan concierge, transport bandara & diskon 10% member untuk paket wisata.'
    ],
    ctaLabel: 'Eksplor Pariwisata Sumbar',
    targetView: 'tourism',
    image: MEDIA.sumbarMandeh.primary
  },
  {
    id: 'mice_group',
    num: '04 · MICE + EVENT',
    tabTitle: 'Ballroom & MICE',
    tabSub: 'Kapasitas hingga 1.200 tamu',
    kicker: 'Corporate × Wedding × Leasing',
    headline: 'Satu Pintu Ballroom 1.200 Tamu, Kamar & Atrium Event.',
    desc: 'Satu tim terpadu untuk konferensi nasional, pernikahan megah, pameran atrium mall, hingga gathering korporasi.',
    points: [
      'Grand Ballroom 1.200 tamu lengkap dengan blok kamar Grand Basko Hotel.',
      'Jamuan kuliner Minangkabau & internasional oleh tim Bajamba Restaurant.',
      'Bisa dipadukan dengan corporate padel BPC Lt. 4 & wisata Sumatera Barat.'
    ],
    ctaLabel: 'Ajukan Proposal Acara / Leasing',
    targetView: 'inquiry',
    image: MEDIA.grandBallroom.primary
  }
];

export default function App() {
  const initialRoutePath = typeof window !== 'undefined' ? normalizePathname(window.location.pathname) : '/';
  const initialRoute = SEO_ROUTES[initialRoutePath] || SEO_ROUTES['/'];

  const [user, setUser] = useState(null);
  const [rooms, setRooms] = useState(SEED_ROOMS);
  const [tenants, setTenants] = useState(SEED_TENANTS);
  const [mallPromos, setMallPromos] = useState(SEED_MALL_PROMOS);
  const [mallEvents, setMallEvents] = useState(SEED_MALL_EVENTS);
  const [copiedCorpCode, setCopiedCorpCode] = useState(false);
  const [showReceiptClaim, setShowReceiptClaim] = useState(false);
  const directoryRef = useRef(null);
  const [bookings, setBookings] = useState([]);
  const [inquiries, setInquiries] = useState([]);

  // Primary Portal View synced with clean SEO URLs: 'group' | 'hospitality' | 'malls' | 'padel' | 'tourism'
  const [activeView, setActiveView] = useState(initialRoute.view || 'group');
  const [activeSynergyId, setActiveSynergyId] = useState('stay_shop');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Basko Privilege Membership State
  const [membershipModalTab, setMembershipModalTab] = useState(initialRoute.openMembership ? 'card' : null);
  const [memberProfile, setMemberProfile] = useState(() => {
    try {
      const raw = localStorage.getItem('basko_privilege_profile');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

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

  // Real-time Firestore room availability map { [roomId]: { remainingUnits, bookedUnits, totalUnits, available } }
  const [availabilityMap, setAvailabilityMap] = useState({});
  const [availabilityLoading, setAvailabilityLoading] = useState(false);

  // Modals
  const [bookingRoom, setBookingRoom] = useState(null);
  const [showMyBookings, setShowMyBookings] = useState(false);
  const [showPadelBooking, setShowPadelBooking] = useState(false);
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

  const handleSaveMemberProfile = useCallback((profile) => {
    setMemberProfile(profile);
    try {
      if (profile) {
        localStorage.setItem('basko_privilege_profile', JSON.stringify(profile));
      } else {
        localStorage.removeItem('basko_privilege_profile');
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const refreshAvailability = useCallback(async (checkInArg, checkOutArg, propArg) => {
    const ci = checkInArg || searchParams.checkIn;
    const co = checkOutArg || searchParams.checkOut;
    const pid = propArg || searchParams.propertyId || 'all';
    if (!ci || !co || co <= ci) return;
    setAvailabilityLoading(true);
    try {
      const params = new URLSearchParams({ checkIn: ci, checkOut: co, propertyId: pid });
      const data = await apiFetch(`/api/availability?${params.toString()}`);
      const list = Array.isArray(data?.availability) ? data.availability : Array.isArray(data?.rooms) ? data.rooms : [];
      if (list.length) {
        const nextMap = {};
        for (const r of list) {
          nextMap[r.roomId] = r;
        }
        setAvailabilityMap(nextMap);
      }
    } catch (err) {
      console.warn('Availability fetch fallback:', err?.message || err);
    } finally {
      setAvailabilityLoading(false);
    }
  }, [searchParams.checkIn, searchParams.checkOut, searchParams.propertyId]);

  useEffect(() => {
    if (activeView === 'hospitality') {
      refreshAvailability();
    }
  }, [activeView, refreshAvailability]);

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
    }
    syncDocumentSeo(targetPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const refreshMallPromos = useCallback(async () => {
    try {
      const resp = await fetch('/api/mall-promos');
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data?.promos) && data.promos.length) {
          setMallPromos(data.promos);
        }
      }
    } catch {
      // Keep SEED_MALL_PROMOS fallback
    }
  }, []);

  const refreshMallEvents = useCallback(async () => {
    try {
      const resp = await fetch('/api/mall-events');
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data?.events) && data.events.length) {
          setMallEvents(data.events);
        }
      }
    } catch {
      // Keep SEED_MALL_EVENTS fallback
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
        const resp = await fetch('/api/catalog');
        if (resp.ok) {
          const data = await resp.json();
          if (active && Array.isArray(data.rooms) && data.rooms.length) setRooms(data.rooms);
          if (active && Array.isArray(data.tenants) && data.tenants.length) setTenants(data.tenants);
          return;
        }
      } catch {
        // Fallback to direct Firestore public catalog read
      }
      try {
        const [roomsSnap, tenantsSnap] = await Promise.all([
          getDocs(query(collection(db, 'rooms'), orderBy('sortOrder', 'asc'))),
          getDocs(collection(db, 'tenants'))
        ]);
        if (!active) return;
        if (!roomsSnap.empty) setRooms(roomsSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        if (!tenantsSnap.empty) setTenants(tenantsSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
      } catch (err) {
        console.warn('Catalog read fallback:', err?.message || err);
      }
    }
    loadCatalog();
    return () => {
      active = false;
    };
  }, []);

  // Mall O2O Claimed Promo Vouchers map { [title]: voucherDoc }
  const [claimedVouchers, setClaimedVouchers] = useState({});
  const [claimingPromoTitle, setClaimingPromoTitle] = useState('');
  const [copiedVoucherCode, setCopiedVoucherCode] = useState('');

  async function handleClaimMallPromo(mall, promo) {
    setClaimingPromoTitle(promo.title);
    try {
      let currentUser = auth.currentUser;
      if (!currentUser) {
        currentUser = await signInWithGoogle();
        if (!currentUser) return;
      }
      const res = await apiFetch('/api/vouchers/claim', {
        method: 'POST',
        requireAuth: true,
        body: {
          mallId: mall.id,
          mallName: mall.name,
          title: promo.title,
          tenant: promo.tenant,
          period: promo.period
        }
      });
      if (res?.voucher) {
        setClaimedVouchers((prev) => ({ ...prev, [`${mall.id}::${promo.title}`]: res.voucher }));
      }
    } catch {
      setMembershipModalTab('card');
    } finally {
      setClaimingPromoTitle('');
    }
  }

  useEffect(() => {
    let unsubBookings = null;
    let unsubInquiries = null;

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      unsubBookings?.();
      unsubInquiries?.();
      unsubBookings = null;
      unsubInquiries = null;

      if (!currentUser) {
        setBookings([]);
        setInquiries([]);
        setClaimedVouchers({});
        return;
      }

      // Sync persistent Basko Privilege profile & Mall Vouchers from Firestore backend
      apiFetch('/api/membership/me', { requireAuth: true })
        .then((res) => {
          if (res?.member) handleSaveMemberProfile(res.member);
        })
        .catch(() => {});

      apiFetch('/api/vouchers/mine', { requireAuth: true })
        .then((res) => {
          const map = {};
          for (const v of res?.vouchers || []) {
            map[`${v.mallId}::${v.title}`] = v;
          }
          setClaimedVouchers(map);
        })
        .catch(() => {});

      unsubBookings = onSnapshot(
        query(collection(db, 'bookings'), where('ownerId', '==', currentUser.uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
          setBookings(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'bookings')
      );

      unsubInquiries = onSnapshot(
        query(collection(db, 'inquiries'), where('ownerId', '==', currentUser.uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
          setInquiries(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'inquiries')
      );
    });

    return () => {
      unsubAuth();
      unsubBookings?.();
      unsubInquiries?.();
    };
  }, [handleSaveMemberProfile]);

  const filteredRooms = useMemo(() => {
    let list = rooms.filter((r) => searchParams.propertyId === 'all' || r.propertyId === searchParams.propertyId);
    if (roomSort === 'price_asc') list = [...list].sort((a, b) => a.basePrice - b.basePrice);
    else if (roomSort === 'price_desc') list = [...list].sort((a, b) => b.basePrice - a.basePrice);
    else if (roomSort === 'size_desc') list = [...list].sort((a, b) => b.sizeSqm - a.sizeSqm);
    return list;
  }, [rooms, searchParams.propertyId, roomSort]);

  const activeMall = MALLS.find((m) => m.id === activeMallId) || MALLS[0];
  const activeSynergy = SYNERGY_PROGRAMS.find((s) => s.id === activeSynergyId) || SYNERGY_PROGRAMS[0];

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

  function handleSearchSubmit(e) {
    e.preventDefault();
    setGuestMenuOpen(false);
    refreshAvailability();
    roomListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function getRoomSelectedRate(roomId) {
    return selectedRatesByRoom[roomId] || searchParams.ratePreference || 'breakfast';
  }

  function getRoomRatePrice(room, rateKey) {
    if (rateKey === 'member_rate') return room.memberPrice;
    if (rateKey === 'breakfast') return room.breakfastPrice;
    if (rateKey === 'stay_shop') return room.stayShopPrice;
    return room.basePrice;
  }

  async function handleQuickSignIn() {
    try {
      await signInWithGoogle();
    } catch {
      setShowMyBookings(true);
    }
  }

  const activeBookingsCount = bookings.filter((b) => b.status === 'confirmed').length;

  return (
    <div>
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
            <div className="brand-monogram">B</div>
            <div className="brand-text">
              <span className="brand-name">BASKO PADANG</span>
              <span className="brand-sub">Basko Group · Sumatera Barat</span>
            </div>
          </a>

          <nav className="unit-nav" aria-label="Destinasi Basko Padang">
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
              Pariwisata Sumbar
            </a>
          </nav>

          <div className="nav-actions">
            <button
              type="button"
              id="my-bookings-btn"
              className="btn btn-outline btn-sm"
              onClick={() => setShowMyBookings(true)}
            >
              <Ticket size={14} />
              Pesanan Saya
              {activeBookingsCount > 0 && <span className="badge-count">{activeBookingsCount}</span>}
            </button>

            {user ? (
              <button
                type="button"
                id="header-signout-btn"
                className="btn btn-gold btn-sm"
                onClick={() => setMembershipModalTab('card')}
                title={user.email}
              >
                <Award size={14} /> Kartu Member
              </button>
            ) : (
              <button
                type="button"
                id="header-signin-btn"
                className="btn btn-night btn-sm"
                onClick={() => setMembershipModalTab('card')}
              >
                Member
              </button>
            )}

            <button
              type="button"
              id="header-admin-btn"
              className={`btn btn-sm ${activeView === 'admin' ? 'btn-gold' : 'btn-outline'}`}
              onClick={() => switchView('admin', { route: '/admin' })}
              title="Dashboard Admin & Backend Basko Padang (Hotel, Padel, Member Card, Mall CMS)"
            >
              <ShieldCheck size={14} /> Admin
            </button>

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
          <div style={{ padding: '14px 20px 20px', borderTop: '1px solid var(--border)', background: '#fff', display: 'grid', gap: 10 }}>
            <button type="button" className="btn btn-outline" onClick={() => switchView('group')}>Beranda Basko Padang</button>
            <button type="button" className="btn btn-outline" onClick={() => switchView('hospitality')}>Hotel &amp; Resort Padang (Booking)</button>
            <button type="button" className="btn btn-outline" onClick={() => switchView('malls', { mallId: 'basko-city-mall' })}>Basko City Mall &amp; Grand Mall</button>
            <button type="button" className="btn btn-outline" onClick={() => switchView('padel')}>BPC Padel Padang (Lt. 4 Full AC)</button>
            <button type="button" className="btn btn-outline" onClick={() => switchView('tourism')}>Pariwisata Sumatera Barat</button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setMobileMenuOpen(false);
                switchView('admin', { route: '/admin' });
              }}
            >
              <ShieldCheck size={15} /> Dashboard Admin &amp; Backend (8 Tab)
            </button>
            <button
              type="button"
              className="btn btn-crimson"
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
      {activeView !== 'group' && (
        <div className="subportal-bar">
          <div className="container subportal-bar-inner">
            <button type="button" className="back-link" onClick={() => switchView('group')}>
              <ArrowLeft size={14} /> Kembali ke Beranda Basko Padang
            </button>
            <span>
              Destinasi:{' '}
              <strong style={{ color: 'var(--ink)' }}>
                {activeView === 'hospitality'
                  ? 'Grand Basko Hotel & Basko City Resort Padang'
                  : activeView === 'malls'
                  ? 'Basko City Mall & Basko Grand Mall Padang'
                  : activeView === 'padel'
                  ? 'BPC Padang — Padel Indoor Full AC'
                  : activeView === 'admin'
                  ? 'Dashboard Operasional & Backend Basko Padang'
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
            <div className="hero-frame">
              <div className="hero-media">
                <SmartImage
                  src={MEDIA.grandBaskoHero.primary}
                  fallback={MEDIA.grandBaskoHero.fallback}
                  alt="Grand Basko Hotel & Basko Grand Mall di Kota Padang, Sumatera Barat"
                  loading="eager"
                  fetchPriority="high"
                />
                <div className="hero-scrim" />
              </div>

              <div className="hero-content">
                <p className="hero-eyebrow">Basko Padang · Ekosistem Sumatera Barat</p>
                <h1 className="hero-title">
                  Satu Ekosistem di Padang, <br />
                  <em>Gerbang Wisata Sumatera Barat.</em>
                </h1>
                <p className="hero-subtitle">
                  Hotel bintang lima, urban resort baru, dua mall utama, padel indoor Full AC, dan satu kartu Basko Privilege — 30 menit dari Bandara Minangkabau.
                </p>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 24 }}>
                  <a href="#unit-bisnis" className="btn btn-gold btn-lg btn-magnetic">
                    Pilih Unit Bisnis <ArrowRight size={16} />
                  </a>
                  <button
                    type="button"
                    className="btn btn-outline btn-lg"
                    style={{ background: 'rgba(255,255,255,0.12)', color: '#fff', borderColor: 'rgba(255,255,255,0.28)' }}
                    onClick={() => setMembershipModalTab('card')}
                  >
                    Daftar Member Gratis
                  </button>
                </div>
              </div>
            </div>

            {/* High-Contrast Readable KPI Strip */}
            <div className="container">
              <div className="kpi-strip tabular">
                <div className="kpi-item">
                  <div className="kpi-value">4,3 Jt+</div>
                  <div className="kpi-label">Pengunjung Basko City Mall</div>
                </div>
                <div className="kpi-item">
                  <div className="kpi-value">180+</div>
                  <div className="kpi-label">Kamar Bintang 5 &amp; Resort</div>
                </div>
                <div className="kpi-item">
                  <div className="kpi-value">122+</div>
                  <div className="kpi-label">Tenant Resmi &amp; Cinema XXI</div>
                </div>
                <div className="kpi-item">
                  <div className="kpi-value">5.0 ★</div>
                  <div className="kpi-label">BPC Padel Indoor Full AC</div>
                </div>
              </div>

              {/* BASKO PRIVILEGE — REAL NANO BANANA PHYSICAL METAL VIP CARD */}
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
                      alt="Kartu VIP Metal Basko Privilege Padang"
                      className="privilege-card-img"
                      loading="eager"
                    />
                    <span className="pcard-sheen" aria-hidden="true" />
                    <div className="pcard-photo-overlay">
                      <span className="pcard-photo-code tabular">
                        {memberProfile?.code || 'BSK · VIP · PADANG'}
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
                      {user || memberProfile?.active
                        ? `Member Aktif · ${memberProfile?.name || user?.displayName || 'Basko'}`
                        : 'Satu Kartu. Semua Unit.'}
                    </h2>
                    <div className="privilege-pills">
                      <span>Kamar -12%</span>
                      <span>Mall &amp; Resto -15%</span>
                      <span>Poin 2%</span>
                    </div>
                  </div>

                  <div className="privilege-actions-wrap">
                    <div className="privilege-actions">
                      <button
                        type="button"
                        className="btn btn-gold privilege-cta-primary btn-magnetic"
                        onClick={() => setMembershipModalTab('card')}
                      >
                        {user || memberProfile?.active ? 'Kartu & QR' : 'Daftar Gratis'}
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

          {/* SYMMETRICAL 2×2 BUSINESS UNITS DIRECTORY (ULTRA-CLEAN + HOVER REVEAL) */}
          <section id="unit-bisnis" className="section">
            <div className="container">
              <div className="section-header">
                <div>
                  <span className="section-kicker">Unit Bisnis &amp; Destinasi Padang</span>
                  <h2 className="section-title">
                    Pilih Destinasi <span className="serif">Basko Padang</span>
                  </h2>
                </div>
              </div>

              <div className="unit-pairs-stack">
                {/* PAIR 1 (DI ATAS): 2 HOTEL & RESORT DISANDINGKAN */}
                <div>
                  <div className="unit-pair-header">
                    <span className="unit-pair-label">01 · Hospitality &amp; Resort</span>
                    <span className="unit-pair-sub">Arahkan kursor untuk ringkasan · Klik untuk booking online</span>
                  </div>
                  <div className="units-grid-2x2">
                    <article
                      className="unit-box"
                      tabIndex={0}
                      onClick={() => switchView('hospitality', { propertyId: 'grand-basko-hotel' })}
                    >
                      <div className="unit-box-media">
                        <SmartImage src={MEDIA.grandBaskoCard.primary} fallback={MEDIA.grandBaskoHero.primary} alt="Grand Basko Hotel Padang" />
                        <div className="unit-hover-reveal">
                          <span className="unit-hover-hint">Grand Basko Hotel Padang</span>
                          <p>180 kamar &amp; suite, Bajamba Restaurant, Grand Ballroom 1.200 tamu, 45 m ke Basko Grand Mall &amp; BPC Padel.</p>
                        </div>
                      </div>
                      <div className="unit-box-body">
                        <div className="unit-box-meta">
                          <span>Hotel Bintang 5</span>
                          <span className="unit-box-pill">Booking Online</span>
                        </div>
                        <h3 className="unit-box-title">Grand Basko Hotel</h3>
                        <div className="unit-box-footer">
                          <span className="unit-box-fact tabular">Mulai Rp 540 rb</span>
                          <span className="unit-cta-pill btn-magnetic">
                            Book Now <ArrowRight size={12} />
                          </span>
                        </div>
                      </div>
                    </article>

                    <article
                      className="unit-box"
                      tabIndex={0}
                      onClick={() => switchView('hospitality', { propertyId: 'basko-city-resort' })}
                    >
                      <div className="unit-box-media">
                        <SmartImage src={MEDIA.baskoCityResort.primary} fallback={MEDIA.baskoCityResort.fallback} alt="Basko City Resort" />
                        <div className="unit-hover-reveal">
                          <span className="unit-hover-hint">Target Pembukaan Mei 2027</span>
                          <p>Urban resort bintang 5 pertama di Sumatera di Lt. 3 &amp; 4 Basko City Mall dengan rooftop infinity pool.</p>
                        </div>
                      </div>
                      <div className="unit-box-body">
                        <div className="unit-box-meta">
                          <span>Resort Baru</span>
                          <span className="unit-box-pill">Pre-Booking</span>
                        </div>
                        <h3 className="unit-box-title">Basko City Resort</h3>
                        <div className="unit-box-footer">
                          <span className="unit-box-fact tabular">Mulai Rp 1,29 jt</span>
                          <span className="unit-cta-pill btn-magnetic">
                            Book Now <ArrowRight size={12} />
                          </span>
                        </div>
                      </div>
                    </article>
                  </div>
                </div>

                {/* PAIR 2: 2 MALL DISANDINGKAN (TENANT & PROMO) */}
                <div>
                  <div className="unit-pair-header">
                    <span className="unit-pair-label">02 · Basko Malls</span>
                    <span className="unit-pair-sub">Direktori 122 tenant resmi &amp; promo aktif di Kota Padang</span>
                  </div>
                  <div className="units-grid-2x2">
                    <article
                      className="unit-box"
                      tabIndex={0}
                      onClick={() => switchView('malls', { mallId: 'basko-city-mall' })}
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
                          <span className="unit-box-pill">83 Tenant</span>
                        </div>
                        <h3 className="unit-box-title">Basko City Mall</h3>
                        <div className="unit-box-footer">
                          <span className="unit-box-fact">4,3 Jt+ Pengunjung</span>
                          <span className="unit-box-cta">
                            Tenant &amp; Promo <ArrowRight size={13} />
                          </span>
                        </div>
                      </div>
                    </article>

                    <article
                      className="unit-box"
                      tabIndex={0}
                      onClick={() => switchView('malls', { mallId: 'basko-grand-mall' })}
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
                          <span className="unit-box-pill">39+ Tenant</span>
                        </div>
                        <h3 className="unit-box-title">Basko Grand Mall</h3>
                        <div className="unit-box-footer">
                          <span className="unit-box-fact">10.000+ Ulasan</span>
                          <span className="unit-box-cta">
                            Tenant &amp; Promo <ArrowRight size={13} />
                          </span>
                        </div>
                      </div>
                    </article>
                  </div>
                </div>

                {/* PAIR 3: BPC PADEL & PARIWISATA SUMATERA BARAT DISANDINGKAN */}
                <div>
                  <div className="unit-pair-header">
                    <span className="unit-pair-label">03 · Sports &amp; Pariwisata Sumbar</span>
                    <span className="unit-pair-sub">Padel indoor Full AC &amp; destinasi ikonik Sumatera Barat</span>
                  </div>
                  <div className="units-grid-2x2">
                    <article
                      className="unit-box"
                      tabIndex={0}
                      onClick={() => switchView('padel')}
                    >
                      <div className="unit-box-media">
                        <SmartImage src={MEDIA.bpcPadel.primary} fallback={MEDIA.bpcPadel.fallback} alt="BPC Padang Indoor Full AC Padel" />
                        <div className="unit-hover-reveal">
                          <span className="unit-hover-hint">Lantai 4 Grand Basko · Full AC</span>
                          <p>2 lapangan padel indoor Full AC berating 5.0 di AYO, termasuk 2 dus air mineral &amp; akses gym gratis.</p>
                        </div>
                      </div>
                      <div className="unit-box-body">
                        <div className="unit-box-meta">
                          <span>Lt. 4 · Full AC</span>
                          <span className="unit-box-pill">5.0 ★ AYO</span>
                        </div>
                        <h3 className="unit-box-title">BPC Padel Padang</h3>
                        <div className="unit-box-footer">
                          <span className="unit-box-fact tabular">Mulai Rp 280 rb</span>
                          <span className="unit-box-cta">
                            Court &amp; Promo <ArrowRight size={13} />
                          </span>
                        </div>
                      </div>
                    </article>

                    <article
                      className="unit-box"
                      tabIndex={0}
                      onClick={() => switchView('tourism')}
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
              <div className="section-header" style={{ marginBottom: 18 }}>
                <div>
                  <span className="section-kicker">Galeri Ekosistem</span>
                  <h2 className="section-title">
                    Satu Kawasan, <span className="serif">Semua Gaya Hidup</span>
                  </h2>
                </div>
              </div>

              <div className="bento-photo-grid">
                <article
                  className="bento-tile bento-tile-lead"
                  onClick={() => switchView('hospitality', { propertyId: 'grand-basko-hotel' })}
                >
                  <SmartImage src={MEDIA.hotelPool.primary} fallback={MEDIA.hotelPool.fallback} alt="Kolam Renang Grand Basko Hotel Padang" />
                  <div className="bento-caption">
                    <span className="bento-tag">Grand Basko Hotel</span>
                    <h3>Kolam &amp; Resort Bintang 5</h3>
                  </div>
                </article>

                <article
                  className="bento-tile"
                  onClick={() => switchView('malls', { mallId: 'basko-city-mall' })}
                >
                  <SmartImage src={MEDIA.baskoCityMallAlt.primary} fallback={MEDIA.baskoCityMall.primary} alt="Atrium Maroko Basko City Mall" />
                  <div className="bento-caption">
                    <span className="bento-tag">Basko City Mall</span>
                    <h3>Atrium Maroko &amp; 83 Tenant</h3>
                  </div>
                </article>

                <article
                  className="bento-tile"
                  onClick={() => switchView('hospitality', { propertyId: 'grand-basko-hotel' })}
                >
                  <SmartImage src={MEDIA.bajambaDining.primary} fallback={MEDIA.bajambaDining.fallback} alt="Bajamba Restaurant Padang" />
                  <div className="bento-caption">
                    <span className="bento-tag">Kuliner Minang</span>
                    <h3>Bajamba Dining</h3>
                  </div>
                </article>

                <article
                  className="bento-tile"
                  onClick={() => setInquiryModalState({ type: 'ballroom_wedding', property: 'Grand Basko Hotel — Grand Ballroom' })}
                >
                  <SmartImage src={MEDIA.grandBallroom.primary} fallback={MEDIA.grandBallroom.fallback} alt="Grand Ballroom 1.200 Tamu Padang" />
                  <div className="bento-caption">
                    <span className="bento-tag">MICE &amp; Wedding</span>
                    <h3>Grand Ballroom 1.200 Tamu</h3>
                  </div>
                </article>

                <article
                  className="bento-tile"
                  onClick={() => switchView('tourism')}
                >
                  <SmartImage src={MEDIA.sumbarMandeh.primary} fallback={MEDIA.sumbarMandeh.fallback} alt="Kawasan Bahari Mandeh Sumatera Barat" />
                  <div className="bento-caption">
                    <span className="bento-tag">Pariwisata Sumbar</span>
                    <h3>Kawasan Bahari Mandeh</h3>
                  </div>
                </article>
              </div>
            </div>
          </section>

          {/* DARK EDITORIAL CROSS-GROUP SYNERGY BAND (BREAKS WHITE MONOTONY) */}
          <section id="sinergi" className="synergy-dark-band">
            <div className="container">
              <div className="section-header" style={{ marginBottom: 20 }}>
                <div>
                  <span className="section-kicker" style={{ color: 'var(--gold-bright)' }}>Ekosistem Terpadu</span>
                  <h2 className="section-title" style={{ color: '#fff' }}>
                    Sinergi Antar <span className="serif" style={{ color: 'var(--gold-bright)' }}>Unit Basko</span>
                  </h2>
                </div>
                <div className="synergy-pill-tabs" role="tablist">
                  {SYNERGY_PROGRAMS.map((prog) => (
                    <button
                      key={prog.id}
                      type="button"
                      className={`synergy-dark-pill ${activeSynergyId === prog.id ? 'active' : ''}`}
                      onClick={() => setActiveSynergyId(prog.id)}
                    >
                      <span>{prog.num}</span> {prog.tabTitle}
                    </button>
                  ))}
                </div>
              </div>

              <div className="synergy-dark-card">
                <div className="synergy-dark-visual">
                  <SmartImage src={activeSynergy.image} fallback={activeSynergy.image} alt={activeSynergy.headline} />
                </div>
                <div className="synergy-dark-copy">
                  <span className="section-kicker" style={{ color: 'var(--gold-bright)', marginBottom: 4 }}>
                    {activeSynergy.kicker}
                  </span>
                  <h3>{activeSynergy.headline}</h3>
                  <div className="synergy-chip-points">
                    {activeSynergy.points.slice(0, 3).map((pt) => (
                      <div key={pt} className="synergy-chip-point">
                        <Check size={14} color="var(--gold-bright)" style={{ flexShrink: 0, marginTop: 2 }} />
                        <span>{pt}</span>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn btn-gold"
                    style={{ alignSelf: 'flex-start', marginTop: 6 }}
                    onClick={() => switchView(activeSynergy.targetView)}
                  >
                    {activeSynergy.ctaLabel} <ArrowRight size={15} />
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* VISUAL PHOTO-BACKED 3-COLUMN PROMO HIGHLIGHTS */}
          <section className="section-tight">
            <div className="container">
              <div className="section-header" style={{ marginBottom: 18 }}>
                <div>
                  <span className="section-kicker">Penawaran Aktif</span>
                  <h2 className="section-title">
                    Promo Lintas <span className="serif">Unit Usaha</span>
                  </h2>
                </div>
              </div>

              <div className="visual-promo-grid">
                <article
                  className="visual-promo-card"
                  onClick={() => switchView('malls', { mallId: 'basko-city-mall' })}
                >
                  <SmartImage src={MEDIA.baskoCityMallAlt.primary} fallback={MEDIA.baskoCityMall.primary} alt="Promo Basko Malls" />
                  <div className="visual-promo-overlay">
                    <span className="visual-promo-tag">Basko Malls</span>
                    <h4>Sale s.d. 50% · Uniqlo &amp; Cinema XXI</h4>
                    <span className="visual-promo-cta">Lihat Promo Mall <ArrowRight size={14} /></span>
                  </div>
                </article>

                <article
                  className="visual-promo-card"
                  onClick={() => switchView('padel')}
                >
                  <SmartImage src={MEDIA.bpcPadel.primary} fallback={MEDIA.bpcPadel.fallback} alt="Promo BPC Padel Padang" />
                  <div className="visual-promo-overlay">
                    <span className="visual-promo-tag">BPC Padel · Full AC</span>
                    <h4>Mulai Rp 280 rb + Free Gym &amp; 2 Dus Air</h4>
                    <span className="visual-promo-cta">Booking Court <ArrowRight size={14} /></span>
                  </div>
                </article>

                <article
                  className="visual-promo-card"
                  onClick={() => switchView('hospitality')}
                >
                  <SmartImage src={MEDIA.vipSuite.primary} fallback={MEDIA.vipSuite.fallback} alt="Promo Hotel & Resort Basko" />
                  <div className="visual-promo-overlay">
                    <span className="visual-promo-tag">Hotel &amp; Resort</span>
                    <h4>Mulai Rp 540 rb · Member Hemat 12%</h4>
                    <span className="visual-promo-cta">Pesan Kamar <ArrowRight size={14} /></span>
                  </div>
                </article>
              </div>
            </div>
          </section>

          {/* 2 KORIDOR UTAMA EKOSISTEM BASKO (PHOTO-BACKED + FREE SHUTTLE) */}
          <section className="section-tight" id="kawasan-padang">
            <div className="container">
              <div className="section-header" style={{ marginBottom: 18 }}>
                <div>
                  <span className="section-kicker">Peta Kawasan Kota Padang</span>
                  <h2 className="section-title">
                    Dua Koridor Utama <span className="serif">Basko Padang</span>
                  </h2>
                </div>
              </div>

              <div className="corridor-grid">
                {PADANG_CORRIDORS.map((cor, idx) => {
                  const photo = idx === 0 ? MEDIA.grandBaskoCard : MEDIA.baskoCityMall;
                  const shortTags =
                    idx === 0
                      ? ['Grand Basko Hotel ★5', 'Basko Grand Mall · 39 Tenant', 'BPC Padel Lt. 4 Full AC']
                      : ['Basko City Mall · 83 Tenant', 'Uniqlo & Cinema XXI', 'Basko City Resort (2027)'];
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

              <div style={{ marginTop: 18 }}>
                <ShuttleScheduleBar
                  compact
                  highlightOrigin="hotel"
                  user={user}
                  memberProfile={memberProfile}
                  onBooked={(_r, m) => m && handleSaveMemberProfile(m)}
                />
              </div>
            </div>
          </section>

          {/* FAQ LOKAL PADANG & SUMATERA BARAT (MINIMALIS COLLAPSIBLE + SEO FAQ SCHEMA) */}
          <section className="section-tight" id="faq-padang">
            <div className="container">
              <div className="section-header">
                <div>
                  <span className="section-kicker">Informasi Pengunjung</span>
                  <h2 className="section-title">
                    Pertanyaan Seputar <span className="serif">Basko Padang</span>
                  </h2>
                </div>
              </div>

              <div className="faq-list">
                {PADANG_FAQS.map((item) => (
                  <details key={item.q} className="faq-item">
                    <summary>{item.q}</summary>
                    <p>{item.a}</p>
                  </details>
                ))}
              </div>
            </div>
          </section>
        </main>
      )}

      {/* ===================================================================== */}
      {/* VIEW 2: PORTAL HOTEL & RESORT (FULL ONLINE BOOKING ENGINE)            */}
      {/* ===================================================================== */}
      {activeView === 'hospitality' && (
        <main id="top">
          <section className="hero-wrap">
            <div className="hero-frame" style={{ minHeight: 500 }}>
              <div className="hero-media">
                <SmartImage
                  src={searchParams.propertyId === 'basko-city-resort' ? MEDIA.baskoCityResort.primary : MEDIA.grandBaskoHero.primary}
                  fallback={MEDIA.grandBaskoHero.fallback}
                  alt="Grand Basko Hotel & Basko City Resort"
                />
                <div className="hero-scrim" />
              </div>

              <div className="hero-content" style={{ paddingBottom: 28 }}>
                <p className="hero-eyebrow">Basko Hospitality · Reservasi Langsung Resmi</p>
                <h1 className="hero-title">
                  {searchParams.propertyId === 'basko-city-resort' ? (
                    <>
                      Urban Sanctuary Baru, <br />
                      <em>Basko City Resort</em>
                    </>
                  ) : (
                    <>
                      Kemewahan Bintang 5, <br />
                      <em>Grand Basko Hotel Padang</em>
                    </>
                  )}
                </h1>
                <p className="hero-subtitle">
                  {searchParams.propertyId === 'basko-city-resort'
                    ? 'Resort urban bintang lima pertama di Pulau Sumatera di lantai 3 & 4 kawasan Basko City Mall — infinity pool rooftop dan akses langsung ke 83 merek dunia.'
                    : '180 kamar elegan di Jl. Prof. Dr. Hamka No. 2A dengan Bajamba Restaurant, Grand Ballroom 1.200 tamu, hanya 45 m ke Basko Grand Mall & terhubung ke BPC Padel Lt. 4.'}
                </p>
              </div>

              {/* Floating Capsule Booking Widget (Accor / IHG style) */}
              <div className="booking-bar-shell">
                <form className="booking-capsule" onSubmit={handleSearchSubmit}>
                  <div className="capsule-field">
                    <label className="capsule-label" htmlFor="capsule-property">
                      <Building2 size={13} color="var(--brand)" /> Pilih Properti
                    </label>
                    <select
                      id="capsule-property"
                      className="capsule-select"
                      value={searchParams.propertyId}
                      onChange={(e) => setSearchParams((prev) => ({ ...prev, propertyId: e.target.value }))}
                    >
                      <option value="all">Semua Hotel &amp; Resort</option>
                      <option value="grand-basko-hotel">Grand Basko Hotel Padang</option>
                      <option value="basko-city-resort">Basko City Resort (Baru)</option>
                    </select>
                    <span className="capsule-sub">Mulai Rp 540 rb · E-Voucher resmi</span>
                  </div>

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
                        setSearchParams((prev) => ({
                          ...prev,
                          checkOut: nextOut <= prev.checkIn ? addDays(prev.checkIn, 1) : nextOut
                        }));
                      }}
                    />
                    <span className="capsule-sub">{nights} Malam</span>
                  </div>

                  <div className="capsule-field">
                    <span className="capsule-label">
                      <Users size={13} color="var(--brand)" /> Kamar &amp; Tamu
                    </span>
                    <button
                      type="button"
                      className="capsule-btn-trigger"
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
                            <button type="button" onClick={() => setSearchParams((p) => ({ ...p, roomsCount: Math.max(1, p.roomsCount - 1) }))}>−</button>
                            <strong>{searchParams.roomsCount}</strong>
                            <button type="button" onClick={() => setSearchParams((p) => ({ ...p, roomsCount: Math.min(5, p.roomsCount + 1) }))}>+</button>
                          </div>
                        </div>
                        <div className="stepper-row">
                          <div>
                            <div className="stepper-title">Dewasa</div>
                            <div className="stepper-sub">Usia 6+ tahun</div>
                          </div>
                          <div className="stepper-controls">
                            <button type="button" onClick={() => setSearchParams((p) => ({ ...p, adults: Math.max(1, p.adults - 1) }))}>−</button>
                            <strong>{searchParams.adults}</strong>
                            <button type="button" onClick={() => setSearchParams((p) => ({ ...p, adults: Math.min(10, p.adults + 1) }))}>+</button>
                          </div>
                        </div>
                        <div className="stepper-row">
                          <div>
                            <div className="stepper-title">Anak-Anak</div>
                            <div className="stepper-sub">Usia 0–5 tahun</div>
                          </div>
                          <div className="stepper-controls">
                            <button type="button" onClick={() => setSearchParams((p) => ({ ...p, children: Math.max(0, p.children - 1) }))}>−</button>
                            <strong>{searchParams.children}</strong>
                            <button type="button" onClick={() => setSearchParams((p) => ({ ...p, children: Math.min(6, p.children + 1) }))}>+</button>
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
                    Jaminan tarif terbaik langsung dari Grand Basko Hotel &amp; Basko City Resort — dengan pilihan paket Room Only, Member -12%, Sarapan Bajamba, Stay &amp; Shop Mall, dan <strong>Free Shuttle</strong> ke Basko City Mall.
                  </p>
                </div>
              </div>

              <div style={{ marginBottom: 18 }}>
                <ShuttleScheduleBar
                  compact
                  highlightOrigin="hotel"
                  user={user}
                  memberProfile={memberProfile}
                  onBooked={(_r, m) => m && handleSaveMemberProfile(m)}
                />
              </div>

              {/* 1-Tap Smart Date Quick-Pills (Traveloka / Accor Express UX) */}
              {(() => {
                const todayIso = getDefaultDate(0);
                const tomorrowIso = getDefaultDate(1);
                const nowDay = new Date().getDay(); // 0=Sun..6=Sat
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
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className={`pill ${searchParams.propertyId === 'all' ? 'active' : ''}`} onClick={() => setSearchParams((p) => ({ ...p, propertyId: 'all' }))}>
                    Semua ({rooms.length})
                  </button>
                  <button type="button" className={`pill ${searchParams.propertyId === 'grand-basko-hotel' ? 'active' : ''}`} onClick={() => setSearchParams((p) => ({ ...p, propertyId: 'grand-basko-hotel' }))}>
                    Grand Basko Hotel
                  </button>
                  <button type="button" className={`pill ${searchParams.propertyId === 'basko-city-resort' ? 'active' : ''}`} onClick={() => setSearchParams((p) => ({ ...p, propertyId: 'basko-city-resort' }))}>
                    Basko City Resort
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div className="search-summary-pill">
                    <Calendar size={14} />
                    {searchParams.checkIn} → {searchParams.checkOut} · {nights} Malam
                  </div>
                  <select
                    aria-label="Urutkan kamar"
                    style={{ border: '1px solid var(--border-strong)', borderRadius: 10, padding: '8px 12px', fontSize: 13, fontWeight: 600, background: '#fff' }}
                    value={roomSort}
                    onChange={(e) => setRoomSort(e.target.value)}
                  >
                    <option value="featured">Urutkan: Rekomendasi</option>
                    <option value="price_asc">Harga: Terendah</option>
                    <option value="price_desc">Harga: Tertinggi</option>
                    <option value="size_desc">Luas Kamar: Terluas</option>
                  </select>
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

              <div className="rooms-stack">
                {filteredRooms.map((room) => {
                  const selectedRateKey = getRoomSelectedRate(room.id);
                  const nightly = getRoomRatePrice(room, selectedRateKey);
                  const totalStay = nightly * nights * searchParams.roomsCount;
                  const liveAvail = availabilityMap[room.id];
                  const remainingUnits =
                    typeof liveAvail?.remainingUnits === 'number'
                      ? liveAvail.remainingUnits
                      : room.availableUnits;
                  const canBook = remainingUnits >= searchParams.roomsCount;
                  const isLowStock = canBook && remainingUnits <= 2;

                  const rateRows = [
                    { id: 'room_only', label: 'Room Only', sub: 'Batal gratis H-1', price: room.basePrice },
                    { id: 'member_rate', label: 'Member Basko -12%', sub: 'Tarif khusus member', price: room.memberPrice },
                    { id: 'breakfast', label: 'Termasuk Sarapan', sub: '06.00–10.00 Bajamba', price: room.breakfastPrice },
                    { id: 'stay_shop', label: 'Stay & Shop Mall', sub: 'Sarapan + voucher mall', price: room.stayShopPrice }
                  ];

                  return (
                    <article key={room.id} className="room-card">
                      <div className="room-media">
                        <SmartImage src={room.image} fallback={room.fallbackImage} alt={room.name} />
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
                            <span>Per malam</span>
                            <span
                              className="avail-tag"
                              style={
                                !canBook
                                  ? { background: '#fef2f2', color: '#b91c1c', borderColor: '#fecaca' }
                                  : isLowStock
                                  ? { background: '#fffbeb', color: '#b45309', borderColor: '#fde68a' }
                                  : undefined
                              }
                            >
                              {availabilityLoading && !liveAvail
                                ? 'Mengecek stok...'
                                : !canBook
                                ? remainingUnits === 0
                                  ? 'Penuh di tanggal ini'
                                  : `Hanya tersisa ${remainingUnits} kamar`
                                : isLowStock
                                ? `Sisa ${remainingUnits} kamar terakhir`
                                : `Tersedia ${remainingUnits} kamar`}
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
                                Book Now · Pesan Kamar <ArrowRight size={15} />
                              </>
                            ) : (
                              'Penuh pada Tanggal Ini'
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

              {/* Verified Traveloka / Tiket.com Policies & Landmarks */}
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

              {/* CORPORATE & GOVERNMENT B2B RATE PORTAL (IHG Business Edge / Marriott Corporate Style) */}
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
            </div>
          </section>

          <section className="section-tight">
            <div className="container">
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
            </div>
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
                  Tenant Pilihan &amp; <span className="serif">Promo Aktif</span>
                </h1>
                <p className="section-desc">
                  Temukan penawaran terbaru, jadwal Cinema XXI &amp; The Premiere, dan direktori gerai di Basko City Mall serta Basko Grand Mall Padang.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary"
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
                    {activeMall.address}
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

              {/* FREE SHUTTLE TRANSPORT: GRAND BASKO HOTEL / BGM <-> BASKO CITY MALL */}
              <div style={{ padding: '0 24px 20px' }}>
                <ShuttleScheduleBar
                  compact={false}
                  highlightOrigin={activeMallId === 'basko-city-mall' ? 'bcm' : 'hotel'}
                  user={user}
                  memberProfile={memberProfile}
                  onBooked={(_r, m) => m && handleSaveMemberProfile(m)}
                />
              </div>

              {/* PROMO & EVENT AKTIF (LIVE FIRESTORE + VERIFIED TENANT LOGOS) */}
              <div className="promo-section-bar">
                <span className="section-kicker">Promo &amp; Event Berlangsung</span>
                <h3 style={{ margin: '0 0 20px', fontSize: 22, fontWeight: 800 }}>Highlight Promo · {activeMall.name}</h3>
                {(() => {
                  const activeMallPromos = mallPromos.filter(
                    (p) => p.mallId === activeMall.id && p.active !== false
                  );
                  const list = activeMallPromos.length ? activeMallPromos : activeMall.promos;
                  return (
                    <div className="promo-grid">
                      {list.map((pr) => {
                        const promoKey = pr.id || `${activeMall.id}::${pr.title}`;
                        const claimed = claimedVouchers[`${activeMall.id}::${pr.title}`];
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
                          <div key={promoKey} className="promo-card">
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
                                <span className="promo-tag" style={{ marginBottom: 0 }}>{pr.tag}</span>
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
                                    disabled={claimingPromoTitle === pr.title}
                                    onClick={() => handleClaimMallPromo(activeMall, pr)}
                                  >
                                    <Ticket size={12} /> {claimingPromoTitle === pr.title ? 'Mengklaim...' : 'Klaim Voucher'}
                                  </button>
                                )}
                              </div>
                            </div>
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
                    Sinergi Belanja Mall × Hotel · Basko Privilege
                  </span>
                  <h4 style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 800, color: '#fff' }}>
                    Simpan Struk Belanja Anda — Tukar Jadi Poin Menginap di Hotel!
                  </h4>
                  <p style={{ margin: 0, fontSize: 13, color: 'rgba(255,255,255,0.78)', lineHeight: 1.55 }}>
                    Belanja min. Rp 50.000 di tenant resmi {activeMall.name} otomatis meraih 1 Poin / Rp 10.000 untuk diskon kamar Grand Basko Hotel &amp; Basko City Resort.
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

              {/* LIVE ATRIUM EVENTS CALENDAR (FIRESTORE + GOOGLE CALENDAR) */}
              <AtriumEventsStrip
                mallName={activeMall.name}
                events={mallEvents.filter((e) => e.mallId === activeMall.id && e.active !== false)}
              />

              {/* SMART 1-TAP WEEKEND DAY-OUT PLANNER + CINEMA XXI QUICK ACCESS */}
              <WeekendPlanner onNavigateView={switchView} />

              {/* INTERACTIVE TENANT DIRECTORY */}
              <div ref={directoryRef} className="directory-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
                  <h3 style={{ margin: 0, fontSize: 21, fontWeight: 800 }}>Direktori Tenant · {activeMall.name}</h3>
                  <span style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 600 }}>Menampilkan {filteredTenants.length} gerai</span>
                </div>

                <div className="directory-controls">
                  <div className="search-box">
                    <Search size={16} color="var(--muted)" />
                    <input
                      type="text"
                      value={tenantQuery}
                      onChange={(e) => setTenantQuery(e.target.value)}
                      placeholder="Cari tenant (Uniqlo, XXI, J.CO...)"
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {(activeMallId === 'basko-city-mall' ? ['ALL', 'GF', '1F', '2F', 'SB'] : ['ALL', 'GF', '1F', '2F']).map((fl) => (
                      <button key={fl} type="button" className={`pill ${tenantFloor === fl ? 'active' : ''}`} onClick={() => setTenantFloor(fl)}>
                        {fl === 'ALL' ? 'Semua Lantai' : `Lantai ${fl}`}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 22 }}>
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
                            <p className="tenant-desc">{tenant.highlight}</p>
                            {(tenant.isAnchor || brand.websiteUrl) && (
                              <div className="tenant-card-footer">
                                {tenant.isAnchor ? (
                                  <strong style={{ color: 'var(--brand)', fontSize: 12 }}>Anchor Tenant</strong>
                                ) : (
                                  <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>Gerai Resmi</span>
                                )}
                                {brand.websiteUrl && (
                                  <a
                                    href={brand.websiteUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="tenant-ext-link"
                                    title={`Buka website resmi ${tenant.name}`}
                                  >
                                    Website Resmi <ExternalLink size={11} />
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
                            ? 'Tampilkan Lebih Ringkas (12 Gerai Utama)'
                            : `Tampilkan Semua ${filteredTenants.length} Gerai Resmi`}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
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
                  Lapangan padel indoor Full AC pertama di atas hotel &amp; mall di Padang (Lt. 4 Grand Basko) — rating 5.0 di AYO.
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
                  <h4>Diskon 10% Sesi Padel + Free Akses Gym Hotel</h4>
                  <p>
                    Setiap sesi sudah termasuk 2 dus air mineral 240ml, ruang ganti hot shower, dan parkir langsung di gedung Grand Basko.
                  </p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                    <button type="button" className="btn btn-gold btn-sm" onClick={() => setMembershipModalTab('card')}>
                      Daftar Member Gratis
                    </button>
                    <a href="tel:+6282285134179" className="btn btn-outline btn-sm" style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.22)' }}>
                      <Phone size={13} /> {BPC_PADEL.phone}
                    </a>
                  </div>
                </div>
              </div>

              <div className="padel-content">
                <div>
                  <span className="section-kicker">{BPC_PADEL.hours} · Rating {BPC_PADEL.rating} ★</span>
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
                          <span className="tabular" style={{ fontSize: 11.5, color: 'var(--muted)', textDecoration: 'line-through', display: 'block' }}>
                            {formatIDR(s.regularPrice)}
                          </span>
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
                    Paket Stay &amp; Padel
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
                onBooked={(_r, m) => m && handleSaveMemberProfile(m)}
              />
            </div>

            <PadelOpenPlayBoard
              user={user}
              memberProfile={memberProfile}
              onMemberUpdated={(m) => m && handleSaveMemberProfile(m)}
            />

            <div style={{ marginTop: 28 }}>
              <span className="section-kicker">Promo &amp; Program Klub</span>
              <h3 style={{ margin: '0 0 18px', fontSize: 22, fontWeight: 800 }}>Penawaran Aktif BPC Padang</h3>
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
            </div>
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
              <span className="unit-pair-sub">Arahkan kursor pada foto untuk tips concierge dari Grand Basko Hotel</span>
            </div>

            <div className="tourism-grid">
              {SUMBAR_TOURISM.destinations.map((dest) => (
                <article key={dest.id} className="tourism-card">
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

              <div className="itinerary-grid">
                {SUMBAR_TOURISM.itinerary.map((step) => (
                  <div key={step.day} className="itinerary-card">
                    <span className="promo-tag">{step.day}</span>
                    <h4 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>{step.title}</h4>
                    <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.6 }}>{step.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </main>
      )}

      {/* ===================================================================== */}
      {/* VIEW 6: DASHBOARD OPERASIONAL & BACKEND (`/admin`)                    */}
      {/* ===================================================================== */}
      {activeView === 'admin' && (
        <Suspense fallback={<div style={{ padding: 60, textAlign: 'center', fontSize: 14, color: 'var(--muted)' }}>Memuat Dashboard Operasional Basko Padang...</div>}>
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
                <div className="brand-monogram" style={{ background: 'rgba(255,255,255,0.1)' }}>B</div>
                <div className="brand-text">
                  <span className="brand-name" style={{ color: '#fff' }}>BASKO PADANG</span>
                  <span className="brand-sub" style={{ color: 'rgba(255,255,255,0.55)' }}>Basko Group · Sumatera Barat</span>
                </div>
              </div>
              <p style={{ fontSize: 13.5, lineHeight: 1.7, maxWidth: 340, margin: 0 }}>
                Ekosistem resmi Basko Group di Kota Padang: hotel bintang lima, urban resort, dua mall utama, padel indoor Full AC, dan gerbang pariwisata Sumatera Barat.
              </p>
            </div>

            <div>
              <h5>Hospitality &amp; Sports</h5>
              <ul>
                <li><a href="/grand-basko-hotel" onClick={(e) => { e.preventDefault(); switchView('hospitality', { propertyId: 'grand-basko-hotel' }); }}>Grand Basko Hotel Padang</a></li>
                <li><a href="/basko-city-resort" onClick={(e) => { e.preventDefault(); switchView('hospitality', { propertyId: 'basko-city-resort' }); }}>Basko City Resort (Baru)</a></li>
                <li><a href="/padel-padang" onClick={(e) => { e.preventDefault(); switchView('padel'); }}>BPC Padang — Padel Full AC</a></li>
              </ul>
            </div>

            <div>
              <h5>Malls, Wisata &amp; Member</h5>
              <ul>
                <li><a href="/basko-city-mall" onClick={(e) => { e.preventDefault(); switchView('malls', { mallId: 'basko-city-mall' }); }}>Basko City Mall · 83 Tenant</a></li>
                <li><a href="/basko-grand-mall" onClick={(e) => { e.preventDefault(); switchView('malls', { mallId: 'basko-grand-mall' }); }}>Basko Grand Mall · 39 Tenant</a></li>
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
            <span>© 2026 Basko Padang · PT Basko Minang Plaza (Basko Group). Seluruh hak cipta dilindungi.</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <span>Padang, Sumatera Barat, Indonesia</span>
              <a
                href="/admin"
                onClick={(e) => {
                  e.preventDefault();
                  switchView('admin', { route: '/admin' });
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  color: 'var(--gold-bright)',
                  border: '1px solid rgba(212, 169, 78, 0.45)',
                  background: 'rgba(212, 169, 78, 0.08)',
                  padding: '5px 12px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 700,
                  textDecoration: 'none'
                }}
              >
                <ShieldCheck size={13} /> Portal Staf &amp; Admin Backend
              </a>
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
            nights={nights}
            user={user}
            memberProfile={memberProfile}
            onClose={() => setBookingRoom(null)}
            onUpdateSearchParams={(patch) => setSearchParams((p) => ({ ...p, ...patch }))}
            onBookingCreated={(_booking, updatedMember) => {
              if (updatedMember) handleSaveMemberProfile(updatedMember);
              refreshAvailability();
            }}
          />
        )}

        {showPadelBooking && (
          <PadelBookingModal
            user={user}
            memberProfile={memberProfile}
            onBooked={(_booking, updatedMember) => {
              if (updatedMember) handleSaveMemberProfile(updatedMember);
            }}
            onClose={() => setShowPadelBooking(false)}
          />
        )}

        {showMyBookings && (
          <MyBookingsModal
            user={user}
            bookings={bookings}
            inquiries={inquiries}
            onBookingCancelled={(_booking, updatedMember) => {
              if (updatedMember) handleSaveMemberProfile(updatedMember);
              refreshAvailability();
            }}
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
            bookingsCount={activeBookingsCount}
            initialTab={membershipModalTab}
            memberProfile={memberProfile}
            onSaveProfile={handleSaveMemberProfile}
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
            onClaimed={(updatedMember) => {
              if (updatedMember) handleSaveMemberProfile(updatedMember);
            }}
            onClose={() => setShowReceiptClaim(false)}
          />
        )}
      </Suspense>

      {activeView !== 'admin' && (
        <FloatingConcierge
          onNavigateView={switchView}
          onOpenReceiptClaim={() => setShowReceiptClaim(true)}
          onOpenMembership={() => setMembershipModalTab('card')}
        />
      )}
    </div>
  );
}

