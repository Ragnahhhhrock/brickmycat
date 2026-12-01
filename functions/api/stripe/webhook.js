// POST /api/stripe/webhook  - Stripe tells us a Checkout was paid. Signature-checked, idempotent.
import { db, json, fail, HttpError } from '../../../lib/db.js';
import { verifyWebhook } from '../../../lib/stripe.js';
import { markUnlocked } from '../../../lib/unlock.js';

export async function onRequestPost({ request, env }) {
  try {
    const raw = await request.text();
    await verifyWebhook(raw, request.headers.get('Stripe-Signature'), env.STRIPE_WEBHOOK_SECRET);
    const ev = JSON.parse(raw);
    if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') {
      const s = ev.data && ev.data.object;
      if (s && s.payment_status === 'paid' && s.client_reference_id) {
        const DB = await db(env);
        const p = await DB.prepare('SELECT * FROM projects WHERE id = ?').bind(String(s.client_reference_id).slice(0, 40)).first();
        if (!p) throw new HttpError(404, 'Unknown project');
        await markUnlocked(env, DB, p, { amount: (s.amount_total || 0) / 100, ref: s.id, method: 'stripe', tier: (s.metadata && s.metadata.tier) || 'advanced' }, request);
      }
    }
    return json({ ok: true });
  } catch (e) { return fail(e); }
}
