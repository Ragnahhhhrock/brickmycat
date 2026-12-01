// Pricing for every design. Each design is offered as three builds (lib/tiers.json): Basic, Intermediate and Advanced.
// Designing and previewing a model is free. For each tier the customer can buy:
//   - the plans: full parts list + PDF instruction books        price = clamp(round(pieces × RATE), MIN, MAX)
//   - a complete kit: parts + bagging + printed books + delivery price = kitPrice() below
// Prices are worked out on the server from the tier's model, never from the browser. AUD, GST included.
//
//   demo home   Basic 141 pieces -> plans $9, kit $45    Intermediate 1,227 -> $31, $320    Advanced 1,796 -> $45, $495
//
// pipeline/tiers.py does the same maths for the demo /builds/ page; keep the two in step. Change the numbers here
// (plans) or in lib/tiers.json (kit fees, printed books, shipping) only.
import T from './tiers.json';

export const UNLOCK = { flat: 15, currency: 'aud' };   // one price for every portrait (parts list + build guide PDF)
export const TIERS = T;
export const TIER_ORDER = T.order;                       // cheapest first
export const tierRank = (t) => T.order.indexOf(t);       // -1 = unknown
export const isTier = (t) => tierRank(t) >= 0;

// Money the customer paid for plans is credited against a physical kit for the same project.
export const CREDIT_TOWARD_KIT = true;

export function unlockPrice(pieces) {
  const n = Number(pieces);
  if (!Number.isFinite(n) || n <= 0) return null;   // no model yet, so no price yet
  return UNLOCK.flat;
}

export function shipping(grams) {
  for (const [limit, cost] of T.shipping_tiers) if (grams <= limit) return cost;
  return T.shipping_tiers[T.shipping_tiers.length - 1][1];
}

// Complete kit, all-in (AUD incl. GST and delivery in Australia). Parts are costed at the LOW end of the indicative
// estimate because we buy in bulk; that lands within a few dollars of the shop's itemised kit price.
// stats: { pieces, grams, parts_low } for the tier (see tierStats).
export function kitPrice(stats, tier) {
  return null;   // kits are not offered: the product is the parts list + build guide only
  const c = T.tiers[tier];
  if (!c || !stats || !stats.parts_low) return null;
  const r = T.round_kit_to;
  return Math.ceil((stats.parts_low + c.kit_fee + c.books + shipping((stats.grams || 0) + T.grams.packaging)) / r) * r;
}

// What we store per tier on a project, read from that tier's lego.json (totals.* come from pipeline/tiers.py;
// older models without them get sensible fallbacks).
export function tierStats(d, partsCost) {
  const t = (d && d.totals) || {}, pc = t.parts_cost || partsCost || null;
  const baseplates = (d.inventory || []).filter((i) => /^Baseplate/.test(i.name)).reduce((s, i) => s + (i.qty || 0), 0);
  return {
    pieces: t.pieces || null,
    steps: t.steps || (d.layers ? d.layers.length : null),
    size_cm: t.footprint_mm ? [Math.round(t.footprint_mm[0] / 10), Math.round(t.footprint_mm[1] / 10)] : null,
    grams: t.grams || Math.round(((t.pieces || 0) - baseplates) * T.grams.per_piece + baseplates * T.grams.baseplate),
    parts_low: pc ? pc.low : null, parts_high: pc ? pc.high : null
  };
}

// The three offers for a project, cheapest first, with prices. `stored` is the project's tiers JSON.
// overrides: { <tier>: kit price } set by admin. paid: what has already been paid for plans (upgrades pay the difference).
export function tierOffers(stored, { overrides = {}, unlockedTier = null, paid = 0 } = {}) {
  const have = stored || {}, ur = unlockedTier ? tierRank(unlockedTier) : -1;
  return T.order.filter((id) => have[id] && have[id].pieces).map((id) => {
    const s = have[id], c = T.tiers[id], plans = unlockPrice(s.pieces), rank = tierRank(id);
    const kit = overrides[id] != null ? overrides[id] : kitPrice(s, id);
    return { id, title: c.title, blurb: c.blurb, build_time: c.build_time, books_price: c.books, ...s,
      plans_price: plans, unlocked: rank <= ur,
      pay_now: rank <= ur ? 0 : Math.max(0, Math.round((plans - paid) * 100) / 100),   // an upgrade pays only the difference
      kit_price: kit };
  });
}
