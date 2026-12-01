// POST /api/attempt  - a customer pressed "Pay". Records the attempted purchase.
import { db, body, json, fail, sameOrigin, str, num, now, id } from '../../lib/db.js';

export async function onRequestPost({ request, env }) {
  try {
    sameOrigin(request);
    const b = await body(request), d = b.details || {}, DB = await db(env);
    const value = num(b.value);
    if (value == null || value <= 0) return json({ ok: false, error: 'Missing value' }, 400);
    const items = Array.isArray(b.items) ? b.items.slice(0, 20) : [];
    const kits = items.map((i) => `${num(i.qty, 99) || 1} × ${str(i.kit_name || i.kit, 40)}`).join(', ');
    const rec = {
      id: id(), checkout_id: str(b.checkout_id, 60), session: str(b.session, 60), created_at: now(),
      value, subtotal: num(b.subtotal), shipping: num(b.shipping), gst: num(b.gst), currency: str(b.currency || 'AUD', 3),
      shipping_tier: str(b.shipping_tier, 20), kits, items: JSON.stringify(items).slice(0, 16000), pieces: num(b.pieces, 1e6),
      name: str(d.name, 100), email: str(d.email, 200), phone: str(d.phone, 20), address: str(d.address, 200),
      suburb: str(d.suburb, 80), state: str(d.state, 3), postcode: str(d.postcode, 4),
      country: str(request.cf && request.cf.country, 2), user_agent: str(request.headers.get('User-Agent'), 200)
    };
    const cols = Object.keys(rec);
    await DB.prepare(`INSERT INTO attempts (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map((c) => rec[c])).run();
    return json({ ok: true, id: rec.id });
  } catch (e) { return fail(e); }
}
