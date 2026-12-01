// GET /api/admin/file?id=<project file row id>  - download any project file (customer upload or our output).
import { db, fail, authorise, HttpError } from '../../../lib/db.js';
import { bucket } from '../../../lib/projects.js';

export async function onRequestGet({ request, env }) {
  try {
    authorise(request, env);
    const DB = await db(env);
    const f = await DB.prepare('SELECT * FROM project_files WHERE id = ? AND deleted_at IS NULL').bind(parseInt(new URL(request.url).searchParams.get('id'), 10)).first();
    if (!f) throw new HttpError(404, 'File not found');
    const obj = await bucket(env).get(f.r2_key);
    if (!obj) throw new HttpError(404, 'File not in storage');
    return new Response(obj.body, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'Content-Disposition': `attachment; filename="${f.name}"`, 'Cache-Control': 'no-store' } });
  } catch (e) { return fail(e); }
}
