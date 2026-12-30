// Pemeriksaan isian promo dan event yang diketik petugas.
import { wholeNumber } from './http/helpers.js';
import { EVENT_PLACES } from '../data/eventPlaces.js';
import { parseEventTimes } from './eventFlow.js';

function validatePromoLogoUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('/images/')) return s.slice(0, 300);
  if (s.startsWith('https://')) return s.slice(0, 500);
  if (/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(s) && s.length <= 360000) {
    return s;
  }
  return null;
}

export function sanitizeMallPromoPayload(body = {}, isPartial = false) {
  const allowedMalls = new Set(['basko-city-mall', 'basko-grand-mall']);
  const out = {};

  if (!isPartial || body.mallId !== undefined) {
    const mallId = String(body.mallId || '').trim();
    if (!allowedMalls.has(mallId)) {
      return { error: 'Pilih mall yang valid (Basko City Mall atau Basko Grand Mall).' };
    }
    out.mallId = mallId;
  }

  if (!isPartial || body.tenant !== undefined) {
    const tenant = String(body.tenant || '').trim().slice(0, 120);
    if (tenant.length < 2) return { error: 'Nama tenant wajib diisi minimal 2 karakter.' };
    out.tenant = tenant;
  }

  if (body.tenantId !== undefined) {
    out.tenantId = String(body.tenantId || '').trim().slice(0, 100);
  }
  if (body.floor !== undefined) {
    out.floor = String(body.floor || '').trim().slice(0, 24);
  }
  if (body.unit !== undefined) {
    out.unit = String(body.unit || '').trim().slice(0, 48);
  }

  if (!isPartial || body.logoUrl !== undefined) {
    const validLogo = validatePromoLogoUrl(body.logoUrl);
    if (validLogo === null) {
      return { error: 'Logo harus berupa path /images/..., tautan HTTPS valid, atau unggahan gambar PNG/JPG/WEBP/SVG (maks. 250KB).' };
    }
    out.logoUrl = validLogo;
  }

  if (body.websiteUrl !== undefined) {
    const rawWeb = String(body.websiteUrl || '').trim();
    if (!rawWeb) {
      out.websiteUrl = '';
    } else if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(rawWeb) && rawWeb.length <= 400) {
      out.websiteUrl = rawWeb;
    } else {
      return { error: 'URL website tenant harus diawali https:// yang valid.' };
    }
  }

  if (!isPartial || body.tag !== undefined) {
    out.tag = String(body.tag || 'PROMO TENANT').trim().toUpperCase().slice(0, 32) || 'PROMO TENANT';
  }

  if (!isPartial || body.title !== undefined) {
    const title = String(body.title || '').trim().slice(0, 160);
    if (title.length < 3) return { error: 'Judul promo wajib diisi minimal 3 karakter.' };
    out.title = title;
  }

  if (!isPartial || body.desc !== undefined) {
    const desc = String(body.desc || '').trim().slice(0, 420);
    if (desc.length < 5) return { error: 'Deskripsi promo wajib diisi minimal 5 karakter.' };
    out.desc = desc;
  }

  if (!isPartial || body.period !== undefined) {
    out.period = String(body.period || 'Berlaku Bulan Ini').trim().slice(0, 80) || 'Berlaku Bulan Ini';
  }

  if (!isPartial || body.active !== undefined) {
    out.active = body.active === undefined ? true : Boolean(body.active);
  }

  if (body.sortOrder !== undefined) {
    const so = wholeNumber(body.sortOrder);
    if (Number.isFinite(so) && so >= 0 && so <= 999) out.sortOrder = so;
  }

  return { data: out };
}

// MALL ATRIUM EVENTS CALENDAR (PUBLIC READ + ADMIN CMS CRUD IN FIRESTORE)
export function sanitizeMallEventPayload(body = {}, isPartial = false) {
  const out = {};
  if (!isPartial || body.mallId !== undefined) {
    const mallId = String(body.mallId || '').trim();
    if (!EVENT_PLACES.some((place) => place.id === mallId)) return { error: 'Pilih tempat event yang tersedia.' };
    out.mallId = mallId;
  }
  if (!isPartial || body.title !== undefined) {
    const title = String(body.title || '').trim().slice(0, 140);
    if (title.length < 3) return { error: 'Judul event minimal 3 karakter.' };
    out.title = title;
  }
  if (!isPartial || body.category !== undefined) {
    out.category = String(body.category || 'ATRIUM EVENT').trim().toUpperCase().slice(0, 32) || 'ATRIUM EVENT';
  }
  if (!isPartial || body.location !== undefined) {
    const loc = String(body.location || '').trim().slice(0, 140);
    if (loc.length < 3) return { error: 'Lokasi atrium / lantai wajib diisi.' };
    out.location = loc;
  }
  if (!isPartial || body.dateLabel !== undefined) {
    const dl = String(body.dateLabel || '').trim().slice(0, 100);
    if (dl.length < 3) return { error: 'Jadwal / jam event wajib diisi.' };
    out.dateLabel = dl;
  }
  if (body.startIso !== undefined || body.endIso !== undefined) {
    const times = parseEventTimes(body.startIso, body.endIso);
    if (times.error) return times;
    Object.assign(out, times);
  }
  if (body.quota !== undefined) {
    const quota = Number(body.quota || 0);
    if (!Number.isInteger(quota) || quota < 0 || quota > 100000) return { error: 'Kuota event harus angka 0 atau lebih. 0 berarti tanpa batas.' };
    out.quota = quota;
  }
  if (!isPartial || body.desc !== undefined) {
    const desc = String(body.desc || '').trim().slice(0, 400);
    if (desc.length < 5) return { error: 'Deskripsi event minimal 5 karakter.' };
    out.desc = desc;
  }
  if (body.ctaNote !== undefined) out.ctaNote = String(body.ctaNote || '').trim().slice(0, 120);
  if (body.externalUrl !== undefined) {
    const raw = String(body.externalUrl || '').trim();
    if (!raw) out.externalUrl = '';
    else if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(raw) && raw.length <= 400) out.externalUrl = raw;
    else return { error: 'Tautan event harus diawali https:// yang valid.' };
  }
  if (!isPartial || body.active !== undefined) {
    out.active = body.active === undefined ? true : Boolean(body.active);
  }
  return { data: out };
}
