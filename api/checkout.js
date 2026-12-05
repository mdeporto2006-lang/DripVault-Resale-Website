// POST /api/checkout { items: ["13|M", "4|L"] } -> { url } of a Stripe Checkout page.
// Prices and stock are read from the store's own item list, never from the browser.
import { readProducts, cleanItem, readSettings, shippingCents, DEFAULT_SETTINGS } from './_store.js';
import { stripeClient, SHIPPING } from './_orders.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const stripe = stripeClient();
  if (!stripe) return res.status(503).json({ error: "Checkout isn't open yet. Check back soon." });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const keys = [...new Set((Array.isArray(body.items) ? body.items : []).map(String))].slice(0, 20);
  if (!keys.length) return res.status(400).json({ error: 'Your bag is empty' });

  try {
    const [raw, settings] = await Promise.all([readProducts(), readSettings().catch(() => ({ ...DEFAULT_SETTINGS }))]);
    const products = raw.map(cleanItem).filter(Boolean);
    const origin = `https://${req.headers['x-forwarded-host'] || req.headers.host}`;
    const lines = [];
    const gone = [];
    for (const k of keys) {
      const i = k.indexOf('|');
      const id = Number(k.slice(0, i));
      const s = k.slice(i + 1);
      const p = products.find((x) => x.id === id);
      const z = p && p.sizes.find((y) => y.s === s);
      if (!p || !z || z.q < 1) { gone.push(p ? `${p.n} (${s})` : 'an item'); continue; }
      const img = p.img ? (p.img.startsWith('http') ? p.img : origin + p.img) : null;
      lines.push({
        key: `${id}|${s}`,
        cents: Math.round(p.p * 100),
        item: {
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: Math.round(p.p * 100),
            product_data: {
              name: `${p.b ? p.b + ' ' : ''}${p.n}`.slice(0, 120),
              description: [`Size ${s}`, p.color, p.cond].filter(Boolean).join(' · '),
              ...(img ? { images: [img] } : {}),
            },
          },
        },
      });
    }
    if (gone.length) return res.status(409).json({ error: `Sorry, ${gone.join(', ')} just sold out. It's been taken out of your bag.`, gone: keys.filter((k) => !lines.some((l) => l.key === k)) });

    const subtotal = lines.reduce((n, l) => n + l.cents, 0);
    const shipCents = shippingCents(settings, subtotal);
    const free = shipCents === 0;
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: lines.map((l) => l.item),
      shipping_address_collection: { allowed_countries: SHIPPING.countries },
      shipping_options: [{
        shipping_rate_data: {
          type: 'fixed_amount',
          display_name: free ? 'Free shipping' : 'Standard shipping',
          fixed_amount: { amount: shipCents, currency: 'usd' },
          delivery_estimate: { minimum: { unit: 'business_day', value: 3 }, maximum: { unit: 'business_day', value: 7 } },
        },
      }],
      metadata: { items: lines.map((l) => l.key).join(',').slice(0, 500) },
      success_url: `${origin}/?order=done&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/?order=cancelled`,
    });
    return res.status(200).json({ url: session.url });
  } catch (e) {
    console.error('checkout failed', e);
    return res.status(500).json({ error: "Couldn't start checkout. Please try again." });
  }
}
