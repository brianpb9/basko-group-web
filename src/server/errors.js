// Kesalahan yang aman ditampilkan ke pengguna. Kesalahan lain hanya masuk log.
export class HttpError extends Error {
  constructor(httpStatus, message, code) {
    super(message);
    this.httpStatus = httpStatus;
    this.code = code;
  }
}

// Gangguan sementara dari Firestore: batas waktu, kuota, bentrok transaksi, atau layanan tidak terjangkau.
const TEMPORARY_CODES = new Set([4, 8, 10, 14]);

export function sendError(res, err, fallbackMessage) {
  if (err instanceof HttpError) {
    return res.status(err.httpStatus).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
  }
  console.error(fallbackMessage, err);
  if (TEMPORARY_CODES.has(err?.code)) {
    return res.status(503).json({ error: 'Sistem sedang ramai. Tunggu sebentar, periksa Pesanan Saya, lalu coba lagi.', code: 'busy' });
  }
  return res.status(500).json({ error: fallbackMessage });
}
