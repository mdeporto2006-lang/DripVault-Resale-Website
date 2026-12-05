// POST /api/stripe-webhook : optional backup so orders are recorded even if the buyer closes the
// tab before returning to the store. Needs STRIPE_WEBHOOK_SECRET; without it this route does nothing.
import { stripeClient, recordPaidSession } from './_orders.js';

export const config = { api: { bodyParser: false } };

async function rawBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const stripe = stripeClient();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return res.status(503).json({ error: 'Webhook not set up' });
  let event;
  try {
    event = stripe.webhooks.constructEvent(await rawBody(req), req.headers['stripe-signature'], secret);
  } catch (e) {
    return res.status(400).json({ error: 'Bad signature' });
  }
  try {
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      await recordPaidSession(event.data.object);
    }
    return res.status(200).json({ received: true });
  } catch (e) {
    console.error('webhook failed', e);
    return res.status(500).json({ error: 'Failed' });
  }
}
