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

const TYPES = ['tee', 'hoodie', 'jacket', 'pants', 'sneaker', 'cap'];
const CATS = ['Tops', 'Outerwear', 'Bottoms', 'Sneakers', 'Headwear'];
const CONDS = ['Deadstock', 'Like new', 'Gently worn', 'Worn'];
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
    s: str(x.s, 20),
    cond: CONDS.includes(x.cond) ? x.cond : 'Like new',
    p,
    d: Number.isFinite(Number(x.d)) ? Number(x.d) : i,
  };
  const was = money(x.was);
  if (was && was > p) out.was = was;
  const r = money(x.r);
  if (r) out.r = r;
  const sale = str(x.sale, 24);
  if (sale && out.was) out.sale = sale;
  if (img && (/^https:\/\/[a-z0-9.-]+\.public\.blob\.vercel-storage\.com\//i.test(img) || /^\/media\//.test(img))) out.img = img;
  if (x.sold) out.sold = true;
  return out;
}
