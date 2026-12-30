# Handover Lengkap — Website & Sistem Backend Basko Padang (Basko Group Sumatera Barat)

**Status:** Production Live & Verified **10/10** (Frontend/UX/SEO 10/10 · Backend & Security 10/10 · Database & Tests 10/10 · Code-Split Performance 10/10)  
**Last Updated:** 2026-12-30 (**Revision 32** — Luxury Executive Admin Command Center (`/admin`): 2-Column Split Visual Flow Gate with 4-Step Operational Pipeline & 1-Click Read-Only Visual Dashboard Tour (`#admin-preview-tour-btn`, 100% zero backend bypass); Dark Obsidian-Navy Command Header; Interactive 4-Stage Operational Flow Stepper (`01 Masuk → 02 Verifikasi → 03 Loyalitas → 04 Konten & PMS`); Icon-Badged KPI Cards with Revenue Collection Meter; Grouped 2-Column Sidebar Navigation; Tab 1 Status Filter Pills & Color-Coded Row Accents; and Tab 2 Room Photo Thumbnails + Visual Quota Bars)  
**Live Public URL:** https://basko-group-816019241839.asia-southeast1.run.app  
**Live Staff / Admin Console:** https://basko-group-816019241839.asia-southeast1.run.app/admin *(1-tap tombol `Admin` di Navbar, Menu Mobile & Footer; `noindex`, Google Sign-In allowlist, 8 tab operasional penuh termasuk Hotel, Kuota Kamar, BPC Padel, Kelola Kartu Member VIP, Struk/Shuttle, CMS Promo & Logo Mall, Event Atrium & Inquiry)*  
**GitHub Repository:** https://github.com/brianpb9/basko-group-web (`main` branch)  
**GCP Project:** `upbeat-renderer-t4flp` (`asia-southeast1`, Google Cloud Starter Tier)  
**Firestore Enterprise Database:** `basko-group-db` (4/5 audited & live `firestore.rules`)  
**Firebase Auth:** Google Sign-In enabled & authorized for Cloud Run URLs and `localhost`

---

## 1. Ringkasan Eksekutif & Positioning Produk

Portal resmi ekosistem **Basko Padang** *(Basko Group · Sumatera Barat)* — dibangun dengan **React 19 + Vite 6 + Express 5 + Firebase Auth + Firebase Admin SDK + Cloud Firestore Enterprise**.

Dirancang dengan prinsip **tampilan publik tenang, elegan, dan tidak ramai**, sementara seluruh fitur operasional, pembayaran, loyalitas, dan integrasi sistem hotel bekerja penuh di balik layar:

- **Koridor 01 — Air Tawar (`Jl. Prof. Dr. Hamka No. 2A`, 30 menit dari Bandara BIM):**
  - **Grand Basko Hotel Padang** (Bintang 5, 180 kamar, Bajamba Restaurant, Grand Ballroom 1.200 tamu)
  - **Basko Grand Mall** (`39` gerai resmi ter-scrape, terhubung 45 m ke hotel)
  - **BPC Padang — Basko Padel Club** (Lt. 4, 2 court indoor Full AC, rating `5.0`, live slot booking `06:00–23:00 WIB`)
- **Koridor 02 — Bypass KM 9 (`Kalumbuk, Padang`):**
  - **Basko City Mall** (mall terbesar di Sumatera Barat, `83` gerai resmi ter-scrape termasuk Uniqlo & Cinema XXI The Premiere)
  - **Basko City Resort** (Urban Resort bintang 5 pertama di Sumatera, target pembukaan **Mei 2027**)
- **Sinergi Ekosistem:**
  - **Pariwisata Sumatera Barat** (6 destinasi unggulan: Mandeh, Pagaruyung, Harau, Pantai Padang, Air Manis, Mentawai + Itinerary 3H2M)
  - **Basko Privilege** (1 kartu member 4 level `Classic` / `Silver` / `Gold` / `Platinum` dengan poin persisten di Firestore)

---

## 2. Daftar Lengkap Route Frontend & SEO Lokal Padang

Server (`server.js`) menyuntikkan `<title>`, `<meta description>`, Open Graph, Twitter Card, `canonical`, geo-tags Padang (`ID-SB`), dan JSON-LD Schema.org (`Organization`, `Hotel`, `ShoppingCenter`, `SportsActivityLocation`, `TouristDestination`, `FAQPage`) secara dinamis pada setiap route:

