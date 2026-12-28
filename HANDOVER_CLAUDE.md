# Handover Document for Claude — Basko Group Padang Ecosystem Web Portal

**Last Updated:** 2026-12-28 (Revision 10)  
**Repository:** https://github.com/brianpb9/basko-group-web (`main` branch)  
**Live Production URL (Cloud Run):** https://basko-group-816019241839.asia-southeast1.run.app  
**GCP Project:** `upbeat-renderer-t4flp` (`asia-southeast1`, Google Cloud Starter Tier)  
**Firestore Enterprise DB:** `basko-group-db` (with 4/5 audited & deployed `firestore.rules`)

---

## 1. Executive Context & Current State (What Is Already Live & Verified)

This web application is a live React 19 + Vite 6 + Express 5 + Firebase Auth + Cloud Firestore portal built for **Basko Group's B2C ecosystem in Padang, Sumatera Barat**.

### Already Completed & Live in Revision 10
- **Architecture & Layout (Verified at `1440×900` Desktop & `390×844` Mobile, `0px` horizontal overflow):**
  - Holding/ecosystem dashboard first (**no booking form upfront on the homepage**); clicking either Hotel/Resort card opens the full IHG/Accor-style online booking engine.
  - **2 business units side-by-side per row on BOTH Desktop AND 390px Mobile**, with **2 Hotels paired at the top**:
    - `01 · Hospitality & Resort`: **Grand Basko Hotel** | **Basko City Resort** (target opening Mei 2027)
    - `02 · Basko Malls`: **Basko City Mall** (`83` scraped tenants) | **Basko Grand Mall** (`39` scraped tenants)
    - `03 · Sports & Pariwisata Sumbar`: **BPC Padel Padang** (Lt. 4 Indoor Full AC) | **Pariwisata Sumbar** (6 destinations + 3H2M itinerary)
  - Minimalist copy on destination cards with smooth desktop hover-reveal summaries.
  - **Zero Haluan / Media references** anywhere in the app.
- **Basko Privilege Membership (Board PDF + World of Hyatt / Dine at Hyatt Design):**
  - Positioned directly between the KPI strip and `Pilih Destinasi Basko Group`.
  - Features a tactile **metallic obsidian-black & champagne-gold member card visual** (monogram `B`, gold EMV smart chip, NFC contactless wave icon, `BSK •••• •••• 2027`, `VIP` badge), 3 micro-pills (`Kamar -12%`, `Mall & Resto -15%`, `Poin 2%`), plus **`Daftar Gratis`**, **`Masuk Member`** (Firebase Google Sign-In), and **`Lihat Diskon & 4 Level Member →`**.
  - Full 3-tab [`MembershipModal.jsx`](src/components/MembershipModal.jsx) (`Daftar & Masuk` / Digital Member Card + cashier QR, `Diskon & Poin`, `4 Level & Invitation`) aligned with Basko Board PDF rules:
    - Free Classic activation, `Rp 10.000 = 1 poin (Rp 200 / 2%)`, redeem from `250 poin`, referral `+250 poin`.
    - 4 Tiers: **Classic** (`5%` room), **Silver** (`8%`, 4 nights / Rp 7.5M), **Gold** (`10%`, 10 nights / Rp 20M + *Undangan Pembukaan Basko Resort Mei 2027*), **Platinum** (`12%`, 20 nights / Rp 40M + free breakfast & 1 free night/yr).
    - Cross-unit discounts: `5–12%` rooms, `15%` Bajamba Restaurant, `20%` Nata Spa, `15%` Mall F&B tenants, `10%` fashion tenants, `15%` Funworld/Bowling, `10%` BPC Padel & Sumbar concierge.
- **Real Scraped Data (`122` Official Mall Tenants):**
  - [`src/data/scrapedTenants.js`](src/data/scrapedTenants.js) contains **83** real tenants scraped from `baskocitymall.com/shop/` (`GF`, `1F`, `2F`, `SB`) + **39** real tenants scraped from `baskograndmall.com/front-store/index` (`GF`, `1F`, `2F`), automatically synced to Firestore via `server.js` (`/api/catalog`) with stale pre-scrape IDs cleaned up.
- **Verified User-Approved Real Photography (Cache-Busted `v9` / `v10`):**
  - `public/images/bcm-official-v9.jpg`: Official golden-hour **Basko City Mall** facade (cropped watermark-free `1672×786`).
  - `public/images/bgm-official-v10.jpg`: User-supplied wide **Basko Hotel + Matahari + Basko Grand Mall** facade (upscaled & sharpened to `1100×540`).
  - `public/images/bpc-padel-indoor-v10.jpg`: User-supplied official **BPC Padang** indoor blue court net photo (`1920×1080`, cleanly retouched to remove `"PICKLEBALL"` text from the net strap while keeping the `BPC` emblem pristine).
  - `public/images/hero-hotel.jpg`, `grand-basko-card.jpg`, `basko-resort.jpg`, `sumbar-heritage.jpg`, `sumbar-mandeh.jpg`, `sumbar-harau.jpg`, `sumbar-padang.jpg`, and room interiors.
