// GET    /api/admin/projects/:id   - full project (customer details, files, messages)
// PATCH  /api/admin/projects/:id   {status?, quote?, tier_quotes?: {basic?, intermediate?, advanced?}, pieces?, parts_cost?: {low, high}, unlock?, unlock_tier?, message?, notify?}
//        unlock: true = give the parts list + plans free (for unlock_tier, default advanced), false = lock again. tier_quotes: kit price
//        overrides per build (empty/null = use the worked-out price). Update and optionally email the customer.
// DELETE /api/admin/projects/:id?what=uploads  - delete the customer's uploaded files (privacy policy: 90 days after delivery)
import { json, fail, authorise, body, now, num, str, HttpError } from '../../../../../lib/db.js';
import { adminProject, files, messages, bucket, STATUSES, PRODUCTS, siteUrl, retitleSlug, sharePath, offers, kitOverrides } from '../../../../../lib/projects.js';
import { sendEmail, notifyTo, wrap, button, esc } from '../../../../../lib/email.js';
import { markUnlocked } from '../../../../../lib/unlock.js';
import { unlockPrice, isTier } from '../../../../../lib/pricing.js';

export async function onRequestGet({ request, env, params }) {
  try {
    authorise(request, env);
    const { DB, p } = await adminProject(env, params.id);
    const [up, out, msgs] = await Promise.all([files(DB, p.id, 'upload'), files(DB, p.id, 'output'), messages(DB, p.id)]);
    const attempts = (await DB.prepare('SELECT created_at, value, reserved_at, reference FROM attempts WHERE project_id = ? ORDER BY created_at DESC').bind(p.id).all()).results;
    delete p.key_hash; delete p.ip_hash;
    p.link = `${siteUrl(request, env)}/project/?id=${p.id}&k=${encodeURIComponent(p.access_key)}`; delete p.access_key;
    p.share_link = `${siteUrl(request, env)}${sharePath(p)}`;
    p.unlock_quote = unlockPrice(p.pieces);
    p.offers = offers(p);                     // the three builds with plans and kit prices
    p.kit_overrides = kitOverrides(p);
    return json({ ok: true, project: p, uploads: up, outputs: out, messages: msgs, attempts });
  } catch (e) { return fail(e); }
}

const STATUS_EMAIL = {
  designing: ['We’re designing your model', 'We’ve checked your files and started designing your brick model. We’ll email you when your preview is ready.'],
  preview: ['Your brick model is ready to preview', 'Your brick model is ready. Open your project to explore it in 3D and tell us if anything needs changing. When you’re happy with it, you can unlock the full parts list and instruction books.'],
  ordered: ['Your order is confirmed', 'Thanks for your order. We’re gathering and bagging your parts now.'],
  shipped: ['Your kit is on its way', 'Your kit has shipped. Happy building!']
};

export async function onRequestPatch({ request, env, params }) {
  try {
    authorise(request, env);
    const b = await body(request);
    const { DB, p } = await adminProject(env, params.id);
    const t = now(), sets = ['updated_at = ?'], vals = [t];
    if (b.status != null) { if (!STATUSES.includes(b.status)) throw new HttpError(400, 'Unknown status'); sets.push('status = ?'); vals.push(b.status); }
    if (b.quote !== undefined) { sets.push('quote = ?'); vals.push(b.quote === '' || b.quote === null ? null : num(b.quote, 100000)); }
    if (b.pieces !== undefined) { sets.push('pieces = ?'); vals.push(b.pieces === '' || b.pieces === null ? null : num(b.pieces, 1e6)); }
    if (b.tier_quotes && typeof b.tier_quotes === 'object') {
      const o = {};
      for (const [k, v] of Object.entries(b.tier_quotes)) if (isTier(k) && v !== '' && v != null && num(v, 100000)) o[k] = num(v, 100000);
      sets.push('tier_quotes = ?'); vals.push(Object.keys(o).length ? JSON.stringify(o) : null);
      if (b.quote === undefined) { sets.push('quote = ?'); vals.push(null); }   // the old single kit price is replaced by the per-build ones
    }
    if (b.parts_cost && Number.isFinite(+b.parts_cost.low) && Number.isFinite(+b.parts_cost.high)) { sets.push('parts_cost_low = ?', 'parts_cost_high = ?'); vals.push(Math.round(+b.parts_cost.low), Math.round(+b.parts_cost.high)); }
    if (b.product && PRODUCTS[b.product]) { sets.push('product = ?'); vals.push(b.product); }
    if (typeof b.title === 'string' && b.title.trim()) await retitleSlug(DB, p, b.title);   // descriptive share link, e.g. /m/75-dundas-road-inglewood-k7m3qx
    const stmts = [DB.prepare(`UPDATE projects SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, p.id)];
    const msg = str(b.message, 4000);
    if (msg && msg.trim()) stmts.push(DB.prepare('INSERT INTO project_messages (project_id, created_at, author, text) VALUES (?,?,?,?)').bind(p.id, t, 'us', msg.trim()));
    const link = `${siteUrl(request, env)}/project/?id=${p.id}&k=${encodeURIComponent(p.access_key)}`;
    let emailed = false;
    await DB.batch(stmts);
    if (b.unlock === false) await DB.prepare('UPDATE projects SET unlocked_at = NULL, unlock_price = NULL, unlock_tier = NULL, unlock_method = NULL, unlock_ref = NULL, updated_at = ? WHERE id = ?').bind(now(), p.id).run();
    if (b.unlock === true) await markUnlocked(env, DB, p, { amount: 0, ref: 'admin', method: 'admin', tier: isTier(b.unlock_tier) ? b.unlock_tier : 'advanced' }, request);
    if (b.notify) {
      const [subject, intro] = STATUS_EMAIL[b.status || p.status] || ['An update on your brick model', 'There’s an update on your project.'];
      emailed = await sendEmail(env, { to: p.email, replyTo: notifyTo(env), subject: subject + ' – Brick My Cat',
        text: `Hi ${p.name},\n\n${intro}\n\n${msg ? msg.trim() + '\n\n' : ''}Your project: ${link}\n\nBrick My Cat`,
        html: wrap(subject, `<p>Hi ${esc(p.name)},</p><p>${esc(intro)}</p>${msg ? `<p style="white-space:pre-line">${esc(msg.trim())}</p>` : ''}${button(link, 'Open your project')}`) });
    }
    return json({ ok: true, link, share_link: `${siteUrl(request, env)}${sharePath(p)}`, emailed });
  } catch (e) { return fail(e); }
}

export async function onRequestDelete({ request, env, params }) {
  try {
    authorise(request, env);
    const { DB, p } = await adminProject(env, params.id);
    const up = await files(DB, p.id, 'upload');
    if (up.length) await bucket(env).delete(up.map((f) => f.r2_key));
    await DB.prepare("UPDATE project_files SET deleted_at = ? WHERE project_id = ? AND kind = 'upload'").bind(now(), p.id).run();
    return json({ ok: true, deleted: up.length });
  } catch (e) { return fail(e); }
}
