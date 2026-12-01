// GET /api/share/:slug/lego.json | /api/share/:slug/<image>   - public, view-only data for the shareable model page (/m/:slug).
// Only the brick model (always WITHOUT its parts list, even if the owner has unlocked) and preview images are ever served here.
// Instruction books, uploads and everything else are refused: they need the owner's private link.
import { fail, HttpError } from '../../../../lib/db.js';
import { withPartsCost } from '../../../../lib/partsCost.js';
import { projectBySlug, bucket, lockedModel } from '../../../../lib/projects.js';

const IMAGE = /^[\w.\- ]+\.(png|jpe?g|webp)$/i;

export async function onRequestGet({ env, params }) {
  try {
    const { DB, p } = await projectBySlug(env, params.slug);
    const name = String(params.name);
    if (!p || !(name === 'lego.json' || IMAGE.test(name))) throw new HttpError(404, 'Not found');
    const f = await DB.prepare("SELECT * FROM project_files WHERE project_id = ? AND kind = 'output' AND name = ? AND deleted_at IS NULL").bind(p.id, name).first();
    if (!f) throw new HttpError(404, 'Not found');
    const obj = await bucket(env).get(f.r2_key);
    if (!obj) throw new HttpError(404, 'Not found');
    const base = { 'Content-Type': f.type || 'application/octet-stream', 'Content-Disposition': `inline; filename="${f.name}"`, 'X-Robots-Tag': 'noindex', 'Cache-Control': 'public, max-age=300' };
    if (name === 'lego.json') {
      const d = withPartsCost(await obj.json());
      const body = lockedModel(d, 0); delete body.unlock_price; body.shared = true;
      return new Response(JSON.stringify(body), { headers: base });
    }
    return new Response(obj.body, { headers: base });
  } catch (e) { return fail(e); }
}