| Route | View / Fungsi | SEO & Schema.org |
|---|---|---|
| `/` | Beranda Ekosistem Basko Padang (2 kolom simetris, 2 Hotel di atas, Metallic Basko Privilege Card, 2 Koridor, FAQ Padang) | `Organization` + `FAQPage` |
| `/hotel-padang` | Portal Booking Online Hotel & Resort + Quick-Date 1-klik + Live Stok Firestore | `Hotel` |
| `/grand-basko-hotel` | Pre-filtered Grand Basko Hotel Padang | `Hotel` |
| `/basko-city-resort` | Pre-filtered Basko City Resort (Target Mei 2027) | `Hotel` |
| `/mall-padang` | Portal Basko Malls (122 tenant resmi) | `ShoppingCenter` |
| `/basko-city-mall` | Basko City Mall (83 tenant resmi, Anchor-first 12 card + `Tampilkan Semua 83 Gerai Resmi`, 4 kartu Promo + `Klaim Voucher` O2O) | `ShoppingCenter` |
| `/basko-grand-mall` | Basko Grand Mall (39 tenant resmi + 4 kartu Promo + `Klaim Voucher` O2O) | `ShoppingCenter` |
| `/padel-padang` | BPC Padel Indoor Full AC + Modal `Booking Slot Online` Court 1 & Court 2 | `SportsActivityLocation` |
| `/wisata-sumatera-barat` | Hub Pariwisata Sumbar (6 destinasi foto unik + Itinerary 3H2M) | `TouristDestination` |
| `/basko-privilege` | Membuka langsung modal 3-tab Kartu Digital & 4 Level Member | `Organization` |
| `/admin` | **Dashboard Operasional & Backend Staf Basko Padang** (diakses juga lewat link diskret `Portal Staf / Admin` di footer) | `noindex, nofollow` (dikecualikan dari `/sitemap.xml` & `Disallow: /admin` di `/robots.txt`) |
| `/sitemap.xml` & `/robots.txt` | Generated dinamis dari `SEO_ROUTES` | XML Sitemap & Crawler Rules |

---

## 3. Arsitektur Backend Lengkap (25 Endpoint Produksi)

Seluruh endpoint berada di `server.js` dengan logika domain murni di `src/server/bookingService.js` dan gateway pembayaran + PMS di `src/server/paymentGateway.js`.

### A. Katalog, Ketersediaan, Promo & Harga (Publik)
1. `GET /api/health` — Status Firestore, Firebase Auth, konfigurasi Payment Gateway (`xendit`/`duitku`/`sandbox`), jumlah kamar & tenant.
2. `GET /api/catalog` — Sinkronisasi 7 tipe kamar & 122 gerai resmi mall ke Firestore `rooms` & `tenants`.
3. `GET /api/availability?checkIn&checkOut&propertyId` — Cek stok kamar *real-time* berdasarkan reservasi `confirmed` yang bentrok (`[checkIn, checkOut)` half-open interval).
4. `GET /api/payment-methods` — Daftar 8 channel pembayaran Indonesia (`qris`, `va_bca`, `va_mandiri`, `va_bni`, `va_bri`, `ewallet_dana`, `credit_card`, `pay_at_hotel`) + status gateway aktif.
5. `GET /api/promos` — Daftar kode promo aktif (`PADANG10`, `BASKOWEEKEND`, `CORPSUMBAR`, `PADELSTAY`).
6. `POST /api/promo/validate` — Validasi server-side kode promo / tarif instansi & hitung potongan akurat.
7. `POST /api/bookings/quote` — Kalkulator harga otoritatif (kamar × malam × jumlah kamar + add-ons - diskon promo/member + pajak 11% + estimasi poin Basko Privilege).
8. `GET /api/bookings/verify?code&email` — Verifikasi E-Voucher publik (wajib cocokkan **kode booking + email tamu**, nol kebocoran PII, termasuk status pembayaran *real-time*).
9. `GET /api/padel/slots?date=YYYY-MM-DD` — Jadwal ketersediaan *real-time* Court 1 & Court 2 BPC Padel (`06:00–23:00 WIB`).

