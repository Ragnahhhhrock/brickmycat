"""
Textured 3D pet (GLB/OBJ/PLY) -> brick models in three sizes, ready for the instruction books and parts lists.

    python pet_to_lego.py <pet.glb> <out_dir> [--species cat] [--name "Mittens"] [--up y|z] [--front -z] [--solid]

--species picks species/<name>.json (colours, wording, book titles); default from $SPECIES or 'cat'.

Writes, in out_dir (same files and schema as the house pipeline, so the booklet, BrickLink, viewer and site all work):
    lego.json                 Large  (tier 'advanced')
    lego-intermediate.json    Medium
    lego-basic.json           Small
    tier-*.jpg                isometric thumbnails
    tiers.json                pieces, steps, size, parts cost and prices per size (lib/tiers.json sets heights and fees)

How a size is made (no Blender needed):
 1. Mesh -> Z-up, feet on z = 0, scaled to the size's height (lib/tiers.json `height_mm`).
 2. Voxelised on the real brick grid: 1 stud (8 mm) across, 1 plate (3.2 mm) up; interior filled.
 3. Each surface voxel takes the fur colour under it (texture or vertex colours), matched in CIELAB to the nearest
    brick colour in PALETTE; isolated specks are cleaned up, small accents (eyes, nose) are kept.
 4. Hollowed to a 2-stud shell (unless --solid) to save parts; hidden voxels take a common colour.
 5. A display base is added under the paws, then every layer is packed into real parts (lego_pack.py).
 6. Buildability: parts not connected (through studs) to the base get support columns added under them, then repack.
"""
import json, math, os, sys
from collections import Counter, defaultdict
import numpy as np
import trimesh
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import lego_pack as P
import tiers as T

STUD, PLATE = 8.0, 3.2


def species(name=None):
    name = name or os.environ.get('SPECIES') or 'cat'
    return json.load(open(os.path.join(HERE, 'species', name + '.json')))


_a = sys.argv[1:]
SP = species(_a[_a.index('--species') + 1] if '--species' in _a else None)
FUR = SP['fur']                  # brick colours the fur can come out in (names from lego_pack.COLORS)
ACCENT = SP['accent']            # eyes and noses: never despeckled
PALETTE = FUR + ACCENT
BASE_COLOUR = SP['base_colour']


# ------------------------------------------------------------------ colour
def lab(rgb):
    c = np.asarray(rgb, float) / 255
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    xyz = c @ np.array([[0.4124, 0.2126, 0.0193], [0.3576, 0.7152, 0.1192], [0.1805, 0.0722, 0.9505]])
    xyz /= np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def hex_rgb(h): h = h.lstrip('#'); return [int(h[i:i + 2], 16) for i in (0, 2, 4)]
PAL_LAB = lab([hex_rgb(P.COLORS[c][0]) for c in PALETTE])


def nearest_colour(rgb):
    d = ((lab(rgb)[:, None, :] - PAL_LAB[None]) ** 2).sum(-1)
    return [PALETTE[n] for n in d.argmin(1)]


def surface_colours(mesh, pts):
    """RGB of the mesh surface nearest each point (texture, vertex colours or flat material)."""
    closest, _, tri = trimesh.proximity.closest_point(mesh, pts)
    bary = trimesh.triangles.points_to_barycentric(mesh.triangles[tri], closest)
    faces = mesh.faces[tri]
    v = mesh.visual
    if v.kind == 'texture' and getattr(v, 'uv', None) is not None:
        uv = (v.uv[faces] * bary[:, :, None]).sum(1)
        mat = v.material
        img = getattr(mat, 'baseColorTexture', None) or getattr(mat, 'image', None)
        if img is not None:
            a = np.asarray(img.convert('RGB')); h, w = a.shape[:2]
            x = np.clip((uv[:, 0] % 1) * (w - 1), 0, w - 1).astype(int); y = np.clip((1 - uv[:, 1] % 1) * (h - 1), 0, h - 1).astype(int)
            rgb = a[y, x].astype(float)
            f = getattr(mat, 'baseColorFactor', None)
            if f is not None: rgb *= np.asarray(f[:3], float) / (255 if max(f[:3]) > 1 else 1)
            return rgb
        v = v.to_color()
    if v.kind == 'vertex':
        vc = v.vertex_colors[:, :3].astype(float)
        return (vc[faces] * bary[:, :, None]).sum(1)
    if v.kind == 'face':
        return v.face_colors[tri, :3].astype(float)
    return np.tile([160, 160, 160], (len(pts), 1)).astype(float)


