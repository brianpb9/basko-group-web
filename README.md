# Basko Lifestyle

Website pelanggan Basko Group di Padang: pesan kamar Grand Basko Hotel, kartu member Basko Privilege, booking lapangan BPC Padel, dan info Basko City Mall serta Basko Grand Mall. Basko Resort (peresmian 29 Mei 2027) baru menerima daftar minat.

Live: https://basko-group-816019241839.asia-southeast1.run.app

## Menjalankan di komputer sendiri

```bash
npm install
npm run build
npm run demo
```

`npm run demo` memakai data contoh di memori: tidak menyentuh Firestore, tidak ada uang sungguhan, dan menolak berjalan di Cloud Run. Buka http://localhost:8080 lalu pilih tamu atau admin di bilah kuning.

## Tes

```bash
npm test
```

Tes menyalakan server sungguhan dan memanggil API lewat HTTP, termasuk rebutan kamar terakhir, pembatalan, dan webhook pembayaran.

## Aturan penting

- Harga, diskon, stok, poin, dan status bayar selalu dihitung server. Browser tidak menulis langsung ke Firestore.
- Pembayaran online baru muncul bila kunci penyedia dipasang. Tanpa itu hanya ada "bayar di hotel".
- Pesanan yang belum dibayar menahan kamar sementara, lalu dilepas otomatis.
- Poin baru masuk setelah pembayaran lunas atau struk disetujui petugas.
- Data mal yang bersifat internal (sewa, keuangan, calon tenant) tidak boleh masuk repo ini.

## Batas pemakaian per akun

- Tanpa pembayaran: paling banyak 5 reservasi, 5 kamar per malam, dan total 30 malam kamar. Angkanya di `src/server/bookingFlow.js`.
- Padel 4 booking yang belum dibayar, 3 ajakan main, dan satu reservasi shuttle per jadwal (paling jauh 7 hari).
- Paling banyak 30 transaksi per akun tiap 15 menit. Batas per alamat internet lebih longgar (300), karena satu WiFi mal dipakai banyak orang.
- Pembatas ini disimpan di memori tiap server, jadi longgar bila Cloud Run menjalankan beberapa server.

## Pengaturan server

| Nama | Guna |
| --- | --- |
| `ADMIN_EMAILS` | Email admin, dipisah koma. **Wajib diisi sebelum deploy**, kalau kosong tidak ada yang bisa masuk admin. |
| `XENDIT_SECRET_KEY`, `XENDIT_WEBHOOK_TOKEN` | Pembayaran lewat Xendit |
| `DUITKU_MERCHANT_CODE`, `DUITKU_API_KEY` | Pembayaran lewat Duitku. Sebelum dipakai sungguhan, tambahkan pengecekan status transaksi ke Duitku: tanda tangan notifikasinya tidak mencakup kode hasil |
| `PAYMENT_PROVIDER` | Pilih `xendit` atau `duitku` |
| `PUBLIC_BASE_URL` | Alamat situs untuk tautan kembali setelah bayar |
| `PMS_WEBHOOK_URL`, `PMS_WEBHOOK_SECRET` | Sambungan ke sistem hotel, bila ada |
