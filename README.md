# Basko Group — Official Ecosystem & Hospitality Portal

Portal resmi ekosistem multi-bisnis **Basko Group** di Padang, Sumatera Barat — mengintegrasikan layanan perhotelan bintang lima, resort urban baru, pusat perbelanjaan, arena padel indoor Full AC, program keanggotaan **Basko Privilege**, serta gerbang pariwisata Sumatera Barat dalam satu platform web modern.

## Live Deployment
- **Cloud Run (Production):** https://basko-group-816019241839.asia-southeast1.run.app

## Unit Bisnis & Fitur Utama

1. **Hospitality & Resort (Online Booking Engine)**
   - **Grand Basko Hotel Padang** — 180 kamar & suite bintang 5, Bajamba Restaurant, Grand Ballroom 1.200 tamu, akses langsung 45 m ke Basko Grand Mall & BPC Padel.
   - **Basko City Resort** — Urban resort bintang 5 pertama di Sumatera (Lantai 3 & 4 kawasan Basko City Mall, target pembukaan Mei 2027) dengan rooftop infinity pool & pre-booking perdana.
   - Mesin reservasi online ala IHG / Accor lengkap dengan pilihan paket tarif (*Room Only*, *Sarapan Bajamba*, *Tarif Member -12%*, *Stay & Shop*), kalkulasi malam real-time, serta penyimpanan riwayat pesanan ke **Cloud Firestore** & **Firebase Auth (Google Sign-In)**.

2. **Basko Malls (122 Tenant Resmi Hasil Scraping)**
   - **Basko City Mall** (`83` tenant resmi dari `baskocitymall.com/shop/`): Uniqlo, Cinema XXI & The Premiere, Hypermart, Informa Electronics, Adidas, Skechers, Fore Coffee, Sociolla, Funworld Bowling, dll.
   - **Basko Grand Mall** (`39` tenant resmi dari `baskograndmall.com/front-store/index`): Matahari Department Store, Digimap, Foodmart Fresh, J.CO, Miniso, Timezone, Solaria, KFC, dll.
   - Dilengkapi pencarian tenant instan, filter per lantai (`GF`, `1F`, `2F`, `SB`), filter kategori, dan highlight promo aktif.

3. **BPC Padang — Basko Padel Club (Lt. 4 Full AC)**
   - 2 lapangan padel panoramic indoor Full AC (`BPC 1` & `BPC 2`) di atas Grand Basko Hotel & Basko Grand Mall, tarif sesi, paket komunitas, serta tautan reservasi AYO Indonesia.

4. **Pariwisata Sumatera Barat**
   - Panduan 6 destinasi unggulan Ranah Minang (Mandeh, Istano Basa Pagaruyung, Lembah Harau & Ngarai Sianok, Pantai Padang, Pantai Air Manis, Kepulauan Mentawai) beserta rekomendasi rencana perjalanan 3H2M dari Grand Basko Hotel.

5. **Basko Privilege Membership**
   - Satu kartu keanggotaan untuk seluruh unit bisnis: gratis aktivasi level **Classic**, diskon kamar `5–12%`, diskon resto & tenant mall hingga `15%`, Nata Spa `20%`, BPC Padel `10%`, akumulasi poin `Rp 10.000 = 1 poin (Rp 200)`, 4 tingkatan (*Classic*, *Silver*, *Gold*, *Platinum*), serta kartu digital & kode kasir QR.

## Tech Stack
- **Frontend:** React 19, Vite 6, Lucide Icons, custom responsive CSS (desktop & mobile 2-column destination grid)
- **Backend:** Express 5 (`server.js`) + Firebase Admin SDK (`/api/catalog`, `/api/my-bookings`, `/api/health`)
- **Database & Auth:** Cloud Firestore Enterprise (`basko-group-db`) + Firebase Authentication (Google Sign-In) + audited `firestore.rules`
- **Hosting:** Google Cloud Run (`asia-southeast1`)

## Menjalankan Lokal
```bash
bun install
bun run build
node server.js
```
