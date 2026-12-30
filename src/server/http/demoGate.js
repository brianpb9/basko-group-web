// Pintu berkata sandi di depan seluruh demo online: halaman, gambar, dan API.
import crypto from 'node:crypto';
import { secretMatches } from './auth.js';
import { createRateLimiter } from './rateLimit.js';

const COOKIE = 'basko_demo';
const WEEK = 7 * 24 * 60 * 60;
const LOGO = '/images/basko-logo.png';

export const demoPass = (password) => crypto.createHmac('sha256', String(password)).update('basko-demo').digest('hex');

const cookieOf = (req) =>
  String(req.headers.cookie || '')
    .split(';')
    .map((part) => part.trim().split('='))
    .find(([name]) => name === COOKIE)?.[1];

const page = (message = '') => `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Demo Basko Lifestyle</title>
<style>*{box-sizing:border-box;margin:0}body{min-height:100vh;display:grid;place-items:center;padding:24px;background:linear-gradient(140deg,#0d0c09 55%,#3a2d12);color:#f8f4ea;font:16px/1.5 'Plus Jakarta Sans',system-ui,sans-serif}
form{width:100%;max-width:360px;display:grid;gap:14px;text-align:center}img{width:72px;height:72px;border-radius:18px;margin:0 auto 6px}h1{font-size:28px;line-height:1.15;letter-spacing:-.02em}p{color:#b9b09b;font-size:14.5px}
label{text-align:left;font-size:14px;font-weight:700;display:grid;gap:7px;margin-top:10px}input{width:100%;min-height:52px;padding:0 16px;border:1px solid #6b5426;border-radius:14px;background:#1a1812;color:#f8f4ea;font:inherit}input:focus-visible,button:focus-visible{outline:3px solid #e9c777;outline-offset:2px}
button{min-height:52px;border:0;border-radius:99px;background:#e0b961;color:#14120d;font:inherit;font-weight:800;cursor:pointer}.salah{color:#ffb4a8;font-weight:700}</style></head>
<body><form method="post" action="/masuk-demo"><img src="${LOGO}" alt="Logo Basko"><h1>Demo Basko Lifestyle</h1><p>Semua data di dalamnya contoh.</p>
<label>Kata sandi<input type="password" name="sandi" autocomplete="current-password" required autofocus></label>${message && `<p class="salah" role="alert">${message}</p>`}<button>Masuk</button></form></body></html>`;

export function createDemoGate(password) {
  const pass = demoPass(password);
  const limit = createRateLimiter({ max: 20, label: 'percobaan kata sandi' });
  return (req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (secretMatches(cookieOf(req), pass)) return next();
    if (req.method === 'GET' && req.path === LOGO) return next();
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'POST' && req.path === '/masuk-demo') {
      return limit(req, res, () => {
        if (!secretMatches(req.body?.sandi, password)) return res.status(401).type('html').send(page('Kata sandi salah.'));
        const secure = req.secure ? '; Secure' : '';
        res.setHeader('Set-Cookie', `${COOKIE}=${pass}; Path=/; Max-Age=${WEEK}; HttpOnly; SameSite=Lax${secure}`);
        return res.redirect(303, '/');
      });
    }
    if (req.path.startsWith('/api')) return res.status(401).json({ error: 'Masukkan kata sandi demo dulu.' });
    return res.status(401).type('html').send(page());
  };
}

export const demoCookie = (password) => `${COOKIE}=${demoPass(password)}`;
