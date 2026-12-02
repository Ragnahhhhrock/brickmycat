#!/usr/bin/env node
// Upload a job's outputs to a customer project and mark the preview ready.
//
//   ADMIN_TOKEN=... node scripts/publish-job.mjs <out_dir> --project <id> [--base https://brickmycat.com]
//                    [--title "75 Dundas Road, Inglewood"] [--status preview | --keep-status] [--notify] [--message "text"] [--dry-run]
//   node scripts/publish-job.mjs --list                # find a project id (needs ADMIN_TOKEN)
//
// Uploads: lego.json (the Advanced 3D model), lego-intermediate.json and lego-basic.json (the simpler builds from
// pipeline/tiers.py), tier-*.jpg (each build's thumbnail), preview*.png|jpg (shown in the page) and pdf/*.pdf (the
// instruction books; basic-*.pdf / intermediate-*.pdf belong to those builds). The server prices each build from its model.
// The site then serves the page /project/?id=..&k=.. with the 3D viewer at /model/. Only the PDFs are downloads.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';

const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const base = String(flag('base', process.env.SITE_URL || 'https://brickmycat.com')).replace(/\/$/, '');
const token = process.env.ADMIN_TOKEN;
if (!token) { console.error('Set ADMIN_TOKEN (the same value as in the Pages project settings).'); process.exit(2); }
const H = { Authorization: `Bearer ${token}` };

async function api(path, opts = {}) {
  const r = await fetch(base + path, { ...opts, headers: { ...H, ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(`${opts.method || 'GET'} ${path}: ${r.status} ${j.error || ''}`);
  return j;
}

if (flag('list', false)) {
  const { projects } = await api('/api/admin/projects');
  for (const p of projects.slice(0, 30)) console.log(`${p.id}  ${p.status.padEnd(9)} ${String(p.name).padEnd(20)} ${String(p.slug || '').padEnd(36)} outputs:${p.outputs}`);
  process.exit(0);
}

const dir = args.find((a) => !a.startsWith('--') && existsSync(a) && statSync(a).isDirectory());
const project = flag('project', null);
if (!dir || !project || project === true) { console.error('Usage: publish-job.mjs <out_dir> --project <id>   (see --list)'); process.exit(2); }

const files = [];
for (const f of ['lego.json', 'lego-intermediate.json', 'lego-basic.json']) if (existsSync(join(dir, f))) files.push([f, join(dir, f)]);
for (const f of readdirSync(dir)) if (/^tier-(basic|intermediate|advanced)\.(jpe?g|png|webp)$/i.test(f)) files.push([f, join(dir, f)]);
for (const f of readdirSync(dir)) if (/^preview.*\.(png|jpe?g|webp)$/i.test(f) && f !== 'preview-brick.png') files.push([f, join(dir, f)]);
if (existsSync(join(dir, 'og.png'))) files.push(['og.png', join(dir, 'og.png')]);   // link-preview card for the share page
if (existsSync(join(dir, 'pdf'))) for (const f of readdirSync(join(dir, 'pdf')).sort()) if (/\.pdf$/i.test(f)) files.push([f, join(dir, 'pdf', f)]);
if (!files.some(([n]) => n === 'lego.json')) { console.error('No lego.json in ' + dir); process.exit(1); }

// validate the model before it goes anywhere near a customer
const model = JSON.parse(readFileSync(join(dir, 'lego.json'), 'utf8'));
const t = model.totals || {};
if (!Array.isArray(model.placements) || !model.placements.length || !t.pieces || t.pieces < 100 || t.pieces > 20000) {
  console.error(`Model looks wrong (pieces=${t.pieces}). Not publishing.`); process.exit(1);
}
const builds = [['advanced', t.pieces]];
for (const tier of ['intermediate', 'basic']) {
  const f = join(dir, `lego-${tier}.json`);
  if (!existsSync(f)) { console.warn(`No lego-${tier}.json: the ${tier} build won't be offered. Run: python pipeline/tiers.py ${dir}`); continue; }
  const m = JSON.parse(readFileSync(f, 'utf8')), n = m.totals && m.totals.pieces;
  if (!Array.isArray(m.placements) || !m.placements.length || !n || n < 50 || n >= t.pieces) { console.error(`${tier} build looks wrong (pieces=${n}). Not publishing.`); process.exit(1); }
  builds.push([tier, n]);
}
console.log(`Publishing ${files.length} files to project ${project} at ${base}. Builds: ${builds.map(([b, n]) => `${b} ${n} pieces`).join(', ')}`);
if (flag('dry-run', false)) { files.forEach(([n]) => console.log('  would upload', n)); process.exit(0); }

for (const [name, path] of files) {
  const buf = readFileSync(path);
  await api(`/api/admin/projects/${encodeURIComponent(project)}/output?name=${encodeURIComponent(name)}`,
    { method: 'PUT', body: buf, headers: { 'Content-Length': String(buf.length) } });
  console.log('  uploaded', name, (buf.length / 1e6).toFixed(1) + ' MB');
}
const res = await api(`/api/admin/projects/${encodeURIComponent(project)}`, {
  method: 'PATCH', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ status: flag('keep-status', false) ? undefined : flag('status', 'preview'), title: flag('title', undefined) === true ? undefined : flag('title', undefined), pieces: t.pieces, parts_cost: t.parts_cost, notify: !!flag('notify', false), message: flag('message', undefined) === true ? undefined : flag('message', undefined) })
});
console.log('Shareable link (public, view-only 3D model):', res.share_link);
console.log('Customer page (private):', res.link, res.emailed ? '(customer emailed)' : '(not emailed; add --notify)');