# ------------------------------------------------------------------ mesh -> voxels
def load(path, up='y', front='-z'):
    m = trimesh.load(path, force='mesh', process=False)
    if up == 'y':                                   # glTF / Meshy: Y up, +Z front  ->  Z up, -Y front
        m.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, (1, 0, 0)))
    if front in ('+z', 'z'):                         # model faced the other way
        m.apply_transform(trimesh.transformations.rotation_matrix(np.pi, (0, 0, 1)))
    return m


def voxelise(mesh, height_mm, solid=False):
    m = mesh.copy()
    lo, hi = m.bounds; m.apply_translation([-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]])
    m.apply_scale(height_mm / (hi[2] - lo[2]))
    g = m.copy(); g.apply_scale([1 / STUD, 1 / STUD, 1 / PLATE])          # grid units: 1 = stud across, plate up
    vg = g.voxelized(pitch=1.0).fill()
    M = vg.matrix.copy()                                                    # [x, y, z] booleans
    origin = vg.indices_to_points(np.zeros((1, 3), int))[0]
    filled = np.argwhere(M)
    # surface = filled with an empty 6-neighbour
    pad = np.pad(M, 1)
    inner = pad[2:, 1:-1, 1:-1] & pad[:-2, 1:-1, 1:-1] & pad[1:-1, 2:, 1:-1] & pad[1:-1, :-2, 1:-1] & pad[1:-1, 1:-1, 2:] & pad[1:-1, 1:-1, :-2]
    surf = M & ~inner
    sidx = np.argwhere(surf)
    pts = (origin + sidx) * [STUD, STUD, PLATE]                             # back to mm for colour sampling
    names = nearest_colour(surface_colours(m, pts))
    names = limit_palette(names, SP.get('fur_colours', 4))
    col = {tuple(i): n for i, n in zip(sidx, names)}
    col = despeckle(col)
    for _ in range(SP.get('smooth_passes', 2)): col = smooth(col)
    # hidden voxels: hollow to a 2-stud shell, colour from the nearest surface voxel (common colours only)
    dist, (ix, iy, iz) = ndimage.distance_transform_edt(~surf, sampling=(STUD, STUD, PLATE), return_indices=True)
    dominant = Counter(c for c in col.values() if c not in P.RARE and c not in ACCENT).most_common(1)
    dominant = dominant[0][0] if dominant else 'Light Bluish Gray'
    vox = {}
    for i, j, k in filled:
        if surf[i, j, k]: c = col[(i, j, k)]
        else:
            if not solid and dist[i, j, k] > 2 * STUD + 0.1 and k > 0: continue     # hollow (keep the bottom layer solid)
            c = col[(ix[i, j, k], iy[i, j, k], iz[i, j, k])]
            if c in P.RARE or c in ACCENT: c = dominant
        vox[(int(i), int(j), int(k))] = c
    return vox


def limit_palette(names, k):
    """Keep only the k most common fur colours (accents for eyes/nose are always kept); every other voxel takes the nearest
    kept colour. Texture noise then becomes a few clean coats instead of a dozen speckled shades."""
    keep = [c for c, _ in Counter(n for n in names if n not in ACCENT).most_common(k)]
    if not keep: return names
    kl = np.array([PAL_LAB[PALETTE.index(c)] for c in keep])
    out = []
    for n in names:
        if n in keep or n in ACCENT: out.append(n); continue
        l = PAL_LAB[PALETTE.index(n)]; out.append(keep[int(((kl - l) ** 2).sum(1).argmin())])
    return out


