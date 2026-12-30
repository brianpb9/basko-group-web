# Serah terima teknis — Basko Lifestyle

Situs live masih memakai versi lama (revisi 33). Kode di repo ini lebih baru dan belum dirilis; langkah rilis ada di `RILIS.md`, cara menjalankan dan pengaturan server ada di `README.md`.

- Live: https://basko-group-816019241839.asia-southeast1.run.app
- Google Cloud: project `upbeat-renderer-t4flp`, wilayah `asia-southeast1`, database Firestore `basko-group-db`
- Masuk: akun Google lewat Firebase Auth. Petugas = email di pengaturan `ADMIN_EMAILS`; kosong berarti tidak ada petugas.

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

## 3. Susunan server

`server.js` hanya merangkai. Isinya ada di `src/server/`:

| Berkas | Isi |
|---|---|
| `routes/*.js` | Satu berkas per bagian: membaca permintaan, memanggil alur, menjawab |
| `http/auth.js` | Siapa yang meminta: tamu, member, petugas. Batas transaksi per akun |
| `http/guards.js` | Header keamanan, batas permintaan per alamat internet, pembersih nama petugas |
| `http/shutdown.js` | Menyelesaikan permintaan berjalan sebelum server berhenti |
| `*Flow.js`, `loyalty.js` | Aturan bisnis dalam transaksi database: kamar, padel, event, voucher, struk, member, poin |
| `catalogStore.js`, `cache.js` | Data umum dan simpanan 30 detik |
| `paymentGateway.js`, `pmsOutbox.js` | Xendit, Duitku, dan sistem hotel |
| `backend.js`, `memoryFirestore.js` | Sambungan Firestore; pengganti di memori untuk demo dan tes |

Aturan yang mudah terlewat:

- Setiap jalur yang mengubah kamar, promo, atau event wajib memanggil `publicCache.clear(...)`. Kalau tidak, tamu melihat isi lama sampai 30 detik.
- Simpanan dan pembatas permintaan ada di memori satu server. Perintah deploy memakai `--max=1`; bila ditambah, perubahan petugas bisa terlambat tampil sampai 30 detik di server lain.
- Kolom angka dari petugas dibaca dengan `wholeNumber()`: kosong ditolak, bukan menjadi 0.

### Daftar 63 alamat API

**Umum** (`src/server/routes/catalog.js`)

- `GET /api/health`
- `GET /api/catalog`
- `GET /api/availability`
- `GET /api/promos`
- `POST /api/promo/validate`

**Reservasi kamar** (`src/server/routes/bookings.js`)

- `POST /api/bookings/quote`
- `POST /api/bookings/lookup`
- `POST /api/bookings` — wajib masuk
- `POST /api/bookings/:id/cancel` — wajib masuk
- `POST /api/admin/bookings/:id/mark-paid` — petugas
- `POST /api/admin/bookings/:id/mark-refunded` — petugas
- `POST /api/admin/bookings/:id/cancel` — petugas
- `POST /api/bookings/:id/checkin` — wajib masuk

**Pembayaran** (`src/server/routes/payments.js`)

- `GET /api/payment-methods`
- `GET /api/payments/:bookingId` — wajib masuk
- `POST /api/payments/:bookingId/simulate-paid` — wajib masuk
- `POST /api/webhooks/xendit`
- `POST /api/webhooks/duitku`

**Padel** (`src/server/routes/padel.js`)

- `GET /api/padel/slots`
- `POST /api/padel/bookings` — wajib masuk
- `POST /api/padel/bookings/:id/cancel` — wajib masuk
- `GET /api/padel/open-matches`
- `POST /api/padel/open-matches` — wajib masuk
- `POST /api/padel/open-matches/:id/join` — wajib masuk
- `POST /api/padel/waitlist` — wajib masuk
- `POST /api/admin/padel/:id/cancel` — petugas
- `POST /api/admin/padel/:id/mark-paid` — petugas
- `POST /api/admin/padel/:id/mark-refunded` — petugas
- `DELETE /api/admin/padel/open-matches/:id` — petugas
- `POST /api/admin/padel-waitlist/:id/contacted` — petugas

**Shuttle** (`src/server/routes/shuttle.js`)

- `GET /api/shuttle/availability`
- `POST /api/shuttle/book` — wajib masuk
- `POST /api/shuttle/:id/cancel` — wajib masuk
- `POST /api/admin/shuttle/:id/boarded` — petugas

**Member** (`src/server/routes/members.js`)

- `POST /api/admin/members` — petugas
- `PATCH /api/admin/members/:uid` — petugas
- `GET /api/membership/me` — wajib masuk
- `POST /api/membership/register` — wajib masuk

**Isi mal** (`src/server/routes/mall.js`)

- `GET /api/mall-promos`
- `GET /api/receipts/mine` — wajib masuk
- `POST /api/receipts/claim` — wajib masuk
- `POST /api/admin/receipts/:id/review` — petugas
- `GET /api/mall-events`
- `POST /api/events/:id/register` — wajib masuk
- `POST /api/events/:id/cancel` — wajib masuk
- `POST /api/admin/vouchers/redeem` — petugas
- `POST /api/admin/mall-promos` — petugas
- `PATCH /api/admin/mall-promos/:id` — petugas
- `DELETE /api/admin/mall-promos/:id` — petugas
- `POST /api/admin/mall-events` — petugas
- `PATCH /api/admin/mall-events/:id` — petugas
- `DELETE /api/admin/mall-events/:id` — petugas
- `POST /api/admin/receipts/:id/revoke` — petugas
- `GET /api/vouchers/mine` — wajib masuk
- `POST /api/vouchers/claim` — wajib masuk

**Pesanan Saya** (`src/server/routes/account.js`)

- `GET /api/my-bookings` — wajib masuk
- `POST /api/inquiries` — wajib masuk
- `DELETE /api/inquiries/:id` — wajib masuk

**Dashboard petugas** (`src/server/routes/admin.js`)

- `GET /api/admin/overview` — petugas
- `PATCH /api/admin/rooms/:roomId` — petugas
- `PATCH /api/admin/inquiries/:id` — petugas
- `GET /api/admin/export/:dataset` — petugas
- `GET /api/admin/bookings-export` — petugas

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

## 5. Pembayaran, petugas, dan sistem hotel

Nama pengaturannya ada di `README.md`. Kuncinya diisi pemilik sendiri dan tidak pernah ditulis di repo ini. Alamat notifikasi untuk penyedia pembayaran:

- Xendit: `<alamat situs>/api/webhooks/xendit`
- Duitku: `<alamat situs>/api/webhooks/duitku`

---

## 6. Peta berkas website

| Berkas | Isi |
|---|---|
| `src/App.jsx` | Kerangka halaman dan perpindahan halaman |
| `src/components/` | Satu berkas per layar atau jendela |
| `src/components/AdminDashboard.jsx` | Dashboard petugas |
| `src/data/` | Kamar, tenant, jadwal shuttle, level member, judul halaman |
| `src/lib/api.js` | Satu pintu ke API |
| `src/styles.css` | Semua gaya tampilan |
| `tests/` | `npm test`: aturan bisnis, API, webhook, dan ketahanan sistem |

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
*(Semua tes wajib lulus dan build tanpa peringatan sebelum deploy.)*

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
