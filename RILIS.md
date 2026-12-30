# Langkah rilis

Setiap langkah butuh persetujuan pemilik. Kerjakan berurutan.

## Sebelum rilis
1. PR sudah disetujui dan digabung ke `main`.
2. Catat revisi yang sedang live, untuk jalan mundur (menurut serah terima: `basko-group-00033-8hw`, pastikan lagi):
   `gcloud run services describe basko-group --region=asia-southeast1 --project=upbeat-renderer-t4flp --format='value(status.traffic)'`
3. Isi `ADMIN_EMAILS` di Cloud Run (dipisah koma). Jangan tulis emailnya di repo; repo ini publik. Tanpa ini semua admin terkunci.
4. Jangan isi `PAYMENT_PROVIDER`. Selama kosong, tamu hanya bisa memilih bayar di hotel.
5. Simpan salinan aturan Firestore yang sedang live.

## Rilis
1. Dari klon bersih `main`: `npm ci && npm test && npm run build && npm prune --omit=dev`
2. Jalankan perintah deploy di `HANDOVER_CLAUDE.md` bagian 8. Jangan isi `BASKO_DEMO`.
3. Periksa `/api/health` (`mode` harus `live`, `databaseReady` harus `true`), lalu masuk ke `/admin`.
4. Pasang `firestore.rules` ke database `basko-group-db`, **sesudah** server baru berjalan. Aturan lama masih mengizinkan browser membuat booking "confirmed" langsung.
5. Coba satu booking bayar di hotel, lihat di dashboard, lalu batalkan.
6. Periksa reservasi lama yang belum dibayar; mungkin masih menahan kamar.

## Mundur bila ada masalah
- Server: `gcloud run services update-traffic basko-group --region=asia-southeast1 --project=upbeat-renderer-t4flp --to-revisions=NAMA_REVISI_LAMA=100`
- Aturan Firestore boleh tetap yang baru: booking lewat server tidak bergantung padanya.
- Pendaftaran event tersimpan di koleksi `event_registrations`. Koleksi ini hanya dibuka lewat server; versi lama mengabaikannya, jadi aman bila mundur.
