import { auth } from '../firebase.js';

// requireAuth: true = wajib masuk; 'optional' = kirim identitas bila sudah masuk.
// Error dari server membawa status dan code; error jaringan tidak punya status.
export async function apiFetch(path, { method = 'GET', body, requireAuth = false, headers: extra = {} } = {}) {
  const headers = { Accept: 'application/json', ...extra };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (requireAuth) {
    const currentUser = auth.currentUser;
    if (currentUser) headers.Authorization = `Bearer ${await currentUser.getIdToken()}`;
    else if (requireAuth !== 'optional') {
      const err = new Error('Silakan masuk dengan akun Google terlebih dahulu.');
      err.status = 401;
      throw err;
    }
  }

  let resp;
  try {
    resp = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('Koneksi internet terputus. Periksa jaringan lalu coba lagi.');
  }
  const data = await resp.json().catch(() => null);
  if (!resp.ok) {
    const err = new Error(data?.error || `Permintaan gagal (${resp.status})`);
    err.status = resp.status;
    err.code = data?.code;
    err.data = data;
    throw err;
  }
  return data;
}
