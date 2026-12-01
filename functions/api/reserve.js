// POST /api/reserve  - the customer chose "Reserve my order" after the payment notice.
import { db, body, json, fail, sameOrigin, str, now } from '../../lib/db.js';

export async function onRequestPost({ request, env }) {
  try {
    sameOrigin(request);
    const b = await body(request), DB = await db(env);
    const attempt = str(b.attempt_id, 60), ref = str(b.reference, 30);
    if (!attempt || !ref) return json({ ok: false, error: 'Missing attempt' }, 400);
    const r = await DB.prepare('UPDATE attempts SET reserved_at = ?, reference = ? WHERE id = ? AND reserved_at IS NULL').bind(now(), ref, attempt).run();
    if (!r.meta.changes) return json({ ok: false, error: 'Attempt not found' }, 404);
    return json({ ok: true, reference: ref });
  } catch (e) { return fail(e); }
}
