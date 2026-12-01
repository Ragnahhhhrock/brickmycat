// GET /api/admin/projects  - all concierge projects, newest first.
import { db, json, fail, authorise } from '../../../../lib/db.js';

export async function onRequestGet({ request, env }) {
  try {
    authorise(request, env);
    const DB = await db(env);
    const r = await DB.prepare(`SELECT p.id, p.slug, p.created_at, p.updated_at, p.status, p.name, p.email, p.postcode, p.product, p.file_count, p.bytes, p.quote, p.reference, p.unlocked_at, p.unlock_price,
        (SELECT COUNT(*) FROM project_files f WHERE f.project_id = p.id AND f.kind = 'output' AND f.deleted_at IS NULL) outputs,
        (SELECT COUNT(*) FROM project_files f WHERE f.project_id = p.id AND f.kind = 'upload' AND f.uploaded_at IS NOT NULL AND f.deleted_at IS NULL) received
      FROM projects p ORDER BY p.created_at DESC LIMIT 500`).all();
    const counts = {}; r.results.forEach((p) => { counts[p.status] = (counts[p.status] || 0) + 1; });
    return json({ ok: true, projects: r.results, counts });
  } catch (e) { return fail(e); }
}
