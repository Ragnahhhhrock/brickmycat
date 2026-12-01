// PUT /api/projects/:id/upload?n=<file number>&k=<key>  - body is the file itself.
import { json, fail, sameOrigin, now, HttpError } from '../../../../lib/db.js';
import { customerProject, bucket, contentTypeFor, LIMITS } from '../../../../lib/projects.js';

export async function onRequestPut({ request, env, params }) {
  try {
    sameOrigin(request);
    const url = new URL(request.url), n = parseInt(url.searchParams.get('n'), 10);
    const { DB, p } = await customerProject(env, params.id, url.searchParams.get('k'));
    if (p.status !== 'uploading' && p.status !== 'received') throw new HttpError(409, 'This project is no longer taking uploads. Email us to add files.');
    const f = await DB.prepare("SELECT * FROM project_files WHERE project_id = ? AND kind = 'upload' AND n = ?").bind(p.id, n).first();
    if (!f) throw new HttpError(404, 'Unknown file');
    const len = parseInt(request.headers.get('Content-Length') || '0', 10);
    if (!len || len > LIMITS.fileBytes || Math.abs(len - f.size) > 0) throw new HttpError(400, 'File size does not match');
    await bucket(env).put(f.r2_key, request.body, { httpMetadata: { contentType: contentTypeFor(f.name) }, customMetadata: { project: p.id, original: f.name } });
    await DB.prepare("UPDATE project_files SET uploaded_at = ? WHERE id = ?").bind(now(), f.id).run();
    return json({ ok: true, n });
  } catch (e) { return fail(e); }
}
