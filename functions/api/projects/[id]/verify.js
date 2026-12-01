// POST /api/projects/:id/verify {k, session_id}  - the customer came back from Stripe Checkout. Confirm the payment with
// Stripe directly (so it works even if the webhook is a few seconds behind) and unlock the tier that was paid for.
import { body, json, fail, sameOrigin, str, HttpError } from '../../../../lib/db.js';
import { customerProject, hasTier } from '../../../../lib/projects.js';
import { stripe } from '../../../../lib/stripe.js';
import { markUnlocked } from '../../../../lib/unlock.js';

export async function onRequestPost({ request, env, params }) {
  try {
    sameOrigin(request);
    const b = await body(request), sid = str(b.session_id, 200);
    const { DB, p } = await customerProject(env, params.id, b.k);
    if (!/^cs_[A-Za-z0-9_]+$/.test(sid || '')) throw new HttpError(400, 'Bad checkout reference');
    const s = await stripe(env, 'checkout/sessions/' + sid);
    if (s.client_reference_id !== p.id) throw new HttpError(403, 'That payment belongs to another project.');
    const tier = (s.metadata && s.metadata.tier) || 'advanced';
    if (hasTier(p, tier)) return json({ ok: true, unlocked: true, tier });
    if (s.payment_status !== 'paid') return json({ ok: true, unlocked: false, tier });
    await markUnlocked(env, DB, p, { amount: (s.amount_total || 0) / 100, ref: s.id, method: 'stripe', tier }, request);
    return json({ ok: true, unlocked: true, tier });
  } catch (e) { return fail(e); }
}
