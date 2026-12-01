// GET /api/health - shows whether the database is connected.
import { db, json } from '../../lib/db.js';
export async function onRequestGet({ env }) {
  try { await db(env); return json({ ok: true, db: true }); } catch (e) { return json({ ok: false, db: false, error: e.message }, 503); }
}
