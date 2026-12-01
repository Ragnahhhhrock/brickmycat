// POST /api/projects/:id/order {k, stage, tier}  - the customer pressed "Order kit" on one build tier (attempted purchase),
// then "Reserve" or "No thanks". The kit price comes from that tier (lib/pricing.js kitPrice, or the admin's override).
// Attempts are counted with the shop's in /admin/.
import { body, json, fail, sameOrigin, now, id as uid, str, HttpError } from '../../../../lib/db.js';
import { customerProject, PRODUCTS, publicProject, offers, tierTitle } from '../../../../lib/projects.js';

export async function onRequestPost({ request, env, params }) {
  try {
    sameOrigin(request);
    const b = await body(request), stage = str(b.stage, 10);
    const { DB, p } = await customerProject(env, params.id, b.k);
    const tier = str(b.tier, 20) || 'advanced', offer = offers(p).find((o) => o.id === tier);
    if (!offer || !offer.kit_price) throw new HttpError(409, 'Your quote for that build isn’t ready yet.');
    const quote = offer.kit_price;
    const credit = Math.min(quote, publicProject(p).kit_credit), owed = Math.round((quote - credit) * 100) / 100;
    if (stage === 'attempt') {
      const aid = uid();
      await DB.prepare(`INSERT INTO attempts (id, checkout_id, session, created_at, value, subtotal, shipping, gst, currency, shipping_tier, kits, items, pieces, name, email, phone, postcode, country, user_agent, project_id)
        VALUES (?,?,?,?,?,?,?,?, 'AUD', 'quote', ?,?,?,?,?,?,?,?,?,?)`).bind(aid, 'proj_' + p.id, str(b.session, 60), now(), owed, owed, 0, Math.round(owed / 11 * 100) / 100,
        `1 × Custom ${PRODUCTS[p.product] || 'build'} (${tierTitle(tier)})`, JSON.stringify([{ project: p.id, product: p.product, tier, price: quote, credit }]), offer.pieces, p.name, p.email, p.phone, p.postcode,
        str(request.cf && request.cf.country, 2), str(request.headers.get('User-Agent'), 200), p.id).run();
      return json({ ok: true, attempt_id: aid, value: owed, credit });
    }
    if (stage === 'reserve') {
      const ref = 'BMH-' + Date.now().toString(36).toUpperCase(), t = now();
      await DB.batch([
        DB.prepare("UPDATE projects SET status = 'reserved', reserved_at = ?, reference = ?, kit_tier = ?, updated_at = ? WHERE id = ?").bind(t, ref, tier, t, p.id),
        DB.prepare('UPDATE attempts SET reserved_at = ?, reference = ? WHERE id = ? AND project_id = ?').bind(t, ref, str(b.attempt_id, 60), p.id)
      ]);
      return json({ ok: true, reference: ref, tier });
    }
    throw new HttpError(400, 'Unknown stage');
  } catch (e) { return fail(e); }
}
