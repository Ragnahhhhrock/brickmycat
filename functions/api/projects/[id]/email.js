// POST /api/projects/:id/email {k, email}  - the customer adds (or clears) an email after uploading, to be told when the preview is ready.
import { body, json, fail, sameOrigin, str, now, HttpError } from '../../../../lib/db.js';
import { customerProject } from '../../../../lib/projects.js';

export async function onRequestPost({ request, env, params }) {
  try {
    sameOrigin(request);
    const b = await body(request), email = (str(b.email, 200) || '').trim();
    const { DB, p } = await customerProject(env, params.id, b.k);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.');
    await DB.prepare('UPDATE projects SET email = ?, updated_at = ? WHERE id = ?').bind(email, now(), p.id).run();
    return json({ ok: true });
  } catch (e) { return fail(e); }
}
