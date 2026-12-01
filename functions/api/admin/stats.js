// GET /api/admin/stats?days=30  - tallies for the admin dashboard.
// Requires header  Authorization: Bearer <ADMIN_TOKEN>  (set ADMIN_TOKEN as an encrypted
// environment variable in the Pages project settings).
import { db, json, fail, authorise } from '../../../lib/db.js';

export async function onRequestGet({ request, env }) {
  try {
    authorise(request, env);
    const DB = await db(env);
    const days = Math.max(0, Math.min(3650, parseInt(new URL(request.url).searchParams.get('days') || '30', 10) || 0));
    const since = days ? new Date(Date.now() - days * 864e5).toISOString() : '1970-01-01';
    const [tot, res, funnel, byDay, byKit, byState, recent] = await DB.batch([
      DB.prepare(`SELECT COUNT(*) n, COUNT(DISTINCT COALESCE(checkout_id, id)) checkouts, COUNT(DISTINCT email) people,
                  ROUND(COALESCE(SUM(value),0),2) value, ROUND(COALESCE(AVG(value),0),2) avg, ROUND(COALESCE(MAX(value),0),2) max
                  FROM attempts WHERE created_at >= ?`).bind(since),
      DB.prepare(`SELECT COUNT(*) n, ROUND(COALESCE(SUM(value),0),2) value FROM attempts WHERE reserved_at IS NOT NULL AND created_at >= ?`).bind(since),
      DB.prepare(`SELECT name, COUNT(*) n, COUNT(DISTINCT session) sessions, ROUND(COALESCE(SUM(value),0),2) value FROM events WHERE created_at >= ? GROUP BY name`).bind(since),
      DB.prepare(`SELECT substr(created_at,1,10) day, COUNT(*) n, ROUND(SUM(value),2) value FROM attempts WHERE created_at >= ? GROUP BY day ORDER BY day`).bind(since),
      DB.prepare(`SELECT kits, COUNT(*) n, ROUND(SUM(value),2) value FROM attempts WHERE created_at >= ? GROUP BY kits ORDER BY n DESC LIMIT 10`).bind(since),
      DB.prepare(`SELECT COALESCE(state,'?') state, COUNT(*) n, ROUND(SUM(value),2) value FROM attempts WHERE created_at >= ? GROUP BY state ORDER BY n DESC`).bind(since),
      DB.prepare(`SELECT created_at, value, subtotal, shipping, shipping_tier, kits, pieces, name, email, phone, address, suburb, state, postcode, reserved_at, reference
                  FROM attempts WHERE created_at >= ? ORDER BY created_at DESC LIMIT 200`).bind(since)
    ]);
    return json({
      ok: true, days, since,
      attempts: tot.results[0], reserved: res.results[0],
      funnel: Object.fromEntries(funnel.results.map((r) => [r.name, r])),
      by_day: byDay.results, by_kit: byKit.results, by_state: byState.results, recent: recent.results
    });
  } catch (e) { return fail(e); }
}
