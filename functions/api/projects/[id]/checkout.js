// POST /api/projects/:id/checkout {k, tier}  - start a Stripe Checkout to unlock one build tier's parts list + plans
// (basic | intermediate | advanced; default advanced). The price is worked out here from that tier's piece count, and an
// upgrade from a cheaper tier already paid for costs only the difference. Nothing the browser sends can change the price.
import { body, json, fail, sameOrigin, str, HttpError } from '../../../../lib/db.js';
import { customerProject, siteUrl, PRODUCTS, offers, tierTitle, unlockedTier } from '../../../../lib/projects.js';
import { UNLOCK } from '../../../../lib/pricing.js';
import { stripe } from '../../../../lib/stripe.js';
import { markUnlocked } from '../../../../lib/unlock.js';

export async function onRequestPost({ request, env, params }) {
  try {
    sameOrigin(request);
    const b = await body(request), tier = str(b.tier, 20) || 'advanced';
    const { DB, p } = await customerProject(env, params.id, b.k);
    const offer = offers(p).find((o) => o.id === tier);
    if (!offer || !offer.plans_price) throw new HttpError(409, 'That build isn’t ready yet. We’ll email you when the preview is up.');
    if (offer.unlocked) throw new HttpError(409, `Your ${tierTitle(tier)} plans are already unlocked.`);
    const had = unlockedTier(p), price = offer.pay_now;
    if (price <= 0) {   // already paid at least this much (e.g. prices changed): unlock without a second payment
      await markUnlocked(env, DB, p, { amount: 0, ref: 'credit', method: 'credit', tier }, request);
      return json({ ok: true, unlocked: true, price: 0 });
    }
    const page = `${siteUrl(request, env)}/project/?id=${encodeURIComponent(p.id)}&k=${encodeURIComponent(b.k)}`;
    const name = `${tierTitle(tier)} parts list and instruction plans${had ? ` (upgrade from ${tierTitle(had)})` : ''}`;
    const s = await stripe(env, 'checkout/sessions', {
      mode: 'payment',
      success_url: `${page}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${page}&cancelled=1#builds`,
      customer_email: p.email,
      client_reference_id: p.id,
      allow_promotion_codes: 'true',
      'metadata[project_id]': p.id,
      'metadata[tier]': tier,
      'payment_intent_data[metadata][project_id]': p.id,
      'payment_intent_data[metadata][tier]': tier,
      'payment_intent_data[description]': `${name}, ${PRODUCTS[p.product] || 'brick model'} (${offer.pieces} pieces)`,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': UNLOCK.currency,
      'line_items[0][price_data][unit_amount]': String(Math.round(price * 100)),
      'line_items[0][price_data][product_data][name]': name,
      'line_items[0][price_data][product_data][description]': `${offer.pieces.toLocaleString('en-AU')} pieces${offer.steps ? `, ${offer.steps} build steps` : ''}. Full parts list and PDF instruction books. Credited toward a kit.`
    });
    return json({ ok: true, url: s.url, price });
  } catch (e) { return fail(e); }
}
