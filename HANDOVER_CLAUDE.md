# Handover Lengkap untuk Claude — Website & Sistem Backend Basko Padang (Basko Group Sumatera Barat)

**Status:** Production Live & Verified **10/10** (Visual & UX 10/10 · Booking & Payment Flow 10/10 · Admin Command Center 10/10 · Backend & Security 10/10 · Database & Tests 10/10 · Code-Split Performance 10/10)  
**Active Revision:** **Revision 33** (`basko-group-00033-8hw`, 100% traffic)  
**Last Updated:** 2026-12-30  
**Live Public URL:** https://basko-group-816019241839.asia-southeast1.run.app  
**Live Executive Admin Console:** https://basko-group-816019241839.asia-southeast1.run.app/admin *(1-klik tombol `Admin` di Navbar Desktop, Menu Mobile & Footer Gold Pill; termasuk tombol `Lihat Preview Visual Dashboard (8 Tab)` mode read-only)*  
**GitHub Repository:** https://github.com/brianpb9/basko-group-web (`main` branch)  
**GCP Project:** `upbeat-renderer-t4flp` (`asia-southeast1`, Google Cloud Starter Tier)  
**Firestore Enterprise Database:** `basko-group-db` (4/5 audited & live `firestore.rules` — **JANGAN DIUBAH**)  
**Firebase Auth:** Google Sign-In aktif & terotorisasi untuk Cloud Run URL + `localhost`

---

## 1. Ringkasan Eksekutif & Positioning Ekosistem Basko Padang

Portal resmi ekosistem **Basko Padang** *(Basko Group · Sumatera Barat)* — dibangun full-stack menggunakan **React 19 + Vite 6 (code-split `React.lazy`) + Express 5 + Firebase Auth + Firebase Admin SDK + Cloud Firestore Enterprise**.

Seluruh properti difokuskan pada **ekosistem Basko Group di Kota Padang & Pariwisata Sumatera Barat** (tanpa unit Haluan/Media):

- **Koridor 01 — Air Tawar (`Jl. Prof. Dr. Hamka No. 2A`, 30 menit dari Bandara BIM):**
  - **Grand Basko Hotel Padang** — Bintang 5, 180 kamar, Bajamba Restaurant, Kolam Renang Resort, Grand Ballroom 1.200 tamu.
  - **Basko Grand Mall** — `39` gerai resmi ter-scrape, terhubung 45 m langsung ke hotel.
  - **BPC Padang — Basko Padel Club** — Lantai 4, 2 court indoor Full AC, rating `5.0`, booking slot *real-time* ala Courtside (`06:00–23:00 WIB`, multi-jam `1–4 Jam`, sewa raket/bola/coach, split-bill 4 orang, Open Play & Waitlist Bell).
- **Koridor 02 — Bypass KM 9 (`Kalumbuk, Padang`):**
  - **Basko City Mall** — Mall terbesar di Sumatera Barat (`83` gerai resmi ter-scrape termasuk Uniqlo, Matahari, Cinema XXI The Premiere, Digimap, dll.), peta lantai interaktif, klaim voucher O2O & klaim struk belanja → poin.
  - **Basko City Resort** — Urban Resort bintang 5 pertama di Sumatera (target pembukaan **Mei 2027**, dilengkapi RSVP VIP).
- **Konektivitas & Loyalitas Lintas Unit:**
  - **Basko Free Shuttle (GRATIS)** — Armada Executive HiAce 14 kursi menghubungkan **Grand Basko Hotel / BGM ⇄ Basko City Mall** tiap jam tertentu dengan jadwal live WIB, reservasi kursi *real-time*, & Digital Boarding Pass (`SHL-YYMM-XXXX`) + QR.
  - **Basko Privilege** — 1 kartu loyalitas 4 level (`Classic` / `Silver` / `Gold` / `Platinum`) dengan visual **Kartu Fisik Metal Nano Banana** (`basko-privilege-card-v20.jpg`), QR Kasir deterministik, poin persisten lintas unit, dan bonus referral `+250 poin`.
  - **Pariwisata Sumatera Barat** — 6 destinasi unggulan (*Mandeh, Istano Basa Pagaruyung, Lembah Harau, Pantai Padang, Pantai Air Manis, Kepulauan Mentawai*) + Itinerary 3H2M.

---

## 2. Daftar Route Frontend & SEO Lokal Padang

