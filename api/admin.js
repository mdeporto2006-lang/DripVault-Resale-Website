// POST /api/admin: owner-only actions, protected by the ADMIN_PASSWORD environment variable.
//   { action: 'check' }                      -> confirms the password
//   { action: 'list' }                       -> current items, including sold ones
//   { action: 'save', products: [...] }      -> replaces the item list
//   { action: 'upload', type, data }         -> stores a photo (base64), returns its URL
//   { action: 'delete-image', url }          -> removes a photo that is no longer used
//   { action: 'settings' }                   -> shipping settings
//   { action: 'save-settings', settings }    -> { shipFlat, freeOver } in dollars; freeOver null = never free
//   { action: 'orders' }                     -> paid orders, newest first
//   { action: 'content' }                    -> current page text
//   { action: 'save-content', content }      -> replaces the page text (empty fields use the built-in wording)
import { put, del } from '@vercel/blob';
import { timingSafeEqual, randomBytes } from 'node:crypto';
import { readProducts, writeProducts, cleanItem, readContent, writeContent, cleanContent, readSettings, writeSettings, cleanSettings } from './_store.js';
import { readOrders } from './_orders.js';

export const config = { api: { bodyParser: { sizeLimit: '4mb' } } };

function authorized(req) {
  const want = process.env.ADMIN_PASSWORD || '';
  const got = String(req.headers['x-admin-key'] || '');
  if (!want || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

const IMG_TYPES = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!process.env.ADMIN_PASSWORD) return res.status(500).json({ error: 'Admin password is not set up yet' });
  if (!authorized(req)) {
    await new Promise((r) => setTimeout(r, 600)); // slow down guessing
    return res.status(401).json({ error: 'Wrong password' });
  }
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  try {
    switch (body.action) {
      case 'check':
        return res.status(200).json({ ok: true });
      case 'list':
        return res.status(200).json({ products: await readProducts() });
      case 'save': {
        if (!Array.isArray(body.products) || body.products.length > 1000) return res.status(400).json({ error: 'Bad item list' });
        const items = body.products.map(cleanItem).filter(Boolean);
        const ids = new Set(items.map((x) => x.id));
        if (ids.size !== items.length) return res.status(400).json({ error: 'Two items share an id' });
        await writeProducts(items);
        return res.status(200).json({ ok: true, products: items });
      }
      case 'upload': {
        const ext = IMG_TYPES[body.type];
        if (!ext || typeof body.data !== 'string') return res.status(400).json({ error: 'Photos must be WebP, PNG or JPEG' });
        const buf = Buffer.from(body.data, 'base64');
        if (!buf.length || buf.length > 3 * 1024 * 1024) return res.status(400).json({ error: 'Photo is too large' });
        const name = `products/${Date.now()}-${randomBytes(4).toString('hex')}.${ext}`;
        const blob = await put(name, buf, { access: 'public', contentType: body.type, addRandomSuffix: false });
        return res.status(200).json({ url: blob.url });
      }
      case 'delete-image': {
        const url = String(body.url || '');
        if (/^https:\/\/[a-z0-9.-]+\.public\.blob\.vercel-storage\.com\/products\//i.test(url)) await del(url);
        return res.status(200).json({ ok: true });
      }
      case 'settings':
        return res.status(200).json({ settings: await readSettings() });
      case 'save-settings': {
        const settings = cleanSettings(body.settings);
        await writeSettings(settings);
        return res.status(200).json({ ok: true, settings });
      }
      case 'orders':
        return res.status(200).json({ orders: await readOrders() });
      case 'content':
        return res.status(200).json({ content: await readContent() });
      case 'save-content': {
        if (!body.content || typeof body.content !== 'object') return res.status(400).json({ error: 'Bad page text' });
        const content = cleanContent(body.content);
        await writeContent(content);
        return res.status(200).json({ ok: true, content });
      }
      default:
        return res.status(400).json({ error: 'Unknown action' });
    }
  } catch (e) {
    console.error('admin action failed', body.action, e);
    return res.status(500).json({ error: 'Something went wrong, try again' });
  }
}
