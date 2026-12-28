import { auth } from '../firebase.js';

export async function apiFetch(path, { method = 'GET', body, requireAuth = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (requireAuth) {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      const err = new Error('Silakan masuk dengan akun Google terlebih dahulu.');
      err.status = 401;
      throw err;
    }
    const idToken = await currentUser.getIdToken();
    headers.Authorization = `Bearer ${idToken}`;
  }

  const resp = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  let data = null;
  try {
    data = await resp.json();
  } catch {
    data = null;
  }

  if (!resp.ok) {
    const err = new Error(data?.error || `Permintaan gagal (${resp.status})`);
    err.status = resp.status;
    err.data = data;
    throw err;
  }
  return data;
}