Server (`server.js`) menyuntikkan `<title>`, `<meta description>`, Open Graph, Twitter Card, `canonical`, geo-tags Padang (`ID-SB`), dan JSON-LD Schema.org (`Organization`, `Hotel`, `ShoppingCenter`, `SportsActivityLocation`, `TouristDestination`, `FAQPage`) secara dinamis pada setiap route:

| Route | View / Fungsi Utama | SEO & Schema.org |
|---|---|---|
| `/` | Beranda Visual-First: Hero, 2 kolom unit bisnis (2 Hotel di atas, tanpa form booking), **Galeri Bento 5 Foto**, **Pita Sinergi Gelap Obsidian-Navy**, **3 Kartu Promo Foto**, **2 Koridor Berfoto + Basko Free Shuttle**, & FAQ Padang | `Organization` + `FAQPage` |
| `/hotel-padang` | Portal Booking Online ala IHG/Accor/Traveloka: Quick-Date 1-klik, Bandingkan Kamar Side-by-Side (`RoomCompareDrawer`), Live Stok Firestore, Checkout 3-langkah Xendit/Duitku, & E-Voucher + SVG QR | `Hotel` |
| `/grand-basko-hotel` | Pre-filtered Grand Basko Hotel Padang | `Hotel` |
| `/basko-city-resort` | Pre-filtered Basko City Resort (Target Mei 2027) | `Hotel` |
| `/mall-padang` | Portal Basko Malls (`122` tenant resmi) | `ShoppingCenter` |
| `/basko-city-mall` | Basko City Mall (`83` tenant resmi + logo SVG & link website brand, Peta Lantai Interaktif, Promo CMS + `Klaim Voucher` O2O, & `Klaim Poin Struk Belanja`) | `ShoppingCenter` |
| `/basko-grand-mall` | Basko Grand Mall (`39` tenant resmi + logo SVG, Peta Lantai, Promo CMS + Voucher O2O, & Struk → Poin) | `ShoppingCenter` |
| `/padel-padang` | BPC Padel Indoor Full AC: Kalender 7 hari, Multi-Jam `1–4 Jam` atomik, Add-on Raket/Bola/Coach, Split-Bill 4 Orang, **Open Play / Cari Teman Main**, & **Waitlist Bell** | `SportsActivityLocation` |
| `/wisata-sumatera-barat` | Hub Pariwisata Sumbar (6 destinasi berfoto unik + Itinerary 3H2M) | `TouristDestination` |
| `/basko-privilege` | Membuka langsung modal 3-tab Kartu Fisik Metal Nano Banana + QR Kasir, Diskon Lintas-Unit, & 4 Level | `Organization` |
| `/admin` | **Executive Admin Command Center (8 Tab Operasional)** — Gerbang Split 2-kolom dengan alur 4-tahap + tombol **`Lihat Preview Visual Dashboard (8 Tab)`** (read-only) & login Google Staf | `noindex, nofollow` (`Disallow: /admin` di `/robots.txt`) |
| `/sitemap.xml` & `/robots.txt` | Generated dinamis dari `SEO_ROUTES` | XML Sitemap & Crawler Rules |

---

## 3. Arsitektur Backend Lengkap (53 Endpoint Produksi di `server.js`)