def smooth(col):
    """Each non-accent surface voxel takes the majority colour of its 3x3x3 neighbourhood (itself included): stripes become
    clear bands, not salt-and-pepper."""
    out = dict(col)
    for (i, j, k), c in col.items():
        if c in ACCENT: continue
        nb = [col.get((i + a, j + b, k + d)) for a in (-1, 0, 1) for b in (-1, 0, 1) for d in (-1, 0, 1)]
        nb = [n for n in nb if n and n not in ACCENT]
        if nb: out[(i, j, k)] = Counter(nb).most_common(1)[0][0]
    return out


def despeckle(col):
    """A lone voxel whose colour no neighbour shares takes its neighbours' majority colour (accents excepted)."""
    out = dict(col)
    for (i, j, k), c in col.items():
        if c in ACCENT: continue
        nb = [col.get((i + a, j + b, k + d)) for a in (-1, 0, 1) for b in (-1, 0, 1) for d in (-1, 0, 1) if (a, b, d) != (0, 0, 0)]
        nb = [n for n in nb if n]
        if nb and c not in nb: out[(i, j, k)] = Counter(nb).most_common(1)[0][0]
    return out


# ------------------------------------------------------------------ base, groups, support
def add_base(vox):
    """Shift up one plate and lay a display plate under the paws (footprint + 1 stud), joining the feet."""
    v = {(i + 1, j + 1, k + 1): c for (i, j, k), c in vox.items()}
    low = min(k for (_, _, k) in v)
    foot = {(i, j) for (i, j, k) in v if k <= low + 2}
    from shapely.geometry import MultiPoint, Point
    hull = MultiPoint([(i + .5, j + .5) for i, j in foot]).convex_hull.buffer(1.6)
    ni = max(i for i, _, _ in v) + 2; nj = max(j for _, j, _ in v) + 2
    for i in range(ni + 1):
        for j in range(nj + 1):
            if hull.contains(Point(i + .5, j + .5)): v[(i, j, 0)] = BASE_COLOUR
    return v


def group_for(k, head_from):
    return 'Base' if k == 0 else ('Head' if k >= head_from else 'Body')


def unsupported(placements):
    """Placements not connected through studs (stacked overlap) to the base layer."""
    top = {}
    for n, p in enumerate(placements):
        for a in range(p['w']):
            for b in range(p['l']): top[(p['i'] + a, p['j'] + b, p['k'] + p['h'])] = n
    adj = defaultdict(set)
    for n, p in enumerate(placements):
        for a in range(p['w']):
            for b in range(p['l']):
                q = top.get((p['i'] + a, p['j'] + b, p['k']))
                if q is not None: adj[n].add(q); adj[q].add(n)
    seen = {n for n, p in enumerate(placements) if p['k'] == 0}; todo = list(seen)
    while todo:
        n = todo.pop()
        for q in adj[n]:
            if q not in seen: seen.add(q); todo.append(q)
    return [p for n, p in enumerate(placements) if n not in seen]


def pack(vox, head_from):
    kinds = {key: (c, 'wall', group_for(key[2], head_from)) for key, c in vox.items()}
    return P.pack_voxels(kinds)


def buildable(vox, head_from, rounds=6):
    """Pack, then prop up any floating parts with columns down to the next voxel, and repack until all connect."""
    for r in range(rounds):
        pl, inv = pack(vox, head_from)
        bad = unsupported(pl)
        if not bad: return pl, inv, r
        for p in bad:
            for a in range(p['w']):
                for b in range(p['l']):
                    i, j, c = p['i'] + a, p['j'] + b, p['c']
                    k = p['k'] - 1
                    while k >= 0 and (i, j, k) not in vox:
                        vox[(i, j, k)] = c if c not in P.RARE else 'Light Bluish Gray'; k -= 1
    pl, inv = pack(vox, head_from)
    return pl, inv, rounds


