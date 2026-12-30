// Pembatas permintaan di memori: paling banyak `max` permintaan per kunci dalam satu jendela waktu.
const byIp = (req) => String(req.ip || req.socket?.remoteAddress || 'unknown');

export function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 30, label = 'permintaan', keyOf = byIp } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const key = keyOf(req);
    const now = Date.now();
    const bucket = (hits.get(key) || []).filter((ts) => now - ts < windowMs);
    if (bucket.length >= max) {
      return res.status(429).json({
        error: `Terlalu banyak ${label} dalam waktu singkat. Mohon tunggu beberapa menit lalu coba lagi.`
      });
    }
    bucket.push(now);
    hits.set(key, bucket);
    if (hits.size > 2000) {
      for (const [k, arr] of hits.entries()) {
        if (!arr.length || now - arr[arr.length - 1] >= windowMs) hits.delete(k);
      }
    }
    return next();
  };
}