Seluruh endpoint memiliki HTTP Security Headers (`HSTS`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Permissions-Policy`), sliding-window rate limiter (`writeRateLimit`), CSV formula-injection guard (`csvSafeCell`), serta strict JSON `404` guard untuk rute `/api/*` yang tidak dikenal.

### A. Publik — Katalog, Stok, Harga, Shuttle, Padel & Konten Mall (13 Endpoint)
1. `GET /api/health` — Status server, Firestore, Firebase Auth, Payment Gateway (`xendit`/`duitku`/`sandbox`), jumlah kamar (`7`) & tenant (`122`).
2. `GET /api/payment-methods` — 8 channel pembayaran Indonesia (`qris`, `va_bca`, `va_mandiri`, `va_bni`, `va_bri`, `ewallet_dana`, `credit_card`, `pay_at_hotel`).
3. `GET /api/catalog` — Sinkronisasi 7 tipe kamar & 122 gerai resmi mall dari/ke Firestore `rooms` & `tenants`.
4. `GET /api/availability?checkIn&checkOut&propertyId` — Cek stok kamar *real-time* (`[checkIn, checkOut)` half-open overlap).
5. `GET /api/promos` — Daftar 4 kode promo aktif (`PADANG10`, `BASKOWEEKEND`, `CORPSUMBAR`, `PADELSTAY`).
6. `POST /api/promo/validate` — Validasi server-side kode promo / tarif corporate.
7. `POST /api/bookings/quote` — Kalkulator harga otoritatif (kamar, malam, add-on/bundling ekosistem, promo, pajak 11%, estimasi poin).
8. `GET /api/bookings/verify?code&email` — Verifikasi E-Voucher publik (wajib cocokkan kode + email tamu, nol kebocoran PII).
9. `GET /api/padel/slots?date=YYYY-MM-DD` — Jadwal ketersediaan Court 1 & Court 2 (`06:00–23:00 WIB`).
10. `GET /api/padel/open-matches` — Daftar match Open Play / Cari Teman Main BPC Padel.
11. `GET /api/shuttle/availability?date=YYYY-MM-DD` — Sisa kursi real-time armada Executive HiAce (kapasitas `14` kursi per keberangkatan).
12. `GET /api/mall-promos?mallId=` — Daftar promo & logo tenant aktif (dari Firestore `mall_promos`).
13. `GET /api/mall-events?mallId=` — Daftar jadwal event atrium mall (dari Firestore `mall_events`).

### B. Transaksi Tamu & Dompet Digital (`requireAuth` — Firebase Bearer ID Token, 20 Endpoint)
14. `POST /api/bookings` — **Transaksi Atomik Firestore (`runTransaction`)**: cek stok (`409` jika penuh), hitung harga server, simpan 26-field booking sesuai `firestore.rules`, kreditkan poin/malam/level ke `members/{uid}`, terbitkan invoice **Xendit / Duitku / Sandbox** ke `payments/{bookingId}`, dan tulis event `pms_outbox/{bookingId}` (+ push `PMS_WEBHOOK_URL` jika aktif).
15. `POST /api/bookings/:id/cancel` — Transaksi atomik batal reservasi, lepas kuota kamar, kembalikan poin/malam/tier, batalkan invoice pending, & sinkron PMS.
16. `POST /api/bookings/:id/checkin` — Express Digital Pre-Check-In 30 detik (`checkins/{bookingId}`).
17. `GET /api/payments/:bookingId` — Cek status invoice pembayaran milik tamu.
18. `POST /api/payments/:bookingId/simulate-paid` — Pelunasan instan **khusus mode sandbox** untuk UAT `pending → paid` + sinkron PMS.
19. `POST /api/padel/bookings` — Transaksi atomik multi-jam (`1–4 Jam`) Court 1/2, add-on raket/bola/coach, diskon `-10%` member, kredit poin, kode `BPC-YYMM-XXXX`.
20. `POST /api/padel/bookings/:id/cancel` — Pembatalan booking Padel oleh pemilik & lepas semua slot jam anak (`parentSlotId`).
21. `POST /api/padel/open-matches` — Buat match Open Play baru.
22. `POST /api/padel/open-matches/:id/join` — Gabung atomik ke match Open Play (+`25` poin member).
23. `POST /api/padel/waitlist` — Daftar antrean Waitlist Bell saat slot penuh.
24. `POST /api/shuttle/book` — Transaksi atomik reservasi kursi Basko Free Shuttle (maks. 14 kursi/trip), terbitkan Boarding Pass `SHL-YYMM-XXXX`.
25. `POST /api/shuttle/:id/cancel` — Pembatalan kursi Free Shuttle oleh penumpang.
26. `GET /api/receipts/mine` & `POST /api/receipts/claim` — Klaim struk belanja BCM/BGM menjadi poin Basko Privilege (anti duplikat per nomor struk).
27. `GET /api/vouchers/mine` & `POST /api/vouchers/claim` — Dompet voucher O2O mall (`VCH-BCM-XXXX` / `VCH-BGM-XXXX`).
28. `GET /api/my-bookings` — Agregasi seluruh `bookings`, `padelBookings`, `shuttleReservations`, `mallReceipts`, `vouchers`, `inquiries`, dan `member`.
29. `GET /api/membership/me` & `POST /api/membership/register` — Aktivasi & update kartu **Basko Privilege** + bonus referral `+250 poin`.
30. `POST /api/inquiries` & `DELETE /api/inquiries/:id` — Pengajuan Ballroom, MICE, Bajamba Restaurant & Leasing Mall.

### C. Payment Gateway Webhooks (2 Endpoint)
31. `POST /api/webhooks/xendit` — Verifikasi constant-time `x-callback-token`, update `payments/{bookingId}` → `paid`/`expired`, emit `payment.settled` ke PMS.
32. `POST /api/webhooks/duitku` — Verifikasi MD5 signature (`merchantCode + amount + merchantOrderId + apiKey`), update `payments/{bookingId}`, emit `payment.settled` ke PMS.

### D. Executive Admin Command Center & PMS Export (`requireAdmin` — Google `ADMIN_EMAILS` / `X-Admin-Api-Key`, 18 Endpoint)
33. `GET /api/admin/overview` — Agregasi KPI real-time & seluruh 8 dataset operasional.
34. `POST /api/admin/bookings/:id/mark-paid` & `POST /api/admin/bookings/:id/cancel` — Pelunasan 1-klik & pembatalan kamar + sinkron PMS.
35. `PATCH /api/admin/rooms/:roomId` — Update kuota & tarif dasar kamar *real-time*.
36. `POST /api/admin/padel/:id/cancel` — Pembatalan booking BPC Padel oleh admin & lepas semua slot jam secara atomik.
37. `POST /api/admin/padel-waitlist/:id/contacted` — Toggle status antrean Waitlist (`waiting` ⇄ `contacted`).
38. `POST /api/admin/members` — Terbitkan kartu VIP **Basko Privilege** baru langsung oleh staf (`Classic/Silver/Gold/Platinum`, poin awal, auto kode `BSK-...`).
39. `PATCH /api/admin/members/:uid` — Edit level kartu, set/tambah saldo poin (`points` / `pointsDelta`), RSVP Resort, atau data kontak member.
40. `POST /api/admin/receipts/:id/revoke` — Audit & tarik kembali poin struk belanja mall secara atomik jika tidak valid/duplikat.
41. `POST /api/admin/shuttle/:id/boarded` — Check-in boarding penumpang Free Shuttle (`confirmed` ⇄ `boarded`).
42. `POST /api/admin/mall-promos`, `PATCH /api/admin/mall-promos/:id`, `DELETE /api/admin/mall-promos/:id` — CMS penuh Promo & Logo Tenant Mall.
43. `POST /api/admin/mall-events`, `PATCH /api/admin/mall-events/:id`, `DELETE /api/admin/mall-events/:id` — CMS penuh Event Atrium Mall.
44. `PATCH /api/admin/inquiries/:id` — Update pipeline CRM inquiry (`received` → `contacted` → `proposal_sent` → `closed`).
45. `GET /api/admin/bookings-export?format=csv|json` & `GET /api/admin/export/:dataset?format=csv|json` — Export CSV/JSON aman anti formula-injection untuk `bookings`, `padel`, `waitlist`, `members`, `receipts`, `shuttle`, dan `inquiries`.

---

## 4. Koleksi Firestore (`basko-group-db`) & Keamanan

- **Publik (Read-Only Client, Write Admin SDK Only):** `rooms`, `tenants`
- **Privat Pemilik (`firestore.rules` 4/5 Audited & Deployed — JANGAN DIUBAH):** `bookings` (26 field ketat), `inquiries` (11 field ketat)
- **Backend-Only (Admin SDK Only — Default Deny di Client Rules):**
  - `members/{uid}` · `payments/{bookingId}` · `checkins/{bookingId}` · `pms_outbox/{bookingId}`
  - `padel_bookings/{date}_{courtId}_{hour}` · `padel_open_matches/{id}` · `padel_waitlist/{id}`
  - `shuttle_reservations/{id}` · `mall_receipts/{mallId}_{receiptKey}` · `vouchers/{uid}_{mallId}_{slug}`
  - `mall_promos/{id}` · `mall_events/{id}`

---

## 5. Panduan Go-Live Pembayaran Live, Staf Admin & PMS (Tanpa Ubah Kode)

Saat ini sistem beroperasi penuh dalam **Mode Sandbox** (`PAYMENT_PROVIDER=auto`) dengan admin default `brianpb9@gmail.com`. Untuk aktivasi produksi Rupiah live & tim staf, cukup tambahkan environment variables berikut pada service Cloud Run `basko-group`:

```bash
# 1. Payment Gateway (Pilih Xendit ATAU Duitku)
# --- Opsi A: Xendit ---
PAYMENT_PROVIDER=xendit
XENDIT_SECRET_KEY=xnd_production_...
XENDIT_WEBHOOK_TOKEN=...
# Webhook URL di Dashboard Xendit:
# https://basko-group-816019241839.asia-southeast1.run.app/api/webhooks/xendit

# --- Opsi B: Duitku ---
PAYMENT_PROVIDER=duitku
DUITKU_MERCHANT_CODE=...
DUITKU_API_KEY=...
DUITKU_ENV=production
# Callback URL di Dashboard Duitku:
# https://basko-group-816019241839.asia-southeast1.run.app/api/webhooks/duitku

# 2. Akses Tim Staf / Manajemen Admin & PMS Hotel
ADMIN_EMAILS=brianpb9@gmail.com,reservasi@grandbaskohotel.com,finance@baskogroup.com
ADMIN_API_KEY=<random-secret-untuk-integrasi-pms>
PMS_WEBHOOK_URL=https://pms-hotel-anda.com/api/basko-inbound
PMS_WEBHOOK_SECRET=<hmac-sha256-secret>
```

---

## 6. Peta File Utama Codebase

| File | Fungsi |
|---|---|
| `server.js` | Server Express 5: 53 endpoint API, security headers, rate-limiter, dynamic SSR SEO/JSON-LD, `/sitemap.xml`, `/robots.txt`, static cache policy. |
| `src/server/bookingService.js` | Domain logic murni: harga/pajak/poin hotel, overlap `[checkIn, checkOut)`, promo engine, tier member, Courtside multi-slot Padel quote, Open Play seeds, kode Shuttle. |
| `src/server/paymentGateway.js` | Xendit Invoice v2, Duitku v2, webhook verifiers, sandbox generator, & PMS webhook dispatcher (HMAC-SHA256). |
| `src/App.jsx` | Shell utama multi-route + Visual-First Beranda (Bento 5 foto, Dark Synergy Band, Photo Promos, Photo Corridors) + code-split `React.lazy` modals & `/admin`. |
| `src/components/AdminDashboard.jsx` | **Executive Admin Command Center (8 Tab)**: Split Gate + Preview Mode, Dark Command Banner + `Cetak Shift`, 4-Step Pipeline, Icon KPIs + Revenue Meter, Sidebar 3 grup, Tab 1–8 lengkap. |
| `src/data/adminPreviewData.js` | Data 4-tahap alur operasional & dataset simulasi read-only untuk tombol `Lihat Preview Visual Dashboard (8 Tab)`. |
| `src/components/BookingModal.jsx` | Checkout hotel 3 langkah ala IHG/Accor/Traveloka, 8 channel bayar, E-Voucher + SVG QR + `.ics` + print CSS. |
| `src/components/RoomCompareDrawer.jsx` | Perbandingan spesifikasi & tarif kamar side-by-side. |
| `src/components/PadelBookingModal.jsx` & `PadelOpenPlayBoard.jsx` | Booking Padel ala Courtside (7 hari, 1–4 jam, add-ons, split-bill 4 orang, Waitlist Bell) & papan Open Play. |
| `src/components/ShuttleScheduleBar.jsx` | Jadwal WIB live Basko Free Shuttle + foto armada asli (`basko-free-shuttle.jpg`) + reservasi kursi & Boarding Pass QR. |
| `src/components/MallFloorMap.jsx` & `ReceiptClaimModal.jsx` | Peta lantai interaktif BCM/BGM & klaim struk belanja → poin Basko Privilege. |
| `src/components/MembershipModal.jsx` & `QrBadge.jsx` | Kartu Fisik Metal Nano Banana (`basko-privilege-card-v20.jpg`), 4 level member, & generator SVG QR 21×21 deterministik. |
| `src/components/MyBookingsModal.jsx` & `InquiryModal.jsx` | Dompet Digital terpadu (Hotel + Pre-Check-In, Padel, Free Shuttle, Voucher, Struk, Inquiry) & form MICE/Leasing. |
| `src/data/seedData.js`, `scrapedTenants.js`, `tenantBrands.js`, `shuttleSchedule.js`, `seoRoutes.js` | Seluruh data terverifikasi (`122` tenant resmi, `28+` SVG logo preset, `50+` brand URL, jadwal shuttle, SEO routes & FAQ). |
| `src/styles.css` | Design system lengkap (Desktop `1440px`, Mobile `390px`, `0px` overflow, `@media print` untuk E-Voucher & Shift Report Admin). |
| `tests/backend.test.js` | `10/10` unit & integrity tests (date math, tier, quote, gateway/webhook, catalog/disk assets, Courtside Padel, Shuttle WIB, Open Play, dan **static `MEDIA.<key>` guard**). |
| `firestore.rules` | Security rules Firestore (4/5 audited & live — **JANGAN DIUBAH**). |

---

## 7. Aturan Wajib & Batasan (DO NOT VIOLATE)

1. **NOL referensi Haluan / Media** di seluruh website & data.
2. **Tetap 2 kolom berdampingan** untuk kartu unit bisnis di Desktop DAN Mobile `390px`, dengan **2 Hotel di baris paling atas** (`Grand Basko Hotel` | `Basko City Resort`).
3. **Jangan tampilkan form booking di Beranda (`/`)** — form booking hanya di `/hotel-padang`.
4. **Jaga visual tetap kaya foto, elegan, tenang, dan tidak penuh teks monoton** (pertahankan Bento Gallery, Dark Synergy Band, Photo Promos, Photo Corridors).
5. **JANGAN ganti foto asli/approved user:** pertahankan `bcm-official-v9.jpg`, `bgm-official-v10.jpg`, `bpc-padel-indoor-v10.jpg`, `sumbar-airmanis-v12.jpg`, `sumbar-mentawai-v12.jpg`, `basko-privilege-card-v20.jpg` (Kartu Metal Nano Banana), dan `basko-free-shuttle.jpg`.
6. **JANGAN ubah atau lemahkan `firestore.rules`** (sudah teraudit 4/5 & live di `basko-group-db`).
7. **Firebase Auth Google Sign-In Only** — dilarang membuat custom password/JWT login.
8. **Cloud Run Starter Tier:** JANGAN buat `Dockerfile`, JANGAN jalankan `gcloud services enable`, selalu deploy dengan flag Starter Tier di bawah.
9. **Jaga main bundle `< 500 kB`:** Pertahankan `React.lazy` untuk modal berat & `AdminDashboard` (saat ini main chunk `395.45 kB` / `109.84 kB` gzip).

---

## 8. Perintah Test, Build & Deploy (Cloud Run Starter Tier)

### 1) Test, Build & Prune Produksi
```bash
npm test && bun install && bun run build && rm -rf node_modules bun.lock && bun install --production && node --check server.js
```
*(Wajib `10/10` unit tests PASS dan `0` warning build sebelum deploy.)*

### 2) Deploy ke Google Cloud Run (`asia-southeast1`)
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

### 3) Custom Domain Gratis (Siap Dipetakan Kapan Saja)
- Tersedia domain gratis `.cloud.run` (mis. `basko-padang.cloud.run` / `basko-group.cloud.run`), atau domain resmi `baskopadang.com` setelah upgrade billing GCP.

---

## 9. Prompt Siap Copy-Paste untuk Claude

Salin dan tempel prompt berikut ke Claude saat ingin melanjutkan pengembangan:

> *"Saya punya proyek produksi **Basko Padang** (Basko Group Sumatera Barat) di repositori GitHub `https://github.com/brianpb9/basko-group-web` (branch `main`), sudah live & terverifikasi 10/10 di Google Cloud Run (`https://basko-group-816019241839.asia-southeast1.run.app`, **Revision 33** `basko-group-00033-8hw`).*
>
> *Tolong baca file `HANDOVER_CLAUDE.md` di root repo terlebih dahulu sebelum melakukan perubahan apa pun agar kamu paham seluruh arsitektur (React 19 + Vite 6 code-split + Express 5 + 53 API endpoints + Cloud Firestore Enterprise `basko-group-db` + Firebase Auth + Xendit/Duitku Payment Gateway + PMS Outbox + Executive Admin Command Center 8 Tab `/admin` + Courtside Padel + Basko Free Shuttle + Basko Privilege VIP Metal Card + 122 Tenant Mall & CMS), perintah build/deploy Starter Tier, serta 9 aturan ketat yang tidak boleh dilanggar (`firestore.rules` jangan diubah, nol Haluan/Media, 2 kolom unit bisnis & 2 hotel di atas, foto asli jangan diganti, `npm test` 10/10 wajib PASS).*
>
> *Setelah membaca `HANDOVER_CLAUDE.md`, konfirmasi pemahamanmu secara singkat lalu bantu saya melanjutkan ke tahap berikutnya: [tulis kebutuhan Anda di sini, misal: aktivasi live Xendit/Duitku, tambah akun staf di `ADMIN_EMAILS`, integrasi WhatsApp Business API otomatis, atau pemetaan domain resmi]."*
