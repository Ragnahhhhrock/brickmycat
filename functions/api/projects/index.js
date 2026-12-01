// POST /api/projects  - start a concierge project: customer details + the list of files they'll upload.
// Returns the project id and its secret key (the customer's private link), then the browser uploads each file.
import { db, body, json, fail, sameOrigin, str, now, sha256, randomKey, HttpError } from '../../../lib/db.js';
import { PRODUCTS, LIMITS, UPLOAD_EXT, bucket, safeName, ensureSlug } from '../../../lib/projects.js';

export async function onRequestPost({ request, env }) {
  try {
    sameOrigin(request);
    bucket(env);
    const b = await body(request), DB = await db(env);
    const d = { name: str(b.name, 100), email: str(b.email, 200), phone: str(b.phone, 20), postcode: str(b.postcode, 4), notes: str(b.notes, 4000), product: str(b.product, 20) };
    if (!d.name || !d.name.trim()) throw new HttpError(400, 'Please add your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email || '')) throw new HttpError(400, 'Enter a valid email address.');
    if (d.postcode && !/^\d{4}$/.test(d.postcode)) throw new HttpError(400, 'Enter a 4-digit postcode.');
    if (!b.consent) throw new HttpError(400, 'Please confirm you have permission to use these photos.');
    if (!PRODUCTS[d.product]) d.product = 'unsure';
    const list = Array.isArray(b.files) ? b.files : [];
    if (!list.length) throw new HttpError(400, 'Add at least one plan or photo.');
    if (list.length > LIMITS.files) throw new HttpError(400, `Up to ${LIMITS.files} files per project, please.`);
    let total = 0;
    const files = list.map((f, n) => {
      const name = safeName(f.name), size = Math.floor(Number(f.size) || 0);
      if (!UPLOAD_EXT.test(name)) throw new HttpError(400, `${name}: send PDF, DWG, DXF, SKP, IFC, RVT, ZIP or image files.`);
      if (size <= 0 || size > LIMITS.fileBytes) throw new HttpError(400, `${name} is over ${LIMITS.fileBytes / 1048576} MB.`);
      total += size; return { n, name, size, type: str(f.type, 100) };
    });
    if (total > LIMITS.totalBytes) throw new HttpError(400, `That's over ${LIMITS.totalBytes / 1048576} MB in total. Send the most useful files first.`);

    // light abuse limit: 5 new projects per IP per hour
    const ipHash = await sha256((request.headers.get('CF-Connecting-IP') || '') + (env.ADMIN_TOKEN || 'salt'));
    const recent = await DB.prepare("SELECT COUNT(*) n FROM projects WHERE ip_hash = ? AND created_at >= ?").bind(ipHash, new Date(Date.now() - 36e5).toISOString()).first();
    if (recent.n >= 5) throw new HttpError(429, 'Too many uploads from your connection. Please try again in an hour.');

    const id = 'p' + Date.now().toString(36) + randomKey(4).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4);
    const key = randomKey(24), t = now();
    const stmts = [DB.prepare(`INSERT INTO projects (id, key_hash, access_key, created_at, updated_at, status, name, email, phone, postcode, product, notes, file_count, bytes, ip_hash, country)
      VALUES (?,?,?,?,?, 'uploading', ?,?,?,?,?,?,?,?,?,?)`).bind(id, await sha256(key), key, t, t, d.name.trim(), d.email.trim(), d.phone, d.postcode, d.product, d.notes, files.length, total, ipHash, str(request.cf && request.cf.country, 2))];
    files.forEach((f) => stmts.push(DB.prepare("INSERT INTO project_files (project_id, kind, n, name, size, type, r2_key) VALUES (?, 'upload', ?,?,?,?,?)")
      .bind(id, f.n, f.name, f.size, f.type, `projects/${id}/uploads/${String(f.n).padStart(2, '0')}-${f.name}`)));
    if (d.notes) stmts.push(DB.prepare("INSERT INTO project_messages (project_id, created_at, author, text) VALUES (?,?,?,?)").bind(id, t, 'customer', d.notes));
    await DB.batch(stmts);
    await ensureSlug(DB, { id, product: d.product, postcode: d.postcode }).catch(() => {});   // share stub from day one
    return json({ ok: true, id, key, files: files.map((f) => ({ n: f.n, name: f.name })) });
  } catch (e) { return fail(e); }
}