- **Caching & Reliability (`server.js`):**
  - `index.html` served with `Cache-Control: no-store, no-cache, must-revalidate`.
  - `/assets` served with `1y, immutable`.
  - `/images` served with `public, max-age=300, must-revalidate` (plus versioned `*-v9.jpg` / `*-v10.jpg` filenames).

---

## 2. Next Phase Goals for Claude (User's New Strategic Direction)

Right before this handover, the user asked to pivot the strategic positioning and elevate the site to a **true 10/10 Padang & West Sumatra local destination ecosystem with top-tier SEO**:

> *"Fokusnya itu ini kan barangnya di Padang semua, posisinya di Padang. Jadi ya fokus kita ya misalkan Sumatera Barat, Padang, ekosistem gitu-gitu loh. Jadi bukan Basko Group as a whole, tapi Basko Group yang ada di Padang. Gitu, nanti pun SEO-nya harus bagus."*

### Priority Roadmap for Claude to Discuss Briefly & Execute

1. **Reframe Positioning → "Basko Padang" / "Basko Group Padang — Ekosistem Destinasi Sumatera Barat":**
   - Shift narrative from generic corporate holding to a **Padang-centric destination ecosystem** (like *Resorts World Sentosa* / *Nusa Dua ITDC* / *PIK Destinations*).
   - Highlight the **2 signature Padang corridors** clearly:
     - **Koridor Air Tawar (Jl. Prof. Dr. Hamka No. 2A):** Grand Basko Hotel + Basko Grand Mall + BPC Padel Lt. 4 (45 m integrated complex, 30 min from Minangkabau International Airport / BIM).
     - **Koridor Bypass KM 9 (Kalumbuk):** Basko City Mall (largest in West Sumatra, 83 tenants, Uniqlo, Cinema XXI The Premiere) + Basko City Resort (opening May 2027).
   - Confirm with user before changing the brand lockup: `"BASKO PADANG"` (sub: `Basko Group · Sumatera Barat`) vs keeping `"BASKO GROUP"` (sub: `Padang · Sumatera Barat`), and whether to add an **ID / EN** language toggle for Malaysian/Singaporean/Mentawai visitors.

2. **Clean Semantic Multi-Route URLs (Replace State-Only Views for Google Indexing):**
   - Convert `activeView` in `src/App.jsx` to sync with real browser URLs via History API (or lightweight router) while keeping instant SPA transitions:
     - `/` → Beranda Ekosistem Basko Padang & Sumatera Barat
     - `/hotel-padang` (plus optional `/grand-basko-hotel` & `/basko-city-resort`) → Online Hotel & Resort Booking
     - `/basko-city-mall` & `/basko-grand-mall` (and `/mall-padang`) → 122 Official Tenants & Mall Promos
     - `/padel-padang` → BPC Padang Indoor Full AC Padel
     - `/wisata-sumatera-barat` → West Sumatra Tourism Hub & 3H2M Itinerary from Padang
     - `/basko-privilege` → Membership, Discounts & 4 Tiers

3. **Server-Side Dynamic SEO Meta Tags + JSON-LD Schema.org (`server.js`):**
   - In `server.js`, instead of serving a static `dist/index.html` verbatim for all routes, read `dist/index.html` into memory on startup and **inject route-specific SEO tags** per URL before sending HTML:
     - Unique `<title>`, `<meta name="description">`, `<link rel="canonical" href="...">`
     - Open Graph (`og:title`, `og:description`, `og:image`, `og:url`, `og:type`, `og:locale="id_ID"`) & Twitter Card tags (so sharing `/padel-padang` or `/basko-city-mall` on WhatsApp/IG shows the exact unit photo & title).
     - **Structured Data (`application/ld+json`)**:
       - `Organization` / `LocalBusiness` (Basko Padang, coordinates, phone, Padang addresses)
       - `Hotel` schema on `/hotel-padang` (Grand Basko Hotel, `starRating: 5`, `priceRange: "Rp 540.000 - Rp 4.250.000"`, `aggregateRating: 4.3 / 3545 reviews`)
       - `ShoppingCenter` schema on `/basko-city-mall` & `/basko-grand-mall` (83 & 39 tenants, opening hours `10:00–22:00`)
       - `SportsActivityLocation` schema on `/padel-padang` (BPC Padang, rating `5.0`, hours `06:00–23:00`)
       - `TouristDestination` + `FAQPage` schema on `/wisata-sumatera-barat` and `/` (local Padang FAQs: distance from BIM airport, Mandeh day-trip, Basko Privilege usage).
   - Add dynamic `/sitemap.xml` and `/robots.txt` routes in `server.js`.
   - Add semantic HTML headings (`<h1>` unique per route, proper `<h2>`/`<h3>` hierarchy, descriptive Indonesian `alt` attributes targeting Padang/Sumbar local keywords).