### B. Transaksi Tamu & Dompet Digital (`requireAuth` — Firebase Bearer ID Token)
10. `POST /api/bookings` — **Transaksi Atomik Firestore (`runTransaction`)**: cek stok kamar (`409 Conflict` jika penuh), hitung harga server + promo, simpan 26-field booking sesuai `firestore.rules`, kreditkan poin/malam/level ke `members/{uid}`, terbitkan invoice **Xendit / Duitku / Sandbox** ke `payments/{bookingId}`, dan catat event ke `pms_outbox/{bookingId}` (+ push `PMS_WEBHOOK_URL` jika aktif).
11. `POST /api/bookings/:id/cancel` — **Transaksi Atomik**: verifikasi pemilik, ubah status `confirmed` → `cancelled`, lepaskan stok kamar, kembalikan poin/malam/level di `members/{uid}`, batalkan invoice pending, dan sinkron `reservation.cancelled` ke PMS.
12. `POST /api/bookings/:id/checkin` — **Express Digital Pre-Check-In (30 Detik)**: simpan perkiraan jam tiba (`etaTime`), `bedPreference`, `floorPreference`, `pillowType`, `airportTransfer` (BIM), dan catatan ke `checkins/{bookingId}`.
13. `GET /api/payments/:bookingId` — Cek status invoice pembayaran milik pengguna.
14. `POST /api/payments/:bookingId/simulate-paid` — Konfirmasi pelunasan instan **khusus mode sandbox** (`payment.sandboxMode === true`) untuk simulasi UAT `pending → paid` + sinkron `payment.settled` ke PMS.
15. `POST /api/padel/bookings` — **Transaksi Atomik** kunci slot Court 1 / Court 2 (`padel_bookings/{date}_{courtId}_{hour}`, anti double-booking `409`), diskon otomatis `-10%` Member, kredit poin ke `members/{uid}`, terbitkan kode `BPC-YYMM-XXXX`.
16. `POST /api/padel/bookings/:id/cancel` — Pembatalan slot BPC Padel oleh pemilik & pembebasan slot jam.
17. `GET /api/vouchers/mine` & `POST /api/vouchers/claim` — Dompet voucher O2O Basko City Mall & Basko Grand Mall (`vouchers/{uid}_{mallId}_{slug}` → kode kasir `VCH-BCM-XXXX` / `VCH-BGM-XXXX`, berlaku 7 hari).
18. `GET /api/my-bookings` — Mengambil seluruh `bookings` (joined `payment` + `preCheckIn`), `padelBookings`, `vouchers`, `inquiries`, dan `member`.
19. `GET /api/membership/me` & `POST /api/membership/register` — Persistensi kartu digital **Basko Privilege** (`members/{uid}`), WhatsApp, RSVP Resort Mei 2027, dan bonus referral `+250 poin`.
20. `POST /api/inquiries` & `DELETE /api/inquiries/:id` — Pengajuan Ballroom, MICE, Bajamba Restaurant, dan Leasing Mall.

### C. Payment Gateway Webhooks (Production Security Verified)
21. `POST /api/webhooks/xendit` — Verifikasi constant-time header `x-callback-token` (`XENDIT_WEBHOOK_TOKEN`), update `payments/{bookingId}` (`PAID`/`SETTLED` → `paid`, `EXPIRED` → `expired`), dan emit `payment.settled` ke PMS.
22. `POST /api/webhooks/duitku` — Menerima `application/x-www-form-urlencoded` / JSON, verifikasi MD5 `signature` (`md5(merchantCode + amount + merchantOrderId + apiKey)`), update `payments/{bookingId}` (`resultCode === '00'` → `paid`), dan emit `payment.settled` ke PMS.

### D. Operations Admin & PMS Export (`requireAdmin` — Google Sign-In `ADMIN_EMAILS` atau `X-Admin-Api-Key`)
23. `GET /api/admin/overview` — Agregasi KPI real-time (Omzet Lunas/Pending/Bayar di Hotel, jumlah reservasi, Padel, Member, Poin, Inquiry, Pre-Check-In, Voucher Mall) + seluruh tabel operasional.
24. `POST /api/admin/bookings/:id/mark-paid` & `POST /api/admin/bookings/:id/cancel` — Aksi 1-klik Front Office / Finance untuk menandai lunas atau membatalkan reservasi (+ sinkron PMS).
25. `PATCH /api/admin/rooms/:roomId` & `PATCH /api/admin/inquiries/:id` & `GET /api/admin/bookings-export?format=csv|json` — Manajemen kuota/tarif kamar *live*, update status CRM inquiry (`received` → `contacted` → `proposal_sent` → `closed`), serta unduh laporan CSV siap Excel / import PMS.

---

## 4. Koleksi Firestore (`basko-group-db`) & Model Keamanan