# ------------------------------------------------------------------ one size
def make(mesh, tier, name, solid=False):
    cfg = T.CFG['tiers'][tier]
    vox = add_base(voxelise(mesh, cfg['height_mm'], solid=solid))
    top = max(k for (_, _, k) in vox) + 1
    head_from = max(2, int(top * SP.get('head_from', 0.62)))                     # the last book starts at the shoulders
    pl, inv, fixes = buildable(vox, head_from)
    nx = max(p['i'] + p['w'] for p in pl); ny = max(p['j'] + p['l'] for p in pl)
    d = dict(name=name, kind=SP['species'], brand=SP['brand'], tagline=SP['tagline'], scale='1:1 (%s) - 1 stud = 8 mm, 1 plate = 3.2 mm' % cfg['title'], stud=STUD / 1000, plate=PLATE / 1000,
             origin=[0, 0], size=[nx, ny], colours={k: v[0] for k, v in P.COLORS.items()}, placements=pl, inventory=inv,
             roof_from=head_from, support_rounds=fixes, books=SP['books'])
    T.finish(d, tier)
    left = len(unsupported(pl))
    print('%-12s %-6s %5d pieces %3d layers  %dx%d studs  %d mm tall  support rounds %d  floating %d' % (
        tier, cfg['title'], d['totals']['pieces'], d['totals']['steps'], nx, ny, d['totals']['height_mm'], fixes, left))
    return d


def facing_viewer(d):
    """The isometric thumbnail shows the +x/+y faces; turn the model 180 degrees so the pet's face (-y) is seen."""
    nx, ny = d['size']
    pl = [dict(p, i=nx - p['i'] - p['w'], j=ny - p['j'] - p['l']) for p in d['placements']]
    return dict(d, placements=pl)


def main():
    a = sys.argv[1:]
    if len(a) < 2: raise SystemExit(__doc__)
    opt = lambda n, dflt=None: a[a.index(n) + 1] if n in a else dflt
    src, out = a[0], a[1]; os.makedirs(out, exist_ok=True)
    name = opt('--name', SP['default_name'])
    mesh = load(src, up=opt('--up', 'y'), front=opt('--front', '-z'))
    models = {}
    for tier in T.CFG['order']:
        d = models[tier] = make(mesh, tier, name, solid='--solid' in a)
        fn = 'lego.json' if tier == 'advanced' else 'lego-%s.json' % tier
        json.dump(d, open(os.path.join(out, fn), 'w'), separators=(',', ':'))
    u = T.pricing(); rows = []
    for tier in T.CFG['order']:
        d = models[tier]; t = d['totals']; c = T.CFG['tiers'][tier]
        T.thumb(facing_viewer(d), os.path.join(out, 'tier-%s.jpg' % tier))
        rows.append(dict(id=tier, title=c['title'], blurb=c['blurb'], build_time=c['build_time'], pieces=t['pieces'], lots=t['lots'],
                         steps=t['steps'], size_cm=[round(t['footprint_mm'][0] / 10), round(t['footprint_mm'][1] / 10)],
                         height_cm=round(t['height_mm'] / 10), scale=d['scale'].split(' ')[0], grams=t['grams'],
                         parts_low=t['parts_cost']['low'], parts_high=t['parts_cost']['high'], plans_price=T.plans_price(t['pieces'], u),
                         books_price=c['books'], kit_price=T.kit_price(d, tier)))
    json.dump(rows, open(os.path.join(out, 'tiers.json'), 'w'), indent=1)
    for r in rows: print('%-7s %5d pieces  parts $%d-$%d  plans $%d  kit $%d' % (r['title'], r['pieces'], r['parts_low'], r['parts_high'], r['plans_price'], r['kit_price']))


if __name__ == '__main__':
    main()