4. **Final 10/10 Visual & Performance Polish:**
   - Optimize bundle size via Vite `manualChunks` (split `firebase` & `lucide-react` from main chunk; currently `index-*.js` is ~844 kB raw / 216 kB gzip).
   - Verify Core Web Vitals (`loading="lazy"` on below-the-fold images, `fetchpriority="high"` on LCP hero image, `<link rel="preload">` for hero image, explicit `width`/`height` or `aspect-ratio` to keep CLS = `0`).
   - Run full visual QC across Desktop (`1440×900`) and Mobile (`390×844`) after all SEO/route changes.

---

## 3. Strict User Rules & Constraints (DO NOT VIOLATE)

1. **NO Haluan / Media anywhere** — user explicitly requested twice to remove all Media/Haluan units and copy.
2. **Keep 2-column side-by-side unit pairs on BOTH Desktop AND 390px Mobile**, with **2 Hotels paired at the top** (`Grand Basko Hotel` | `Basko City Resort`).
3. **Do NOT put a booking search bar on the homepage** — booking engine appears only inside the Hotel & Resort view.
4. **Keep homepage cards minimal & clean** — detailed descriptions appear on hover (`.unit-hover-reveal`).
5. **Keep the Metallic Basko Privilege Member Card** + `Daftar Gratis` + `Masuk Member` + `Lihat Diskon & 4 Level Member` right between the KPI Strip and `Pilih Destinasi`.
6. **NEVER replace user-provided real photos with AI images** — keep `bcm-official-v9.jpg`, `bgm-official-v10.jpg`, and `bpc-padel-indoor-v10.jpg`. If updating any image in the future, always bump the filename (`*-v11.jpg`) to guarantee zero browser cache staleness.
7. **NEVER weaken `firestore.rules`** — already audited at 4/5 and deployed to `basko-group-db`.
8. **Firebase Auth Only** — use Google Sign-In via Firebase Auth; no custom password/JWT auth.

---

## 4. Key Codebase Files

| File | Purpose |
|---|---|
| `server.js` | Express 5 server: `/api/health`, `/api/catalog` (Firestore sync of 7 rooms + 122 tenants), `/api/my-bookings` (Firebase Admin JWT verify), static asset caching, SPA fallback (where Claude should add SSR meta injection, JSON-LD, `/sitemap.xml`, `/robots.txt`). |
| `src/App.jsx` | Main multi-view portal (Beranda, Hotel & Resort Booking Engine, Basko Malls Directory, BPC Padel, Pariwisata Sumbar) + Metallic Basko Privilege bar. |
| `src/styles.css` | Full responsive design system (single-row mobile header, 2-col 390px cards, hover-reveal overlays, metallic member card, modals). |
| `src/data/seedData.js` | Media paths (`v9`/`v10`), `PROPERTIES`, `MALLS`, `BPC_PADEL`, `SEED_ROOMS`, `BASKO_PRIVILEGE`, `SUMBAR_TOURISM`, and re-export of `SCRAPED_TENANTS`. |
| `src/data/scrapedTenants.js` | 122 official scraped mall tenants (`83` Basko City Mall + `39` Basko Grand Mall) with exact floor/unit numbers and cleaned categories. |
| `src/components/MembershipModal.jsx` | 3-tab World of Hyatt / Dine at Hyatt membership modal (Google Sign-In, Digital Member Card + QR, Discounts, 4 Tiers & Resort Mei 2027 RSVP). |
| `src/components/BookingModal.jsx` | Room booking modal writing to Firestore `bookings` (requires Firebase Auth). |
| `src/components/MyBookingsModal.jsx` | Authenticated user's reservations & inquiries dashboard. |
| `src/components/InquiryModal.jsx` | MICE / Ballroom / Tourism concierge inquiry modal writing to Firestore `inquiries`. |
| `src/firebase.js` | Firebase Web SDK init (`firebase-applet-config.json`), named Firestore DB `basko-group-db`, Google Auth helpers. |
| `firestore.rules` | Audited 4/5 Firestore security rules (already live). |

---

## 5. Build, Test & Cloud Run Deployment Commands (Starter Tier)

> **Important Starter Tier Rules for `upbeat-renderer-t4flp`:**
> - Do **NOT** create a `Dockerfile`.
> - Do **NOT** run `gcloud services enable`.
> - Always include `--no-build --base-image=nodejs22 --run-upload --max=1 --no-cpu-boost`.

### Local Build & Production Prune
```bash
bun install
bun run build
rm -rf node_modules bun.lock
bun install --production
node --check server.js
```

### Deploy to Google Cloud Run (`asia-southeast1`)
```bash
gcloud alpha run deploy basko-group \
  --source=. \
  --region=asia-southeast1 \
  --project="upbeat-renderer-t4flp" \
  --billing-project="upbeat-renderer-t4flp" \
  --no-build \
  --base-image=nodejs22 \
  --run-upload \
  --max=1 \
  --no-cpu-boost \
  --allow-unauthenticated \
  --labels=managed-by=antigravity \
  --quiet
```

### Optional Free Custom Domain Mapping (Not Yet Mapped)
Suggested `.cloud.run` domains ready to offer/map if requested:
- `basko-padang.cloud.run`
- `basko-group.cloud.run`
