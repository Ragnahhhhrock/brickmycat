// GET /api/projects/:id/files/:name?k=<key>  - one of our output files (previews, brick model, instructions).
// Paywall, per build tier (lego.json = Advanced, lego-basic.json, lego-intermediate.json; basic-*.pdf etc.): until the
// customer has that tier's plans, its instruction PDFs are refused (402) and its model is served without its parts list
// (no inventory, no part numbers or names).
import { fail, HttpError } from '../../../../../lib/db.js';
import { withPartsCost } from '../../../../../lib/partsCost.js';
import { customerProject, bucket, isPaidOutput, isLockedFor, lockedModel, isModelFile, tierOfFile, hasTier, offers } from '../../../../../lib/projects.js';

export async function onRequestGet({ request, env, params }) {
  try {
    const { DB, p } = await customerProject(env, params.id, new URL(request.url).searchParams.get('k'));
    const f = await DB.prepare("SELECT * FROM project_files WHERE project_id = ? AND kind = 'output' AND name = ? AND deleted_at IS NULL").bind(p.id, String(params.name)).first();
    if (!f) throw new HttpError(404, 'File not found');
    const tier = tierOfFile(f.name), unlocked = hasTier(p, tier);
    if (isLockedFor(p, f)) throw new HttpError(402, 'Unlock the parts list and plans for this build to download this.');
    const obj = await bucket(env).get(f.r2_key);
    if (!obj) throw new HttpError(404, 'File not found');
    const base = { 'Content-Type': f.type || 'application/octet-stream', 'Content-Disposition': `${isPaidOutput(f) ? 'attachment' : 'inline'}; filename="${f.name}"`, 'X-Robots-Tag': 'noindex' };
    if (isModelFile(f.name)) {
      // never cached: what it contains changes the moment the customer pays
      const d = withPartsCost(await obj.json());
      const offer = offers(p).find((o) => o.id === tier);
      const body = unlocked ? d : { ...lockedModel(d, offer ? offer.pay_now : null), tier };
      return new Response(JSON.stringify(body), { headers: { ...base, 'Cache-Control': 'private, no-store' } });
    }
    return new Response(obj.body, { headers: { ...base, 'Cache-Control': isPaidOutput(f) ? 'private, no-store' : 'private, max-age=300' } });
  } catch (e) { return fail(e); }
}
