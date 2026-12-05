// Orders and stock changes after a payment. Orders live in Vercel Blob as orders.json.
import { list, put } from '@vercel/blob';
import Stripe from 'stripe';
import { readProducts, writeProducts, cleanItem } from './_store.js';

const ORDERS = 'orders.json';
export const SHIPPING = { flatCents: 800, freeOverCents: 15000, countries: ['US'] };

export function stripeClient() {
  const key = process.env.STRIPE_SECRET_KEY;
  return key ? new Stripe(key) : null;
}

export async function readOrders() {
  const { blobs } = await list({ prefix: ORDERS, limit: 5 });
  const b = blobs.find((x) => x.pathname === ORDERS);
  if (!b) return [];
  const r = await fetch(`${b.url}?v=${new Date(b.uploadedAt).getTime()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`orders read ${r.status}`);
  const data = await r.json();
  return Array.isArray(data) ? data : [];
}

async function writeOrders(orders) {
  await put(ORDERS, JSON.stringify(orders), {
    access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60,
  });
}

// "13|M,4|L" -> [{ id: 13, s: 'M' }, { id: 4, s: 'L' }]
export function parseItems(str) {
  return String(str || '')
    .split(',')
    .map((k) => { const i = k.indexOf('|'); return { id: Number(k.slice(0, i)), s: k.slice(i + 1) }; })
    .filter((x) => Number.isInteger(x.id) && x.id > 0 && x.s);
}

// Record a paid Checkout Session once: lower stock for what was bought and save the order.
// Safe to call more than once for the same session (from the return page and the webhook).
export async function recordPaidSession(session) {
  if (!session || session.payment_status !== 'paid') return { recorded: false, reason: 'not paid' };
  const orders = await readOrders();
  if (orders.some((o) => o.id === session.id)) return { recorded: false, reason: 'already recorded' };

  const bought = parseItems(session.metadata && session.metadata.items);
  const products = await readProducts();
  const names = new Map();
  const next = products.map((p, i) => {
    const mine = bought.filter((b) => b.id === Number(p.id));
    if (!mine.length) return p;
    const item = cleanItem(p, i);
    if (!item) return p;
    names.set(item.id, item.n);
    item.sizes = item.sizes.map((z) => {
      const n = mine.filter((b) => b.s === z.s).length;
      return n ? { s: z.s, q: Math.max(0, z.q - n) } : z;
    });
    return item;
  });
  await writeProducts(next.map(cleanItem).filter(Boolean));

  const ship = session.collected_information?.shipping_details || session.shipping_details || {};
  const cust = session.customer_details || {};
  orders.unshift({
    id: session.id,
    at: new Date((session.created || Date.now() / 1000) * 1000).toISOString(),
    name: cust.name || ship.name || '',
    email: cust.email || '',
    address: ship.address || cust.address || null,
    items: bought.map((b) => ({ id: b.id, s: b.s, n: names.get(b.id) || `Item ${b.id}` })),
    total: (session.amount_total || 0) / 100,
    shipping: (session.total_details?.amount_shipping || 0) / 100,
    live: !!session.livemode,
  });
  await writeOrders(orders.slice(0, 2000));
  return { recorded: true };
}
