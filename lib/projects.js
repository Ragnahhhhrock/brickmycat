// Concierge projects: customer uploads (R2 bucket bound as UPLOADS) and our outputs.
import { db, HttpError, sha256 } from './db.js';
import { unlockPrice, CREDIT_TOWARD_KIT, tierOffers, tierRank, isTier, TIERS } from './pricing.js';

export const STATUSES = ['uploading', 'received', 'designing', 'preview', 'reserved', 'ordered', 'shipped', 'closed'];
export const PRODUCTS = { sitting: 'Sitting pose', loaf: 'Loaf pose', 'as-photographed': 'As photographed', unsure: 'Not sure yet' };
export const LIMITS = { files: 12, fileBytes: 50 * 1024 * 1024, totalBytes: 300 * 1024 * 1024 };
export const UPLOAD_EXT = /\.(pdf|dwg|dxf|skp|ifc|rvt|jpe?g|png|heic|heif|webp|tiff?|zip)$/i;
export const OUTPUT_EXT = /\.(json|png|jpe?g|webp|pdf|glb|mp4|webm)$/i;

export function bucket(env) {
  if (!env.UPLOADS) throw new HttpError(503, 'File storage not connected: bind an R2 bucket as UPLOADS in the Pages project settings.');
  return env.UPLOADS;
}
export function safeName(name) {
  const base = String(name || 'file').split(/[\\/]/).pop().normalize('NFKD').replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '-').slice(-120);
  return base || 'file';
}
export const contentTypeFor = (name) => ({
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', json: 'application/json',
  glb: 'model/gltf-binary', mp4: 'video/mp4', webm: 'video/webm', heic: 'image/heic', heif: 'image/heif', tif: 'image/tiff', tiff: 'image/tiff',
  zip: 'application/zip', dxf: 'application/dxf', dwg: 'application/acad' }[String(name).split('.').pop().toLowerCase()] || 'application/octet-stream');

