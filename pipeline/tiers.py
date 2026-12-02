"""Basic, Intermediate and Advanced builds for every design.

    python tiers.py <dir>                       # reads <dir>/lego.json (the Advanced model) and writes, next to it:
                                                #   lego-basic.json, lego-intermediate.json   (the simpler builds)
                                                #   tier-basic.jpg, tier-intermediate.jpg, tier-advanced.jpg  (thumbnails)
                                                #   tiers.json                                 (summary: pieces, steps, size, prices)
    python tiers.py site/demo --summary site/builds/tiers.json --thumbs site/assets/img    # the demo house

Advanced is the reference: the full model as designed. The other tiers resample its voxels onto a coarser stud grid
(the tier's `scale`, a fraction of the Advanced grid, set in lib/tiers.json), so fewer, larger parts describe the same
house with less detail, fewer build steps and a lower parts cost:

    Basic         scale 0.3    walls and roof only (no garden, fences, paving or plot), cropped to the house, no baseplate;
                               parts cost under $30
    Intermediate  scale 0.75   about 60% of the parts cost
    Advanced      scale 1      the original

Every tier's lego.json carries `tier`, `roof_from` (first roof layer, used to split the instruction books) and
totals.parts_cost / totals.grams / totals.steps, so the site can price it. Run by scripts/run-job.sh for every project.
Needs Pillow (and nothing from Blender).
"""
import json, math, os, re, sys
from collections import Counter, defaultdict
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import lego_pack as P
import parts_cost as C

ROOT = os.path.join(HERE, '..')
CFG = json.load(open(os.path.join(ROOT, 'lib', 'tiers.json')))
KEEP = 0.3     # a coarse cell is filled if the source voxels cover at least this share of it
WALL_TOP = 20  # default first roof layer (plates) for models that don't say


def voxels(d):
    vox = {}
    for p in d['placements']:
        kind = 'wall' if p['t'] == 'brick' else p['t']
        for a in range(p['w']):
            for b in range(p['l']):
                for c in range(p['h']):
                    vox[(p['i'] + a, p['j'] + b, p['k'] + c)] = (p['c'], kind, p['g'])
    return vox


def resample(vox, r, keep=KEEP):
    blocks = defaultdict(list)
    for (i, j, k), v in vox.items():
        blocks[(int(i * r), int(j * r), int(k * r))].append(v)
    cap = 1 / (r ** 3)
    out = {}
    for key, vs in blocks.items():
        if len(vs) < keep * cap: continue
        out[key] = tuple(Counter(v[n] for v in vs).most_common(1)[0][0] for n in range(3))
    return out


def outline(vox, r, roof_from, keep):
    """The plainest possible house: continuous wall outline up to the eaves (windows and doors count as wall, so the walls
    have no holes) with the roof resampled on top. Walls are projected by column so thin one-stud walls survive coarse grids."""
    wall = {k: v for k, v in vox.items() if k[2] < roof_from}
    roof = {k: v for k, v in vox.items() if k[2] >= roof_from}
    cols, colour = defaultdict(set), defaultdict(Counter)
    for (i, j, k), v in wall.items():
        key = (int(i * r), int(j * r)); cols[key].add((i, j)); colour[key][v[0]] += 1
    out = {}
    for (a, b), s in cols.items():
        if len(s) < max(1, round(0.6 / r)): continue         # a one-stud wall crosses a coarse cell in about 1/r fine columns
        c = colour[(a, b)].most_common(1)[0][0]
        for kz in range(max(1, int(roof_from * r))): out[(a, b, kz)] = (c, 'wall', 'Walls')
    rc, rcol, rtop = defaultdict(set), defaultdict(Counter), defaultdict(int)   # roof: solid mass up to the ridge, no holes
    for (i, j, k), v in roof.items():
        key = (int(i * r), int(j * r)); rc[key].add((i, j)); rcol[key][v[0]] += 1; rtop[key] = max(rtop[key], k + 1)
    for (a, b), s in rc.items():
        if len(s) < keep / (r * r): continue
        c = rcol[(a, b)].most_common(1)[0][0]
        for kz in range(int(roof_from * r), max(int(roof_from * r) + 1, math.ceil(rtop[(a, b)] * r))): out[(a, b, kz)] = (c, 'plate', 'Roof')
    return out


def baseplate_count(d):
    return sum(i['qty'] for i in d['inventory'] if i['name'].startswith('Baseplate'))