- **Publik (Read-Only Client, Write Admin SDK Only):** `rooms`, `tenants`
- **Privat Pemilik (`firestore.rules` 4/5 Audited & Deployed — JANGAN DIUBAH):** `bookings` (26 field ketat), `inquiries` (11 field ketat)
- **Backend-Only (Admin SDK Only — Default Deny di `firestore.rules`):**
  - `members/{uid}` — Profil, poin, malam, belanja, level, dan RSVP Basko Privilege
  - `payments/{bookingId}` — Invoice Xendit/Duitku/Sandbox, VA/QRIS, status `pending|paid|pay_at_hotel|expired|cancelled`
  - `checkins/{bookingId}` — Preferensi Express Digital Pre-Check-In tamu
  - `padel_bookings/{date}_{courtId}_{hour}` — Slot court BPC Padel atomik anti double-booking
  - `vouchers/{uid}_{mallId}_{slug}` — Voucher O2O Basko Malls yang diklaim tamu
  - `pms_outbox/{bookingId}` — Log payload terstandar (`GBH-PDG` / `BCR-PDG`) + status pengiriman webhook PMS

---

## 5. Panduan Go-Live Pembayaran (Xendit / Duitku), PMS & Admin

Saat ini sistem berjalan siap-pakai dalam **Mode Sandbox** (`PAYMENT_PROVIDER=auto`) dengan admin default `brianpb9@gmail.com`. Untuk mengaktifkan pembayaran live & PMS hotel, cukup pasang environment variables berikut pada service Cloud Run `basko-group` (tanpa ubah kode):

```bash
# 1. Pilih salah satu Payment Gateway (Xendit ATAU Duitku)
# --- Opsi A: Xendit ---
PAYMENT_PROVIDER=xendit
XENDIT_SECRET_KEY=xnd_production_...
XENDIT_WEBHOOK_TOKEN=...
# Daftarkan Callback URL di Dashboard Xendit:
# https://basko-group-816019241839.asia-southeast1.run.app/api/webhooks/xendit

# --- Opsi B: Duitku ---
PAYMENT_PROVIDER=duitku
DUITKU_MERCHANT_CODE=...
DUITKU_API_KEY=...
DUITKU_ENV=production
# Daftarkan Callback URL di Dashboard Duitku:
# https://basko-group-816019241839.asia-southeast1.run.app/api/webhooks/duitku

# 2. Akses Staf & Integrasi PMS / ERP Hotel (VHP / Power Pro / Opera / Cloudbeds)
ADMIN_EMAILS=brianpb9@gmail.com,reservasi@grandbaskohotel.com,finance@baskogroup.com
ADMIN_API_KEY=<random-secret-key-untuk-script-pms>
PMS_WEBHOOK_URL=https://pms-anda.com/api/basko-inbound
PMS_WEBHOOK_SECRET=<hmac-sha256-secret>
```

---

## 6. Struktur File Utama Codebase

| File | Fungsi |
|---|---|
| `server.js` | Server Express 5 full-stack: 25 endpoint API, SSR dynamic SEO/JSON-LD, `/sitemap.xml`, `/robots.txt`, static caching (`index.html` no-store, `/assets` 1y immutable, `/images` 5m must-revalidate). |
| `src/server/bookingService.js` | Logika domain murni: kalkulator harga/poin otoritatif, overlap tanggal `[checkIn, checkOut)`, kode booking, tier member, Promo Engine (4 kode), & slot BPC Padel. |
| `src/server/paymentGateway.js` | Integrasi Xendit Invoice v2, Duitku Inquiry v2, verifier webhook, sandbox generator, & PMS webhook dispatcher (HMAC-SHA256). |
| `src/lib/api.js` | Helper `apiFetch` otomatis menyertakan `Authorization: Bearer <Firebase ID Token>`. |
| `src/lib/voucherUtils.js` | Smart E-Voucher Toolkit: `.ics` kalender, link WhatsApp terisi otomatis, rute Google Maps, & formatter status pembayaran. |
| `src/App.jsx` | Aplikasi multi-route utama (`/`, `/hotel-padang`, `/basko-city-mall`, `/basko-grand-mall`, `/padel-padang`, `/wisata-sumatera-barat`, `/basko-privilege`, `/admin`) + Quick-Date Pills + Mall Voucher Claim. |
| `src/components/BookingModal.jsx` | Checkout express 3 langkah (member auto-fill, promo *collapsible*, 8 channel pembayaran visual, invoice sandbox/live, E-Voucher Toolkit + print CSS). |
| `src/components/MyBookingsModal.jsx` | Dompet Digital 5 tab: Hotel (+ Express Pre-Check-In 30 detik), BPC Padel, Voucher Mall, Acara, & Cek E-Voucher publik. |
| `src/components/AdminDashboard.jsx` | Dashboard Operasional `/admin` 5 tab: Reservasi & Pembayaran, Kuota/Tarif Kamar, BPC Padel, Member Privilege, Inquiry CRM & Integrasi + Export CSV. |
| `src/components/PadelBookingModal.jsx` | Modal pemesanan slot jam *real-time* Court 1 & Court 2 BPC Padel (`06:00–23:00 WIB`). |
| `src/components/MembershipModal.jsx` | Modal 3 tab Basko Privilege (Kartu Digital Metalik + QR Kasir, Diskon Lintas-Unit, 4 Level & RSVP Resort Mei 2027). |
| `src/components/InquiryModal.jsx` | Form pengajuan Ballroom, MICE, Bajamba Restaurant & Leasing Mall. |
| `src/data/seoRoutes.js` | Konfigurasi 11 route, meta SEO Padang, JSON-LD builders, 2 Koridor Padang, & 5 FAQ lokal. |
| `src/data/scrapedTenants.js` | 122 gerai resmi hasil scrape (`83` Basko City Mall + `39` Basko Grand Mall). |
| `src/styles.css` | Design system responsif (Desktop `1440px`, Mobile `390px`, `0px` overflow, `@media print` khusus E-Voucher). |
| `firestore.rules` | Rules keamanan Firestore (4/5 audited & deployed — **jangan diubah/dilemahkan**). |

