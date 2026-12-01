// POST /api/projects/:id/submit {k}  - all files uploaded: mark received and send notifications.
import { body, json, fail, sameOrigin, now, HttpError } from '../../../../lib/db.js';
import { customerProject, files, PRODUCTS, siteUrl } from '../../../../lib/projects.js';
import { sendEmail, notifyTo, wrap, button, esc } from '../../../../lib/email.js';

export async function onRequestPost({ request, env, params }) {
  try {
    sameOrigin(request);
    const b = await body(request);
    const { DB, p } = await customerProject(env, params.id, b.k);
    const up = await files(DB, p.id, 'upload');
    const done = up.filter((f) => f.uploaded_at);
    if (!done.length) throw new HttpError(400, 'No files arrived. Please try uploading again.');
    const first = p.status === 'uploading';
    if (first) await DB.prepare("UPDATE projects SET status = 'received', updated_at = ? WHERE id = ?").bind(now(), p.id).run();
    const link = `${siteUrl(request, env)}/project/?id=${p.id}&k=${encodeURIComponent(b.k)}`;
    let emailed = false, notified = false;
    if (first) {
      emailed = await sendEmail(env, { to: p.email, replyTo: notifyTo(env), subject: 'We’ve got your cat photos – Brick My Cat',
        text: `Hi ${p.name || 'there'},\n\nThanks for sending your cat photos. We'll design your brick model and email you when your preview is ready, usually within 3 business days.\n\nYour project page (keep this link private): ${link}\n\nBrick My Cat`,
        html: wrap('We’ve got your cat photos', `<p>Hi ${esc(p.name || 'there')},</p><p>Thanks for sending ${done.length} file${done.length > 1 ? 's' : ''}. We’ll design your brick model and email you when your preview is ready, usually within 3 business days.</p>${button(link, 'Open your project')}<p style="font-size:13px;color:#5F6877">This link is private to you. Anyone with it can see your project.</p>`) });
      notified = await sendEmail(env, { to: notifyTo(env), replyTo: p.email, subject: `New project: ${p.name || p.email} (${PRODUCTS[p.product] || p.product}, ${done.length} files)`,
        text: `${p.name || ''} <${p.email || 'no email'}> ${p.phone || ''} ${p.postcode || ''}\nProduct: ${PRODUCTS[p.product] || p.product}\nFiles: ${done.map((f) => f.name).join(', ')}\nNotes: ${p.notes || '-'}\n\nAdmin: ${siteUrl(request, env)}/admin/#project=${p.id}`,
        html: wrap('New project', `<p><b>${esc(p.name || '')}</b> &lt;${esc(p.email || 'no email')}&gt; ${esc(p.phone || '')} ${esc(p.postcode || '')}<br>Product: ${esc(PRODUCTS[p.product] || p.product)}</p><p>Files: ${done.map((f) => esc(f.name)).join(', ')}</p><p>Notes: ${esc(p.notes || '-')}</p>${button(`${siteUrl(request, env)}/admin/#project=${p.id}`, 'Open in admin')}`) });
    }
    return json({ ok: true, link, emailed, notified, missing: up.length - done.length });
  } catch (e) { return fail(e); }
}
