#!/usr/bin/env node
// Download a project's customer photos into a job folder, ready for scripts/run-job.sh.
//
//   ADMIN_TOKEN=... node scripts/auto-job.mjs <project-id> <job_dir> [--base https://brickmycat.com]
//
// Writes <job_dir>/photos/*.jpg|png|webp (HEIC/HEIF are saved as-is; the workflow converts them) and <job_dir>/name.txt
// (the customer's first name, for the model's title). Takes up to 4 photos, in the order they were uploaded.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, extname } from 'node:path';

const [project, dir] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const bi = process.argv.indexOf('--base');
const base = String(bi > 0 ? process.argv[bi + 1] : process.env.SITE_URL || 'https://brickmycat.com').replace(/\/$/, '');
const token = process.env.ADMIN_TOKEN;
if (!token || !project || !dir) { console.error('Usage: ADMIN_TOKEN=... auto-job.mjs <project-id> <job_dir>'); process.exit(2); }
const H = { Authorization: `Bearer ${token}` };
const get = async (path) => { const r = await fetch(base + path, { headers: H }); if (!r.ok) throw new Error(`GET ${path}: ${r.status}`); return r; };

const { project: p, uploads } = await (await get(`/api/admin/projects/${encodeURIComponent(project)}`)).json();
const photos = uploads.filter((f) => f.uploaded_at && /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)).slice(0, 4);
if (!photos.length) { console.error('No photos on project ' + project); process.exit(1); }
mkdirSync(join(dir, 'photos'), { recursive: true });
let n = 0;
for (const f of photos) {
  const buf = Buffer.from(await (await get(`/api/admin/file?id=${f.id}`)).arrayBuffer());
  writeFileSync(join(dir, 'photos', `${++n}${extname(f.name).toLowerCase()}`), buf);
}
writeFileSync(join(dir, 'name.txt'), (String(p.name || '').trim().split(/\s+/)[0] || 'Your cat') + '\n');
console.log(`Fetched ${n} photo(s) for ${project} (${p.name || 'no name'}, status ${p.status})`);
