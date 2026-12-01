// GET /m/:slug  - the public, shareable page for a model: the 3D brick viewer (view-only), with a link-preview card.
// The slug (descriptive words + 6 random characters) is the only thing needed; no private key is put in the page.
import { projectBySlug, slugTitle } from '../../lib/projects.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function onRequestGet({ request, env, params }) {
  const { DB, p } = await projectBySlug(env, params.slug).catch(() => ({ p: null }));
  if (!p) {
    return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Model not found</title><body style="font:16px system-ui;padding:3rem;max-width:32rem;margin:auto"><h1>We couldn’t find that model</h1><p>Check the link, or <a href="/">visit Brick My Cat</a> to turn your own home into bricks.</p>',
      { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex' } });
  }
  const origin = new URL(request.url).origin;
  const title = slugTitle(params.slug);
  const img = await DB.prepare("SELECT name FROM project_files WHERE project_id = ? AND kind = 'output' AND deleted_at IS NULL AND type LIKE 'image/%' ORDER BY (name = 'og.png') DESC, (name LIKE 'preview.%') DESC, id LIMIT 1").bind(p.id).first();
  // every model gets a card: its own og.png (or preview), else the site default
  const url = origin + '/m/' + params.slug, desc = `Explore ${title} as a brick model, in 3D, right in your browser.`, head = `${title} in bricks`;
  const image = img ? origin + '/api/share/' + params.slug + '/' + encodeURIComponent(img.name) : origin + '/twitter-card.png';
  const custom = img && img.name === 'og.png';
  const meta = `<meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Brick My Cat"><meta property="og:locale" content="en_AU">
<meta property="og:title" content="${esc(head)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(image)}"><meta property="og:image:alt" content="${esc(head)}">${custom ? '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' : ''}
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(head)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(image)}"><meta name="twitter:image:alt" content="${esc(head)}">
<meta name="robots" content="noindex">`;
  const cfg = JSON.stringify({ slug: params.slug, title }).replace(/</g, '\\u003c');
  const res = await env.ASSETS.fetch(new Request(new URL('/demo/', request.url)));
  let html = await res.text();
  html = html.replace(/<title>[^<]*<\/title>/i, `<title>${esc(title)} in bricks · Brick My Cat</title>`)
    .replace(/<head[^>]*>/i, (m) => `${m}<script>window.__SHARE=${cfg}</script>${meta}`);
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'strict-origin-when-cross-origin' } });
}