// Shareable link stub: <descriptive words>-<6 random chars>, e.g. 75-dundas-road-inglewood-k7m3qx.
// The random suffix is what keeps it unguessable (~31^6 = 887 million); the words are only for people.
const SLUG_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
export function slugWords(title) {
  return String(title || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '') || 'brick-home';
}
export function randomSuffix(n = 6) { let s = ''; for (const b of crypto.getRandomValues(new Uint8Array(n))) s += SLUG_CHARS[b % SLUG_CHARS.length]; return s; }
export const isSlug = (s) => typeof s === 'string' && s.length <= 70 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s);
export const slugTitle = (slug) => String(slug || '').replace(/-[a-z0-9]{6}$/, '').split('-').map((w) => (w[0] ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
// every project gets a stub the first time it is touched (older projects have none)
export async function ensureSlug(DB, p) {
  if (p.slug) return p.slug;
  const slug = `${slugWords((p.name ? p.name.split(' ')[0] + ' cat' : 'cat') + ' ' + (p.postcode || ''))}-${randomSuffix()}`;
  await DB.prepare('UPDATE projects SET slug = ? WHERE id = ? AND slug IS NULL').bind(slug, p.id).run();
  p.slug = slug; return slug;
}
// re-title (e.g. "75 Dundas Road, Inglewood") but keep the random suffix so the secret part of the link doesn't change
export async function retitleSlug(DB, p, title) {
  await ensureSlug(DB, p);
  const slug = `${slugWords(title)}-${p.slug.slice(-6)}`;
  if (slug !== p.slug) { await DB.prepare('UPDATE projects SET slug = ? WHERE id = ?').bind(slug, p.id).run(); p.slug = slug; }
  return slug;
}
export async function projectBySlug(env, slug) {
  const DB = await db(env);
  if (!isSlug(slug)) return { DB, p: null };
  return { DB, p: await DB.prepare('SELECT * FROM projects WHERE slug = ?').bind(slug).first() };
}
export const sharePath = (p) => (p.slug ? '/m/' + p.slug : null);

// Customer access: project id + secret key (only its SHA-256 is stored)
export async function customerProject(env, id, key) {
  const DB = await db(env);
  if (!id || !key) throw new HttpError(401, 'Missing project link');
  const p = await DB.prepare("SELECT * FROM projects WHERE id = ?").bind(String(id).slice(0, 40)).first();
  if (!p || p.key_hash !== await sha256(String(key))) throw new HttpError(404, 'Project not found. Check you used the full link.');
  await ensureSlug(DB, p);
  return { DB, p };
}
export async function adminProject(env, id) {
  const DB = await db(env);
  const p = await DB.prepare("SELECT * FROM projects WHERE id = ?").bind(String(id).slice(0, 40)).first();
  if (!p) throw new HttpError(404, 'Project not found');
  await ensureSlug(DB, p);
  return { DB, p };
}
export async function files(DB, id, kind) {
  const r = await DB.prepare("SELECT id, kind, n, name, size, type, r2_key, uploaded_at FROM project_files WHERE project_id = ? AND kind = ? AND deleted_at IS NULL ORDER BY n, id").bind(id, kind).all();
  return r.results;
}
export async function messages(DB, id) {
  return (await DB.prepare("SELECT created_at, author, text FROM project_messages WHERE project_id = ? ORDER BY id").bind(id).all()).results;
}
// ---------------------------------------------------------------- build tiers
// Every design is offered as Basic, Intermediate and Advanced (lib/tiers.json). Output files belong to a tier by name:
//   lego.json = Advanced, lego-basic.json, lego-intermediate.json;   tier-<tier>.jpg = its thumbnail (free);
//   PDFs named basic-*.pdf / intermediate-*.pdf belong to those tiers, any other PDF to Advanced.
// Paying for a tier's plans unlocks that tier and every cheaper one; a later upgrade pays only the difference.
const parseJson = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
export const MODEL_FILE = { advanced: 'lego.json', intermediate: 'lego-intermediate.json', basic: 'lego-basic.json' };
export function tierOfFile(name) {
  const n = String(name).toLowerCase();
  const m = n.match(/^lego-([a-z]+)\.json$/) || n.match(/^([a-z]+)[-_].*\.pdf$/) || n.match(/^tier-([a-z]+)\.(?:jpe?g|png|webp)$/);
  return m && isTier(m[1]) ? m[1] : 'advanced';
}
export const isModelFile = (name) => /^lego(-[a-z]+)?\.json$/i.test(String(name));
export const isTierThumb = (name) => /^tier-[a-z]+\.(jpe?g|png|webp)$/i.test(String(name));
// Which tier's plans the customer has. Projects unlocked before tiers existed paid for the full model.
export const unlockedTier = (p) => p.unlock_tier || (p.unlocked_at ? 'advanced' : null);
export const isUnlocked = (p) => !!unlockedTier(p);
export const hasTier = (p, tier) => { const u = unlockedTier(p); return !!u && tierRank(u) >= tierRank(tier); };
// Paid deliverables: the instruction-book PDFs. (lego*.json is served free but without its parts list; see lockedModel.)
export const isPaidOutput = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
export const isLockedFor = (p, f) => isPaidOutput(f) && !hasTier(p, tierOfFile(f.name));
// Per-tier stats stored on the project. Projects published before tiers existed have only the Advanced model.
export function storedTiers(p) {
  const t = parseJson(p.tiers) || {};
  if (!t.advanced && p.pieces) t.advanced = { pieces: p.pieces, parts_low: p.parts_cost_low || null, parts_high: p.parts_cost_high || null };
  return t;
}
export function kitOverrides(p) {
  const o = parseJson(p.tier_quotes) || {};
  if (o.advanced == null && p.quote) o.advanced = p.quote;      // the old single "kit price" field is the Advanced kit
  return o;
}
export const offers = (p) => tierOffers(storedTiers(p), { overrides: kitOverrides(p), unlockedTier: unlockedTier(p), paid: p.unlock_price || 0 });
// What the free preview gets: the model to draw, without part numbers, names or the inventory.
export function lockedModel(d, price) {
  const out = { ...d };
  delete out.inventory;
  out.placements = (d.placements || []).map(({ p: _part, n: _name, ...rest }) => rest);
  out.locked = true; out.unlock_price = price;
  return out;
}
export function publicProject(p) {
  const unlocked = isUnlocked(p), tiers = offers(p), adv = tiers.find((t) => t.id === 'advanced');
  const price = unlocked ? p.unlock_price : (adv ? adv.plans_price : unlockPrice(p.pieces));
  const kitTier = p.kit_tier || null, kit = tiers.find((t) => t.id === (kitTier || 'advanced'));
  return { id: p.id, status: p.status, name: p.name, has_email: !!p.email, product: p.product, product_name: PRODUCTS[p.product] || p.product,
    share: sharePath(p), created_at: p.created_at, updated_at: p.updated_at, quote: kit ? kit.kit_price : p.quote, pieces: p.pieces, reserved_at: p.reserved_at, reference: p.reference, file_count: p.file_count,
    unlocked, unlock_price: price, unlock_tier: unlockedTier(p), kit_tier: kitTier, tiers,
    parts_cost: p.parts_cost_low && p.parts_cost_high ? { low: p.parts_cost_low, high: p.parts_cost_high, currency: 'AUD' } : null, unlocked_at: p.unlocked_at || null, kit_credit: unlocked && CREDIT_TOWARD_KIT ? (p.unlock_price || 0) : 0 };
}
export const tierTitle = (t) => (TIERS.tiers[t] || {}).title || t;
export function siteUrl(request, env) { return env.SITE_URL || new URL(request.url).origin; }
