// Shared helpers: the item list lives in Vercel Blob as products.json.
import { list, put } from '@vercel/blob';
import seed from './_seed.js';

const KEY = 'products.json';

export async function readProducts() {
  const { blobs } = await list({ prefix: KEY, limit: 5 });
  const b = blobs.find((x) => x.pathname === KEY);
  if (!b) return seed;
  // the uploadedAt stamp changes on every save, so the CDN never serves an old copy
  const r = await fetch(`${b.url}?v=${new Date(b.uploadedAt).getTime()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`blob read ${r.status}`);
  const data = await r.json();
  return Array.isArray(data) ? data : seed;
}

export async function writeProducts(items) {
  await put(KEY, JSON.stringify(items), {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
    cacheControlMaxAge: 60,
  });
}

// Editable page text, stored as content.json. Keys and their length limits.
const CONTENT_KEY = 'content.json';
export const CONTENT_FIELDS = {
  announce: 140, heroTitle: 90, heroText: 320, heroBtn1: 32, heroBtn2: 32,
  shopTitle: 60, shopNote: 220, dropTitle: 70, dropText: 220, dropBtn: 32,
  footTag: 160, footNote: 200, visit: 160, contact: 160,
};
// Templates the admin can pick for the announcement bar.
export const ANNOUNCE_STYLES = ['chrome', 'ticker'];

export async function readContent() {
  const { blobs } = await list({ prefix: CONTENT_KEY, limit: 5 });
  const b = blobs.find((x) => x.pathname === CONTENT_KEY);
  if (!b) return {};
  const r = await fetch(`${b.url}?v=${new Date(b.uploadedAt).getTime()}`, { cache: 'no-store' });
  if (!r.ok) return {};
  const data = await r.json().catch(() => ({}));
  return data && typeof data === 'object' ? cleanContent(data) : {};
}

export function cleanContent(x) {
  const out = {};
  for (const [k, max] of Object.entries(CONTENT_FIELDS)) {
    if (typeof x[k] !== 'string') continue;
    const v = x[k].replace(/\r/g, '').split('\n').map((l) => l.trim()).join('\n').trim().slice(0, max);
    if (v) out[k] = v;
  }
  // announcement bar template; 'chrome' is the default, so it isn't stored
  if (ANNOUNCE_STYLES.includes(x.announceStyle) && x.announceStyle !== 'chrome') out.announceStyle = x.announceStyle;
  return out;
}

export async function writeContent(content) {
  await put(CONTENT_KEY, JSON.stringify(content), {
    access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60,
  });
}

// Store settings (shipping), stored as settings.json. Dollars, not cents.
const SETTINGS_KEY = 'settings.json';
export const DEFAULT_SETTINGS = { shipFlat: 8, freeOver: 150 };

export function cleanSettings(x) {
  const out = { ...DEFAULT_SETTINGS };
  if (!x || typeof x !== 'object') return out;
  const flat = Math.round(Number(x.shipFlat) * 100) / 100;
  if (Number.isFinite(flat) && flat >= 0 && flat <= 500) out.shipFlat = flat;
  if (x.freeOver === null || x.freeOver === '') out.freeOver = null;
  else {
    const fo = Math.round(Number(x.freeOver) * 100) / 100;
    if (Number.isFinite(fo) && fo > 0 && fo <= 100000) out.freeOver = fo;
  }
  return out;
}

export async function readSettings() {
  const { blobs } = await list({ prefix: SETTINGS_KEY, limit: 5 });
  const b = blobs.find((x) => x.pathname === SETTINGS_KEY);
  if (!b) return { ...DEFAULT_SETTINGS };
  const r = await fetch(`${b.url}?v=${new Date(b.uploadedAt).getTime()}`, { cache: 'no-store' });
  if (!r.ok) return { ...DEFAULT_SETTINGS };
  return cleanSettings(await r.json().catch(() => ({})));
}

export async function writeSettings(settings) {
  await put(SETTINGS_KEY, JSON.stringify(settings), {
    access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60,
  });
}

// Shipping for a subtotal in cents, using the saved settings.
export function shippingCents(settings, subtotalCents) {
  const flat = Math.round(settings.shipFlat * 100);
  if (flat === 0) return 0;
  if (settings.freeOver != null && subtotalCents >= Math.round(settings.freeOver * 100)) return 0;
  return flat;
}

const TYPES = ['tee', 'hoodie', 'jacket', 'pants', 'sneaker', 'cap'];
const CATS = ['Tops', 'Outerwear', 'Bottoms', 'Sneakers', 'Headwear'];
const CONDS = ['Deadstock', 'Like new', 'Gently worn', 'Worn'];
const COLORS = ["Black", "White", "Gray", "Charcoal", "Navy", "Blue", "Red", "Green", "Olive", "Brown", "Tan", "Cream", "Pink", "Purple", "Yellow", "Orange", "Multicolor"];
const str = (v, m) => (typeof v === 'string' ? v.trim().slice(0, m) : '');
const money = (v) => {
  const n = Math.round(Number(v) * 100) / 100;
  return Number.isFinite(n) && n > 0 && n < 100000 ? n : undefined;
};

// Keep only known fields with sane values; anything else is dropped.
export function cleanItem(x, i) {
  if (!x || typeof x !== 'object') return null;
  const id = Number(x.id);
  const p = money(x.p);
  if (!Number.isInteger(id) || id <= 0 || !p) return null;
  const img = str(x.img, 500);
  const out = {
    id,
    n: str(x.n, 80) || 'Untitled',
    b: str(x.b, 60),
    t: TYPES.includes(x.t) ? x.t : 'tee',
    c: CATS.includes(x.c) ? x.c : 'Tops',
    cond: CONDS.includes(x.cond) ? x.cond : 'Like new',
    p,
    d: Number.isFinite(Number(x.d)) ? Number(x.d) : i,
  };
  if (COLORS.includes(x.color)) out.color = x.color;
  const was = money(x.was);
  if (was && was > p) out.was = was;
  const r = money(x.r);
  if (r) out.r = r;
  const sale = str(x.sale, 24);
  if (sale && out.was) out.sale = sale;
  if (img && (/^https:\/\/[a-z0-9.-]+\.public\.blob\.vercel-storage\.com\//i.test(img) || /^\/media\//.test(img))) out.img = img;
  // sizes with how many are left; older items with a single size become [{ s, q: 1 }]
  const raw = Array.isArray(x.sizes) ? x.sizes : [{ s: x.s, q: x.sold ? 0 : 1 }];
  const m = new Map();
  for (const z of raw.slice(0, 30)) {
    if (!z || typeof z !== 'object') continue;
    const s = str(z.s, 20) || 'One size';
    const q = Math.max(0, Math.min(9999, Math.floor(Number(z.q)) || 0));
    m.set(s, (m.get(s) || 0) + q);
  }
  if (!m.size) m.set('One size', 0);
  out.sizes = [...m].map(([s, q]) => ({ s, q }));
  const total = out.sizes.reduce((n, z) => n + z.q, 0);
  out.s = out.sizes.filter((z) => z.q > 0).map((z) => z.s).join(', ');
  if (total === 0) out.sold = true;
  return out;
}