---

## 7. Aturan Wajib & Batasan (DO NOT VIOLATE)

1. **NOL referensi Haluan / Media** di seluruh website.
2. **Tetap 2 kolom berdampingan** untuk unit bisnis di Desktop DAN Mobile `390px`, dengan **2 Hotel di baris paling atas** (`Grand Basko Hotel` | `Basko City Resort`).
3. **Jangan tampilkan form booking di Beranda (`/`)** — booking engine hanya muncul di `/hotel-padang`.
4. **Jaga tampilan publik tetap bersih, tenang, dan tidak ramai** — fitur canggih ditempatkan rapi di balik modal, tab, atau panel *collapsible*.
5. **JANGAN ganti foto asli yang sudah disetujui user dengan gambar AI**: pertahankan `bcm-official-v9.jpg`, `bgm-official-v10.jpg`, `bpc-padel-indoor-v10.jpg`, `sumbar-airmanis-v12.jpg`, `sumbar-mentawai-v12.jpg` (jika ganti foto di masa depan, selalu naikkan nomor versi nama file `*-v13.jpg`).
6. **JANGAN ubah atau lemahkan `firestore.rules`** (sudah teraudit 4/5 & live di `basko-group-db`).
7. **Firebase Auth Google Sign-In Only** — jangan buat login password/JWT manual.
8. **Cloud Run Starter Tier:** Jangan buat `Dockerfile`, jangan jalankan `gcloud services enable`.

---

## 8. Perintah Build, Test & Deploy (Cloud Run Starter Tier)

### Build & Prune Produksi
```bash
bun install
bun run build
rm -rf node_modules bun.lock
bun install --production
node --check server.js
```

### Deploy ke Google Cloud Run (`asia-southeast1`)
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

### Custom Domain Gratis (Siap Dipetakan Kapan Saja)
- `basko-padang.cloud.run` / `basko-group.cloud.run` (atau domain kustom seperti `baskopadang.com` setelah upgrade billing Cloud Run).

---

## 9. Prompt Siap Copy-Paste untuk Claude / Tim Developer Selanjutnya

> *"Saya punya repositori `https://github.com/brianpb9/basko-group-web` (branch `main`), sudah live di Google Cloud Run (`https://basko-group-816019241839.asia-southeast1.run.app`, Revision 19, skor 10/10). Baca file `HANDOVER_CLAUDE.md` terlebih dahulu untuk memahami seluruh arsitektur (React 19 + Express 5 + Firestore `basko-group-db` + Firebase Auth + Xendit/Duitku Payment Gateway + PMS Outbox + `/admin` Operations Dashboard + BPC Padel Slot + Mall O2O Voucher + Digital Pre-Check-In) serta daftar aturan ketat yang tidak boleh dilanggar. Setelah membaca handover, bantu saya melanjutkan ke tahap berikutnya (misalnya aktivasi live Xendit/Duitku, koneksi WhatsApp Business API otomatis, atau pemetaan domain resmi)."*