def finish(d, tier):
    """Totals, parts cost, weight and step count for a model (in place)."""
    inv = d['inventory']; pl = d['placements']; t = d.setdefault('totals', {})
    t['pieces'] = sum(i['qty'] for i in inv); t['lots'] = len(inv)
    t['footprint_mm'] = [round(d['size'][0] * 8), round(d['size'][1] * 8)]
    t['height_mm'] = round(max(p['k'] + p['h'] for p in pl) * 3.2)
    t['parts_cost'] = C.estimate(inv)
    g = CFG['grams']; bp = baseplate_count(d)
    t['grams'] = round((t['pieces'] - bp) * g['per_piece'] + bp * g['baseplate'])
    d['tier'] = tier
    d['layers'] = sorted({p['k'] for p in pl}); t['steps'] = len(d['layers'])
    return d


def build(adv, tier, r):
    cfg = CFG['tiers'][tier]
    vox = voxels(adv)
    if cfg.get('groups'):                                       # keep only these groups (Basic: Walls + Roof)
        vox = {k: v for k, v in vox.items() if v[2] in cfg['groups']}
    sx, sy = adv['size']
    if cfg.get('crop') and vox:                                 # crop to the house so there is no empty plot around it
        x0 = min(k[0] for k in vox); x1 = max(k[0] for k in vox); y0 = min(k[1] for k in vox); y1 = max(k[1] for k in vox)
        vox = {(i - x0, j - y0, k): v for (i, j, k), v in vox.items()}
        sx, sy = x1 - x0 + 1, y1 - y0 + 1
    roof_from = int(adv.get('roof_from', WALL_TOP))
    if cfg.get('outline'):
        vox = outline(vox, r, roof_from, cfg.get('keep', KEEP))
    else:
        vox = resample(vox, r, cfg.get('keep', KEEP))
    pl, inv = P.pack_voxels(vox)
    nx, ny = math.ceil(sx * r), math.ceil(sy * r)
    if cfg.get('baseplate', True):
        bp = max(1, math.ceil(nx / 48) * math.ceil(ny / 48))   # 48 x 48 baseplates to cover the (smaller) grid
        inv.insert(0, dict(part='4186', name='Baseplate 48 x 48', colour='Green', qty=bp, bl=6, ldraw=2))
    out = {k: v for k, v in adv.items() if k not in ('placements', 'inventory', 'layers', 'totals')}
    out.update(scale='1:%d (%s) - 1 stud = %d mm, 1 plate = %d mm' % (round(42 / r), CFG['tiers'][tier]['title'], round(adv['stud'] * 1000 / r), round(adv['plate'] * 1000 / r)),
               stud=adv['stud'] / r, plate=adv['plate'] / r, size=[nx, ny], placements=pl, inventory=inv,
               roof_from=int(adv.get('roof_from', WALL_TOP) * r))
    return finish(out, tier)


# ------------------------------------------------------------------ prices (same maths as lib/pricing.js)
def pricing():
    js = open(os.path.join(ROOT, 'lib', 'pricing.js')).read()
    return {'flat': float(re.search(r'UNLOCK\s*=\s*\{[^}]*flat:\s*([\d.]+)', js).group(1))}


def plans_price(pieces, u):
    return int(u['flat'])        # one price for every portrait: lib/pricing.js UNLOCK.flat


def shipping(grams):
    for limit, cost in CFG['shipping_tiers']:
        if grams <= limit: return cost
    return CFG['shipping_tiers'][-1][1]


def kit_price(d, tier):
    """Complete kit, all-in: parts at the LOW end of the estimate (we buy in bulk, so below typical single-seller prices;
    this lands within a few dollars of the shop's itemised price) + bagging fee + printed books + delivery, rounded up."""
    t = d['totals']; c = CFG['tiers'][tier]
    r = CFG['round_kit_to']
    return int(math.ceil((t['parts_cost']['low'] + c['kit_fee'] + c['books'] + shipping(t['grams'] + CFG['grams']['packaging'])) / r) * r)


# ------------------------------------------------------------------ thumbnails (isometric, painter's algorithm)
def shade(hexc, f):
    h = hexc.lstrip('#'); return tuple(min(255, int(int(h[n:n + 2], 16) * f)) for n in (0, 2, 4))


