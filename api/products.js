// GET /api/products: the live item list for the store page.
import { readProducts } from './_store.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const products = await readProducts();
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ products });
  } catch (e) {
    console.error('products read failed', e);
    return res.status(500).json({ error: 'Could not load items' });
  }
}
