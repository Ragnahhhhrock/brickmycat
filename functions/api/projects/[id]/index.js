// GET /api/projects/:id?k=<key>  - the customer's project page data.
import { json, fail } from '../../../../lib/db.js';
import { customerProject, files, messages, publicProject, isLockedFor, tierOfFile, isTierThumb, isModelFile } from '../../../../lib/projects.js';

export async function onRequestGet({ request, env, params }) {
  try {
    const { DB, p } = await customerProject(env, params.id, new URL(request.url).searchParams.get('k'));
    const [up, out, msgs] = await Promise.all([files(DB, p.id, 'upload'), files(DB, p.id, 'output'), messages(DB, p.id)]);
    return json({ ok: true, project: publicProject(p),
      uploads: up.map((f) => ({ name: f.name, size: f.size, received: !!f.uploaded_at })),
      outputs: out.map((f) => ({ name: f.name, size: f.size, type: f.type, tier: tierOfFile(f.name), thumb: isTierThumb(f.name), model: isModelFile(f.name), locked: isLockedFor(p, f) })),
      messages: msgs });
  } catch (e) { return fail(e); }
}