def thumb(d, path, W=1200, H=762, ss=2):
    from PIL import Image, ImageDraw
    cols = d['colours']; nx, ny = d['size']
    k_h = 0.4   # plate height in studs
    cs, sn = math.cos(math.radians(30)), 0.5
    def pt(x, y, z): return ((x - y) * cs, (x + y) * sn - z * k_h)
    top = max(p['k'] + p['h'] for p in d['placements'])
    xs, ys = [], []
    for (x, y) in ((0, 0), (nx, 0), (0, ny), (nx, ny)):
        for z in (0, top):
            px, py = pt(x, y, z); xs.append(px); ys.append(py)
    sc = min(W * ss * 0.88 / (max(xs) - min(xs)), H * ss * 0.86 / (max(ys) - min(ys)))
    ox = W * ss / 2 - (max(xs) + min(xs)) / 2 * sc; oy = H * ss / 2 - (max(ys) + min(ys)) / 2 * sc
    def T(x, y, z): px, py = pt(x, y, z); return (px * sc + ox, py * sc + oy)
    img = Image.new('RGB', (W * ss, H * ss), (244, 239, 230)); g = ImageDraw.Draw(img)
    if any(i['name'].startswith('Baseplate') for i in d['inventory']):   # house-only builds have no baseplate to draw
        base = cols.get('Green', '#237841')
        g.polygon([T(0, 0, 0), T(nx, 0, 0), T(nx, ny, 0), T(0, ny, 0)], fill=shade(base, 1.0))
        g.polygon([T(0, ny, 0), T(nx, ny, 0), T(nx, ny, -1), T(0, ny, -1)], fill=shade(base, .7))
        g.polygon([T(nx, 0, 0), T(nx, ny, 0), T(nx, ny, -1), T(nx, 0, -1)], fill=shade(base, .55))
    for p in sorted(d['placements'], key=lambda p: (p['i'] + p['w'] / 2 + p['j'] + p['l'] / 2, p['k'])):
        x0, y0, z0 = p['i'], p['j'], p['k']; x1, y1, z1 = x0 + p['w'], y0 + p['l'], z0 + p['h']; c = cols[p['c']]
        g.polygon([T(x0, y1, z0), T(x1, y1, z0), T(x1, y1, z1), T(x0, y1, z1)], fill=shade(c, .82))   # front (+y)
        g.polygon([T(x1, y0, z0), T(x1, y1, z0), T(x1, y1, z1), T(x1, y0, z1)], fill=shade(c, .62))   # right (+x)
        g.polygon([T(x0, y0, z1), T(x1, y0, z1), T(x1, y1, z1), T(x0, y1, z1)], fill=shade(c, 1.0))   # top
    img.resize((W, H), Image.LANCZOS).save(path, quality=88)


def run(src_dir, summary=None, thumbs=None):
    adv_path = os.path.join(src_dir, 'lego.json')
    adv = json.load(open(adv_path))
    adv.setdefault('roof_from', WALL_TOP)
    finish(adv, 'advanced')
    json.dump(adv, open(adv_path, 'w'), separators=(',', ':'))
    models = {'advanced': adv}
    for tier in CFG['order']:
        if tier == 'advanced': continue
        models[tier] = build(adv, tier, CFG['tiers'][tier]['scale'])
        json.dump(models[tier], open(os.path.join(src_dir, 'lego-%s.json' % tier), 'w'), separators=(',', ':'))
    u = pricing(); rows = []
    tdir = thumbs or src_dir
    for tier in CFG['order']:
        d = models[tier]; t = d['totals']; c = CFG['tiers'][tier]
        thumb(d, os.path.join(tdir, 'tier-%s.jpg' % tier))
        rows.append(dict(id=tier, title=c['title'], blurb=c['blurb'], build_time=c['build_time'], pieces=t['pieces'], lots=t['lots'],
                         steps=t['steps'], size_cm=[round(t['footprint_mm'][0] / 10), round(t['footprint_mm'][1] / 10)],
                         scale=d['scale'].split(' ')[0], grams=t['grams'], parts_low=t['parts_cost']['low'], parts_high=t['parts_cost']['high'],
                         plans_price=plans_price(t['pieces'], u), books_price=c['books'], kit_price=kit_price(d, tier)))
        print('%-12s %5d pieces %3d steps  parts $%d-$%d  plans $%d  kit $%d' % (tier, t['pieces'], t['steps'], t['parts_cost']['low'], t['parts_cost']['high'], rows[-1]['plans_price'], rows[-1]['kit_price']))
    json.dump(rows, open(summary or os.path.join(src_dir, 'tiers.json'), 'w'), indent=1)
    return rows


if __name__ == '__main__':
    a = sys.argv[1:]
    def opt(n):
        return a[a.index(n) + 1] if n in a else None
    run(a[0], summary=opt('--summary'), thumbs=opt('--thumbs'))
