# Handover Document for Claude — Basko Padang Ecosystem Web Portal

**Last Updated:** 2026-12-28 (Revision 13)  
**Repository:** https://github.com/brianpb9/basko-group-web (`main` branch)  
**Live Production URL (Cloud Run):** https://basko-group-816019241839.asia-southeast1.run.app  
**GCP Project:** `upbeat-renderer-t4flp` (`asia-southeast1`, Google Cloud Starter Tier)  
**Firestore Enterprise DB:** `basko-group-db` (with 4/5 audited & deployed `firestore.rules`)

---

## 1. Executive Context & Current State (Revision 13 — ALL Frontend, SEO & Backend Complete!)

This web application is a live **React 19 + Vite 6 + Express 5 + Firebase Auth + Cloud Firestore Enterprise** full-stack portal built for **Basko Padang** (Basko Group's integrated B2C ecosystem in Padang, Sumatera Barat).

### Completed & Live in Production (Revision 13)
- **Padang Ecosystem Positioning & Full Local SEO (Rev 11–12):**
  - Repositioned to **BASKO PADANG** *(Basko Group · Sumatera Barat)* highlighting the **2 Padang Corridors** (**Koridor Air Tawar / Jl. Prof. Dr. Hamka No. 2A** & **Koridor Bypass KM 9 / Kalumbuk**) + Local Padang FAQ + West Sumatra Tourism Hub.
  - **10 Clean Semantic URLs** synced via History API & SSR meta injection in `server.js`: `/`, `/hotel-padang`, `/grand-basko-hotel`, `/basko-city-resort`, `/mall-padang`, `/basko-city-mall`, `/basko-grand-mall`, `/padel-padang`, `/wisata-sumatera-barat`, `/basko-privilege`.
  - Dynamic SSR `<title>`, `<meta description>`, Open Graph, Twitter Card, `canonical`, `geo.region="ID-SB"`, `geo.placename="Padang"`, JSON-LD Schema.org (`Organization`, `Hotel`, `ShoppingCenter`, `SportsActivityLocation`, `TouristDestination`, `FAQPage`), `/sitemap.xml`, `/robots.txt`, and `public/favicon.svg`.
  - Vite code-splitting (`manualChunks`: `vendor-react`, `vendor-firebase`, `vendor-icons`).
- **Complete Production Booking, Availability, Membership & Inquiry Backend (Rev 13):**
  - `src/server/bookingService.js`: Authoritative server-side pricing engine, half-open hotel date overlap math `[checkIn, checkOut)`, cryptographic booking codes (`BSK-YYMM-XXXX`), Basko Privilege tier calculation (`Classic`/`Silver`/`Gold`/`Platinum`), and strict payload validation.
  - `src/lib/api.js`: Automatic Firebase Auth Bearer ID token helper (`apiFetch`).
  - **10 Live Express 5 + Firebase Admin SDK Endpoints in `server.js`:**
    1. `GET /api/health` — Firestore & Firebase Auth readiness + catalog counts.
    2. `GET /api/catalog` — Syncs 7 rooms + 122 scraped official mall tenants to Firestore `basko-group-db`.
    3. `GET /api/availability?checkIn&checkOut&propertyId` — Queries confirmed overlapping bookings in Firestore and returns live `remainingUnits` per room type.
    4. `POST /api/bookings/quote` — Authoritative server-side room/addon/discount/tax/Basko Privilege points calculator.
    5. `GET /api/bookings/verify?code&email` — Public E-Voucher verification requiring BOTH exact booking code AND matching guest email (zero PII exposure).
    6. `POST /api/bookings` (`requireAuth`) — **Atomic Firestore `runTransaction`**: checks overlapping room inventory (`409 Conflict` if full), computes authoritative price, writes 26-field booking doc matching `firestore.rules`, AND atomically credits `members/{uid}` points, nights, spend, and tier!
    7. `POST /api/bookings/:id/cancel` (`requireAuth`) — **Atomic Firestore `runTransaction`**: verifies owner & confirmed status, transitions `status -> 'cancelled'`, and rolls back earned points/nights/spend/tier on `members/{uid}`.
    8. `GET /api/my-bookings` (`requireAuth`) — Returns `{ bookings, inquiries, member }` for the authenticated user.
    9. `GET /api/membership/me` & `POST /api/membership/register` (`requireAuth`) — Persists `members/{uid}` in Firestore (backend-only collection via Admin SDK) including WhatsApp, Basko City Resort Mei 2027 RSVP, and one-time `+250` referral bonus.
    10. `POST /api/inquiries` & `DELETE /api/inquiries/:id` (`requireAuth`) — Server-validated Ballroom/MICE/Dining/Mall Leasing inquiry creation & owner-checked deletion.
- **Frontend Integration & Visual QC (10/10 Desktop `1440×900` & Mobile `390×844`, `0px` Overflow):**
  - Live per-date room inventory pills (`Tersedia X kamar` / `Sisa X kamar terakhir` / `Penuh di tanggal ini`) on all 7 room cards in `/hotel-padang`.
  - `BookingModal.jsx` shows live Basko Privilege points estimate, creates bookings atomically via `POST /api/bookings`, and displays earned points + `Salin Kode` on the E-Voucher.
  - `MyBookingsModal.jsx` supports atomic cancellation, inquiry deletion, and a public **`Cek E-Voucher`** verification tab.
  - `MembershipModal.jsx` persists profile/RSVP to Firestore and displays dynamic tier badge & real nights progress bar.
  - 122 scraped mall tenants paginated Anchor-first (12 cards + `"Tampilkan Semua 83 Gerai Resmi"` toggle).

---

## 2. Optional Future Enhancements (Post-Rev 13)

1. **Payment Gateway Integration (Midtrans / Xendit):** Wire real Snap/VA payment webhooks into `POST /api/bookings` once Basko Group provides merchant keys.
2. **Email / WhatsApp E-Voucher Dispatch:** Hook Resend/SendGrid or WhatsApp Business API after atomic booking confirmation in `server.js`.
3. **Admin Operations Dashboard:** Role-gated front-desk check-in/out & room inventory management panel.
4. **Custom Domain & Google Search Console:** Map `baskopadang.com` / `grandbaskohotel.com` and submit `/sitemap.xml`.

---

## 3. Strict User Rules & Constraints (DO NOT VIOLATE)

1. **NO Haluan / Media anywhere** — user explicitly requested twice to remove all Media/Haluan units and copy.
2. **Keep 2-column side-by-side unit pairs on BOTH Desktop AND 390px Mobile**, with **2 Hotels paired at the top** (`Grand Basko Hotel` | `Basko City Resort`).
3. **Do NOT put a booking search bar on the homepage** — booking engine appears only inside `/hotel-padang`.
4. **Keep homepage cards minimal & clean** — detailed descriptions appear on hover (`.unit-hover-reveal`).
5. **Keep the Metallic Basko Privilege Member Card** right between the KPI Strip and `Pilih Destinasi`.
6. **NEVER replace user-provided real photos with AI images** — keep `bcm-official-v9.jpg`, `bgm-official-v10.jpg`, `bpc-padel-indoor-v10.jpg`, `sumbar-airmanis-v12.jpg`, `sumbar-mentawai-v12.jpg`. Always bump versioned filenames if updating images.
7. **NEVER weaken `firestore.rules`** — already audited at 4/5 and deployed to `basko-group-db`.
8. **Firebase Auth Only** — use Google Sign-In via Firebase Auth (`verifyIdToken` on backend); no custom password/JWT auth.

---

## 4. Key Codebase Files

| File | Purpose |
|---|---|
| `server.js` | Express 5 full-stack server: SSR dynamic SEO/JSON-LD injection, `/sitemap.xml`, `/robots.txt`, and all 10 production booking/availability/membership/inquiry REST APIs backed by Firestore `basko-group-db` & Firebase Admin Auth. |
| `src/server/bookingService.js` | Pure server-side domain logic: authoritative quote calculator, date overlap engine, tier calculator, booking code generator, and strict payload validators. |
| `src/lib/api.js` | Client `apiFetch` helper attaching Firebase Auth Bearer ID tokens automatically. |
| `src/App.jsx` | Multi-route SPA (Beranda, Hotel & Resort with live Firestore availability, Basko Malls 122 tenants, BPC Padel, Pariwisata Sumbar) + synced Basko Privilege member card. |
| `src/data/seoRoutes.js` | Route definitions, Padang local SEO metadata, 2 Padang corridors, and local FAQ data. |
| `src/data/scrapedTenants.js` | 122 official scraped mall tenants (`83` Basko City Mall + `39` Basko Grand Mall). |
| `src/components/BookingModal.jsx` | 3-step booking flow backed by `POST /api/bookings` with points preview & E-Voucher copy. |
| `src/components/MyBookingsModal.jsx` | Reservations/inquiries manager (`POST /api/bookings/:id/cancel`, `DELETE /api/inquiries/:id`) + public `Cek E-Voucher` tab (`GET /api/bookings/verify`). |
| `src/components/MembershipModal.jsx` | 3-tab Basko Privilege modal backed by `GET/POST /api/membership/*` with dynamic tier progress. |
| `src/components/InquiryModal.jsx` | Ballroom/MICE/Bajamba/Mall Leasing inquiry modal backed by `POST /api/inquiries`. |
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
