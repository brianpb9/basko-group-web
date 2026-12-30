// Kapan mode demo boleh menyala. Situs asli tidak pernah bisa menjadi demo:
// di Cloud Run hanya layanan bernama persis ini, dan wajib berkata sandi.
export const ONLINE_DEMO_SERVICE = 'basko-lifestyle-demo';
export const MIN_DEMO_PASSWORD = 12;

export function isOnlineDemo(env = process.env) {
  return env.BASKO_DEMO === '1' && env.K_SERVICE === ONLINE_DEMO_SERVICE && String(env.DEMO_PASSWORD || '').length >= MIN_DEMO_PASSWORD;
}

export function isDemoAllowed(env = process.env) {
  if (env.BASKO_DEMO !== '1') return false;
  if (env.K_SERVICE) return isOnlineDemo(env);
  return env.NODE_ENV !== 'production';
}
