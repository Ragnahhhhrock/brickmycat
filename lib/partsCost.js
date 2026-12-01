// Indicative cost of buying a model's parts (new, typical BrickLink prices, AUD incl. GST, before postage).
// Shown to customers before they pay for the plans, so they know roughly what the whole build will cost.
// The rates live in parts-cost-rates.json (shared with pipeline/parts_cost.py); change them there only.
import R from './parts-cost-rates.json';

function pieceCost(item) {
  const name = String(item.name || '');
  if (R.fixed[name] != null) return R.fixed[name];
  const kind = (name.match(/^(Brick|Plate|Tile|Slope)\b/) || [, 'Other'])[1];
  const k = R.kinds[kind] || R.kinds.Other;
  const m = name.match(/(\d+)\s*x\s*(\d+)/);
  const studs = m ? Number(m[1]) * Number(m[2]) : 2;
  let c = k.base + k.per_stud * studs;
  for (const [needle, f] of Object.entries(R.special_name_factor)) if (name.includes(needle)) c *= f;
  return c * (R.colour_factor[item.colour] ?? R.colour_factor_default);
}

// -> { low, high, currency } in whole dollars, or null when there is no inventory
export function estimatePartsCost(inventory) {
  if (!Array.isArray(inventory) || !inventory.length) return null;
  const mid = inventory.reduce((s, i) => s + pieceCost(i) * (Number(i.qty) || 0), 0);
  const r = R.range.round_to;
  return { low: Math.max(r, Math.floor(mid * R.range.low / r) * r), high: Math.ceil(mid * R.range.high / r) * r, currency: R.currency };
}

// Adds totals.parts_cost to a model (keeps one already worked out by the pipeline)
export function withPartsCost(d) {
  if (!d || !d.totals || d.totals.parts_cost) return d;
  const est = estimatePartsCost(d.inventory);
  return est ? { ...d, totals: { ...d.totals, parts_cost: est } } : d;
}
