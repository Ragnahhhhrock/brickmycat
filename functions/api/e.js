// POST /api/e  - first-party shop funnel events (sent with sendBeacon, so ad blockers don't drop them).
import { db, body, json, fail, sameOrigin, str, num, now } from '../../lib/db.js';

const ALLOWED = new Set(['view_item', 'kit_select', 'add_to_cart', 'remove_from_cart', 'view_cart', 'cart_close', 'cart_restored',
  'cart_abandon', 'begin_checkout', 'add_shipping_info', 'checkout_error', 'checkout_abandon', 'add_payment_info',
  'purchase_attempt', 'order_reserved', 'reserve_decline',
  'upload_files_added', 'upload_details_open', 'upload_start', 'upload_complete', 'upload_failed', 'project_view', 'project_model_open', 'project_order_attempt', 'project_reserved', 'project_unlock_view', 'project_unlock_click', 'project_unlock_error', 'project_unlocked_view']);

export async function onRequestPost({ request, env }) {
  try {
    sameOrigin(request);
    const b = await body(request), name = str(b.name, 40);
    if (!ALLOWED.has(name)) return json({ ok: false, error: 'Unknown event' }, 400);
    const DB = await db(env);
    await DB.prepare('INSERT INTO events (created_at, session, name, value, props, country) VALUES (?,?,?,?,?,?)')
      .bind(now(), str(b.session, 60), name, num(b.value), JSON.stringify(b.props || {}).slice(0, 2000), str(request.cf && request.cf.country, 2)).run();
    return json({ ok: true });
  } catch (e) { return fail(e); }
}
