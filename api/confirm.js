// GET /api/confirm?session_id=cs_... : called by the store when a buyer comes back from Stripe.
// Asks Stripe whether that session was paid; if so, records the order and lowers stock (once).
import { stripeClient, recordPaidSession } from './_orders.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const stripe = stripeClient();
  const id = String(req.query.session_id || '');
  if (!stripe || !/^cs_(test|live)_[A-Za-z0-9]+$/.test(id)) return res.status(400).json({ error: 'Bad request' });
  try {
    const session = await stripe.checkout.sessions.retrieve(id);
    if (session.payment_status !== 'paid') return res.status(200).json({ paid: false });
    await recordPaidSession(session);
    return res.status(200).json({ paid: true, email: session.customer_details?.email || '' });
  } catch (e) {
    console.error('confirm failed', e);
    return res.status(500).json({ error: 'Could not confirm the order' });
  }
}
