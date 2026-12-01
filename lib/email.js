// Optional email via Resend (https://resend.com). Set RESEND_API_KEY (secret) and MAIL_FROM
// (e.g. "Brick My Cat <hello@brickmycat.com>") in the Pages project. NOTIFY_EMAIL is where
// new-project alerts go (default contact@brickmycat.com). Without a key, sending is skipped.
export async function sendEmail(env, { to, subject, text, html, replyTo }) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM || !to) return false;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text, html: html || undefined, reply_to: replyTo || undefined })
    });
    if (!r.ok) console.error('email failed', r.status, await r.text());
    return r.ok;
  } catch (e) { console.error('email error', e); return false; }
}
export const notifyTo = (env) => env.NOTIFY_EMAIL || 'contact@brickmycat.com';
export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function wrap(title, bodyHtml) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1F2B45;line-height:1.5">
  <p style="font-size:20px;font-weight:bold;margin:0 0 12px">brick my <span style="color:#C4502B">cat</span></p>
  <h1 style="font-size:22px;margin:0 0 12px">${esc(title)}</h1>${bodyHtml}
  <p style="color:#5F6877;font-size:13px;margin-top:28px">Brick My Cat · Perth, Western Australia · <a href="mailto:contact@brickmycat.com">contact@brickmycat.com</a></p></div>`;
}
export const button = (href, label) => `<p><a href="${esc(href)}" style="display:inline-block;background:#C4502B;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${esc(label)}</a></p>`;
