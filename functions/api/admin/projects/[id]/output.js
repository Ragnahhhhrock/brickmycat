// PUT    /api/admin/projects/:id/output?name=<file name>  - upload one of our outputs (body = file)
// DELETE /api/admin/projects/:id/output?name=<file name>
// Conventions: lego.json = the Advanced brick model for the 3D viewer; lego-basic.json / lego-intermediate.json = the simpler
// builds; tier-<tier>.jpg = each build's thumbnail; preview*.png/jpg = images shown to the customer; *.pdf = Advanced
// instruction books, basic-*.pdf / intermediate-*.pdf = those builds' books. Uploading a model stores that tier's stats
// (pieces, steps, size, weight, parts cost) on the project; its prices are worked out from them (lib/pricing.js).
import { json, fail, authorise, now, HttpError } from '../../../../../lib/db.js';
import { adminProject, bucket, safeName, contentTypeFor, OUTPUT_EXT, isModelFile, tierOfFile, storedTiers } from '../../../../../lib/projects.js';
import { tierStats } from '../../../../../lib/pricing.js';
import { withPartsCost } from '../../../../../lib/partsCost.js';

export async function onRequestPut({ request, env, params }) {
  try {
    authorise(request, env);
    const { DB, p } = await adminProject(env, params.id);
    const name = safeName(new URL(request.url).searchParams.get('name'));
    if (!OUTPUT_EXT.test(name)) throw new HttpError(400, 'Outputs can be JSON, PNG, JPG, WEBP, PDF, GLB, MP4 or WEBM.');
    const size = parseInt(request.headers.get('Content-Length') || '0', 10);
    if (!size || size > 95 * 1048576) throw new HttpError(400, 'File missing or over 95 MB');
    const key = `projects/${p.id}/outputs/${name}`, type = contentTypeFor(name);
    await bucket(env).put(key, request.body, { httpMetadata: { contentType: type } });
    let pieces = null, cost = null, tiers = null;
    if (isModelFile(name)) {   // read the tier's piece count, steps, weight and parts cost for its prices
      try {
        const o = await bucket(env).get(key); const d = withPartsCost(await o.json()), tier = tierOfFile(name);
        tiers = { ...storedTiers(p), [tier]: tierStats(d) };
        if (tier === 'advanced') { pieces = d.totals && d.totals.pieces; cost = d.totals && d.totals.parts_cost; }
      } catch (e) { /* not fatal */ }
    }
    const t = now();
    await DB.batch([
      DB.prepare("UPDATE project_files SET deleted_at = ? WHERE project_id = ? AND kind = 'output' AND name = ? AND deleted_at IS NULL").bind(t, p.id, name),
      DB.prepare("INSERT INTO project_files (project_id, kind, n, name, size, type, r2_key, uploaded_at) VALUES (?, 'output', 0, ?,?,?,?,?)").bind(p.id, name, size, type, key, t),
      DB.prepare('UPDATE projects SET updated_at = ?' + (pieces ? ', pieces = ?' : '') + (cost ? ', parts_cost_low = ?, parts_cost_high = ?' : '') + (tiers ? ', tiers = ?' : '') + ' WHERE id = ?')
        .bind(t, ...(pieces ? [pieces] : []), ...(cost ? [cost.low, cost.high] : []), ...(tiers ? [JSON.stringify(tiers)] : []), p.id)
    ]);
    return json({ ok: true, name, pieces, parts_cost: cost, tiers });
  } catch (e) { return fail(e); }
}

export async function onRequestDelete({ request, env, params }) {
  try {
    authorise(request, env);
    const { DB, p } = await adminProject(env, params.id);
    const name = safeName(new URL(request.url).searchParams.get('name'));
    await bucket(env).delete(`projects/${p.id}/outputs/${name}`);
    await DB.prepare("UPDATE project_files SET deleted_at = ? WHERE project_id = ? AND kind = 'output' AND name = ?").bind(now(), p.id, name).run();
    if (isModelFile(name) && tierOfFile(name) !== 'advanced') {   // that build is no longer offered
      const tiers = storedTiers(p); delete tiers[tierOfFile(name)];
      await DB.prepare('UPDATE projects SET tiers = ? WHERE id = ?').bind(JSON.stringify(tiers), p.id).run();
    }
    return json({ ok: true });
  } catch (e) { return fail(e); }
}
