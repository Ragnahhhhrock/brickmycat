// Shared helpers for the Pages Functions in /functions.
// Storage: Cloudflare D1 database bound to the Pages project as `DB`.

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS attempts (
     id TEXT PRIMARY KEY, checkout_id TEXT, session TEXT, created_at TEXT NOT NULL,
     value REAL NOT NULL, subtotal REAL, shipping REAL, gst REAL, currency TEXT,
     shipping_tier TEXT, kits TEXT, items TEXT, pieces INTEGER,
     name TEXT, email TEXT, phone TEXT, address TEXT, suburb TEXT, state TEXT, postcode TEXT,
     reserved_at TEXT, reference TEXT, country TEXT, user_agent TEXT, project_id TEXT)`,
  `CREATE INDEX IF NOT EXISTS attempts_created ON attempts(created_at)`,
  `CREATE TABLE IF NOT EXISTS events (
     id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, session TEXT,
     name TEXT NOT NULL, value REAL, props TEXT, country TEXT)`,
  `CREATE INDEX IF NOT EXISTS events_name_created ON events(name, created_at)`,
  `CREATE TABLE IF NOT EXISTS projects (
     id TEXT PRIMARY KEY, key_hash TEXT NOT NULL, access_key TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
     status TEXT NOT NULL, name TEXT, email TEXT, phone TEXT, postcode TEXT, product TEXT, notes TEXT,
     file_count INTEGER DEFAULT 0, bytes INTEGER DEFAULT 0, quote REAL, pieces INTEGER,
     reserved_at TEXT, reference TEXT, ip_hash TEXT, country TEXT)`,
  `CREATE INDEX IF NOT EXISTS projects_created ON projects(created_at)`,
  `CREATE TABLE IF NOT EXISTS project_files (
     id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER,
     name TEXT NOT NULL, size INTEGER, type TEXT, r2_key TEXT NOT NULL, uploaded_at TEXT, deleted_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS project_files_p ON project_files(project_id, kind)`,
  `CREATE TABLE IF NOT EXISTS project_messages (
     id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL, created_at TEXT NOT NULL, author TEXT NOT NULL, text TEXT NOT NULL)`
];
let ready = false;
export async function db(env) {
  if (!env.DB) throw new HttpError(503, 'Database not connected: bind a D1 database as DB in the Pages project settings.');
  if (!ready) {
    await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
    // columns added after the first release (fail harmlessly if they already exist)
    for (const sql of ['ALTER TABLE attempts ADD COLUMN project_id TEXT',
      // paid parts list + plans: when, how much, how (stripe / admin), and the Stripe checkout session id
      'ALTER TABLE projects ADD COLUMN unlocked_at TEXT', 'ALTER TABLE projects ADD COLUMN unlock_price REAL',
      'ALTER TABLE projects ADD COLUMN unlock_method TEXT', 'ALTER TABLE projects ADD COLUMN unlock_ref TEXT',
      // descriptive, shareable link stub: /m/<words>-<6 random chars>
      'ALTER TABLE projects ADD COLUMN slug TEXT',
      // indicative cost of the parts (whole AUD), shown before the customer pays for plans
      'ALTER TABLE projects ADD COLUMN parts_cost_low INTEGER', 'ALTER TABLE projects ADD COLUMN parts_cost_high INTEGER',
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_slug ON projects(slug)',
      // build tiers (Basic / Intermediate / Advanced): per-tier stats JSON, which tier's plans are paid for,
      // admin kit-price overrides JSON, and the tier of a reserved kit
      'ALTER TABLE projects ADD COLUMN tiers TEXT', 'ALTER TABLE projects ADD COLUMN unlock_tier TEXT',
      'ALTER TABLE projects ADD COLUMN tier_quotes TEXT', 'ALTER TABLE projects ADD COLUMN kit_tier TEXT']) { try { await env.DB.prepare(sql).run(); } catch (e) { /* exists */ } }
    ready = true;
  }
  return env.DB;
}

export class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

const HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
export const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: HEADERS });
export function fail(e) {
  const status = e instanceof HttpError ? e.status : 500;
  if (status === 500) console.error(e);
  return json({ ok: false, error: status === 500 ? 'Server error' : e.message }, status);
}

// Accept JSON sent as application/json or text/plain (navigator.sendBeacon), max 32 KB.
export async function body(request) {
  const text = await request.text();
  if (text.length > 32768) throw new HttpError(413, 'Too large');
  try { return JSON.parse(text || '{}'); } catch { throw new HttpError(400, 'Invalid JSON'); }
}

// Only accept writes from our own pages.
export function sameOrigin(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return; // sendBeacon from some browsers omits Origin; allowed
  const host = new URL(request.url).host;
  if (new URL(origin).host !== host) throw new HttpError(403, 'Forbidden');
}

export const str = (v, n = 200) => (v == null ? null : String(v).slice(0, n));
export const num = (v, max = 1e6) => { const x = Number(v); return Number.isFinite(x) ? Math.max(0, Math.min(max, x)) : null; };
export const now = () => new Date().toISOString();
export const id = () => crypto.randomUUID();

// Admin endpoints: header  Authorization: Bearer <ADMIN_TOKEN>
export function authorise(request, env) {
  if (!env.ADMIN_TOKEN) throw new HttpError(503, 'ADMIN_TOKEN is not set in the Pages project settings.');
  const got = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const a = new TextEncoder().encode(got), b = new TextEncoder().encode(env.ADMIN_TOKEN);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] || 0) ^ b[i];
  if (diff) throw new HttpError(401, 'Wrong admin token');
}
export async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export function randomKey(bytes = 24) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
