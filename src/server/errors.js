// Kesalahan yang aman ditampilkan ke pengguna. Kesalahan lain hanya masuk log.
export class HttpError extends Error {
  constructor(httpStatus, message, code) {
    super(message);
    this.httpStatus = httpStatus;
    this.code = code;
  }
}

export function sendError(res, err, fallbackMessage) {
  if (err instanceof HttpError) {
    return res.status(err.httpStatus).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
  }
  console.error(fallbackMessage, err);
  return res.status(500).json({ error: fallbackMessage });
}
