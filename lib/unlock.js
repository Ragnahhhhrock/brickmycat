// Marks a project's parts list + plans as paid for, for one build tier (Basic / Intermediate / Advanced).
// Used by the Stripe webhook, the return-from-checkout check and the admin "grant access" control.
// A tier also unlocks every cheaper tier. Buying a higher tier later is an upgrade: the amount adds to what was paid.
// Safe to call more than once for the same payment: nothing changes unless the tier goes up.
import { now } from './db.js';
import { sendEmail, notifyTo, wrap, button, esc } from './email.js';
import { siteUrl, unlockedTier, tierTitle } from './projects.js';
import { tierRank, isTier } from './pricing.js';

export async function markUnlocked(env, DB, p, { amount, ref, method, tier = 'advanced' }, request) {
  if (!isTier(tier)) tier = 'advanced';
  const had = unlockedTier(p);
  if (had && tierRank(had) >= tierRank(tier)) return false;     // already has this tier (or better)
  const t = now();
  // guarded on the tier we saw, so two notifications for one payment can't both add the amount
  const r = await DB.prepare(`UPDATE projects SET unlocked_at = COALESCE(unlocked_at, ?), unlock_price = COALESCE(unlock_price, 0) + ?, unlock_tier = ?,
      unlock_method = ?, unlock_ref = ?, updated_at = ? WHERE id = ? AND COALESCE(unlock_tier, CASE WHEN unlocked_at IS NULL THEN '' ELSE 'advanced' END) = ?`)
    .bind(t, amount, tier, method, ref || null, t, p.id, had || '').run();
  const changed = !!(r.meta && r.meta.changes);
  if (!changed) return false;
  await DB.prepare('INSERT INTO events (created_at, session, name, value, props, country) VALUES (?,?,?,?,?,?)')
    .bind(t, null, 'project_unlocked', amount, JSON.stringify({ method, tier, upgrade_from: had, product: p.product, pieces: p.pieces }), p.country || null).run();
  if (method === 'stripe') {
    const link = `${siteUrl(request, env)}/project/?id=${p.id}&k=${encodeURIComponent(p.access_key)}`;
    const paid = '$' + Number(amount).toFixed(2) + ' AUD', what = `${tierTitle(tier)} parts list and plans`;
    const total = '$' + Number((p.unlock_price || 0) + amount).toFixed(2) + ' AUD';
    await sendEmail(env, { to: p.email, replyTo: notifyTo(env), subject: `Your ${what} are unlocked – Brick My Cat`,
      text: `Hi ${p.name},\n\nThanks. Your ${what} are unlocked (${paid}, GST included).\n\nOpen your project: ${link}\n\nIf you order a kit from us, ${total} comes off the kit price.\n\nBrick My Cat`,
      html: wrap('Your plans are unlocked', `<p>Hi ${esc(p.name)},</p><p>Thanks. Your ${esc(what)} are unlocked (${esc(paid)}, GST included).</p>${button(link, 'Open your project')}<p style="font-size:13px;color:#5F6877">If you order a kit from us, ${esc(total)} comes off the kit price.</p>`) });
    await sendEmail(env, { to: notifyTo(env), replyTo: p.email, subject: `Unlocked: ${p.name} paid ${paid} (${tierTitle(tier)}${had ? ', upgrade from ' + tierTitle(had) : ''})`,
      text: `${p.name} <${p.email}> paid ${paid} for the ${what}${had ? ' (upgrade from ' + tierTitle(had) + ')' : ''}.\nAdmin: ${siteUrl(request, env)}/admin/#project=${p.id}` });
  }
  return true;
}
