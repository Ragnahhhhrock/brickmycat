"""
Shared LEGO part catalogue and voxel-to-parts packer (no Blender needed).

pack_voxels(vox) takes {(i, j, k): (colour, kind, group)} on the stud grid (k = plate layer) and returns
(placements, inventory). Used by plan_to_lego.py; the same logic as the packing half of lego_gen.py.
"""
from collections import defaultdict, Counter
COLORS = {  # name: (hex, BrickLink id, LDraw id)
 'White': ('#F4F4F4', 1, 15), 'Tan': ('#E4CD9E', 2, 19), 'Light Bluish Gray': ('#A0A5A9', 86, 71),
 'Dark Bluish Gray': ('#6C6E68', 85, 72), 'Black': ('#1B2A34', 11, 0), 'Green': ('#237841', 6, 2),
 'Bright Green': ('#4B9F4A', 36, 10), 'Dark Green': ('#184632', 80, 288), 'Reddish Brown': ('#582A12', 88, 70),
 'Dark Red': ('#720E0F', 59, 320), 'Dark Tan': ('#958A73', 69, 28), 'Trans-Clear': ('#DDEFF5', 12, 47),
 'Pearl Dark Gray': ('#575857', 77, 148),
 # fur, eye and nose colours (brickmycat)
 'Medium Nougat': ('#AA7D55', 150, 84), 'Nougat': ('#D09168', 28, 92), 'Light Nougat': ('#F6D7B3', 90, 78),
 'Dark Orange': ('#A95500', 68, 484), 'Orange': ('#FE8A18', 4, 25), 'Bright Light Orange': ('#F8BB3D', 110, 191),
 'Dark Brown': ('#352100', 120, 308), 'Yellow': ('#F2CD37', 3, 14), 'Lime': ('#BBE90B', 34, 27),
 'Medium Azure': ('#36AEBF', 156, 322), 'Bright Pink': ('#E4ADC8', 104, 29),
}
# Colours where big parts are hard to buy: pack them with small, widely stocked parts only.
RARE = {'Light Nougat', 'Bright Light Orange', 'Lime', 'Medium Azure', 'Bright Pink', 'Dark Brown', 'Nougat', 'Yellow', 'Pearl Dark Gray'}
RARE_OK = {(1,1),(1,2),(1,3),(1,4),(2,2),(2,4)}
# part catalogue: kind -> list of (w, l, part number, name)  (w <= l, in studs)
CAT = {
 'brick': [(1,1,'3005','Brick 1 x 1'),(1,2,'3004','Brick 1 x 2'),(1,3,'3622','Brick 1 x 3'),(1,4,'3010','Brick 1 x 4'),
           (1,6,'3009','Brick 1 x 6'),(1,8,'3008','Brick 1 x 8'),(2,2,'3003','Brick 2 x 2'),(2,3,'3002','Brick 2 x 3'),
           (2,4,'3001','Brick 2 x 4'),(2,6,'2456','Brick 2 x 6'),(2,8,'3007','Brick 2 x 8')],
 'plate': [(1,1,'3024','Plate 1 x 1'),(1,2,'3023','Plate 1 x 2'),(1,3,'3623','Plate 1 x 3'),(1,4,'3710','Plate 1 x 4'),
           (1,6,'3666','Plate 1 x 6'),(1,8,'3460','Plate 1 x 8'),(2,2,'3022','Plate 2 x 2'),(2,3,'3021','Plate 2 x 3'),
           (2,4,'3020','Plate 2 x 4'),(2,6,'3795','Plate 2 x 6'),(2,8,'3034','Plate 2 x 8'),(2,10,'3832','Plate 2 x 10'),
           (2,12,'2445','Plate 2 x 12'),(4,4,'3031','Plate 4 x 4'),(4,6,'3032','Plate 4 x 6'),(4,8,'3035','Plate 4 x 8'),
           (4,10,'3030','Plate 4 x 10'),(4,12,'3029','Plate 4 x 12'),(6,6,'3958','Plate 6 x 6'),(6,8,'3036','Plate 6 x 8'),
           (6,10,'3033','Plate 6 x 10'),(6,12,'3028','Plate 6 x 12'),(8,8,'41539','Plate 8 x 8')],
 'tile':  [(1,1,'3070b','Tile 1 x 1'),(1,2,'3069b','Tile 1 x 2'),(1,3,'63864','Tile 1 x 3'),(1,4,'2431','Tile 1 x 4'),
           (1,6,'6636','Tile 1 x 6'),(1,8,'4162','Tile 1 x 8'),(2,2,'3068b','Tile 2 x 2'),(2,4,'87079','Tile 2 x 4'),
           (2,6,'69729','Tile 2 x 6')],
}
TRANS_OK = {'brick': {(1,1),(1,2),(1,4),(1,6)}, 'plate': {(1,1),(1,2),(1,4),(1,6),(2,2),(2,4)}}
TRANS_PART = {('brick',1,2):('3065','Brick 1 x 2 without bottom tube'),('brick',1,4):('3066','Brick 1 x 4 without bottom tubes'),
              ('brick',1,6):('3067','Brick 1 x 6 without bottom tubes')}

def pack_layer(cells, kind, colour, prefer_x):
    """Greedy packing of a set of (i,j) cells into catalogue parts. Returns list of (i, j, w_x, l_y, part)."""
    cat = CAT[kind]
    if colour == 'Trans-Clear' and kind in TRANS_OK:
        cat = [p for p in cat if (p[0], p[1]) in TRANS_OK[kind]]
    elif colour in RARE:
        cat = [p for p in cat if (p[0], p[1]) in RARE_OK]
    sizes = []
    for (w, l, pn, nm) in cat:
        sizes.append((w * l, w, l, pn, nm))
    sizes.sort(key=lambda s: (-s[0], -max(s[1], s[2])))
    left = set(cells); out = []
    order = sorted(left, key=(lambda c: (c[1], c[0])) if prefer_x else (lambda c: (c[0], c[1])))
    for c in order:
        if c not in left: continue
        i, j = c
        for area, w, l, pn, nm in sizes:
            placed = False
            orients = [(l, w), (w, l)] if prefer_x else [(w, l), (l, w)]
            for (dx, dy) in orients:
                if all((i+a, j+b) in left for a in range(dx) for b in range(dy)):
                    for a in range(dx):
                        for b in range(dy): left.discard((i+a, j+b))
                    out.append((i, j, dx, dy, pn, nm)); placed = True; break
            if placed: break
    return out


def pack_voxels(vox):
    """Split wall voxels into 3-plate bricks + plates/tiles, then pack each layer into catalogue parts."""
    placements = []
    cols = defaultdict(dict)
    for (i, j, k), v in vox.items(): cols[(i, j)][k] = v
    unit = defaultdict(set)
    for (i, j), ks in cols.items():
        used = set()
        for k in sorted(ks):
            if k in used: continue
            col, kind, grp = ks[k]
            if kind == 'wall' and k % 3 == 0 and all(ks.get(k + d, (None,))[0:2] == (col, 'wall') for d in (1, 2)):
                unit[(k, 'brick', col, grp)].add((i, j)); used |= {k, k+1, k+2}
            else:
                kk = 'tile' if kind == 'tile' else 'plate'
                unit[(k, kk, col, grp)].add((i, j)); used.add(k)
    for (k, kind, col, grp), cells in sorted(unit.items(), key=lambda t: t[0][0]):
        prefer_x = ((k // 3) % 2 == 0)
        for (i, j, dx, dy, pn, nm) in pack_layer(cells, kind, col, prefer_x):
            if col == 'Trans-Clear' and (kind, min(dx, dy), max(dx, dy)) in TRANS_PART:
                pn, nm = TRANS_PART[(kind, min(dx, dy), max(dx, dy))]
            h = 3 if kind == 'brick' else 1
            placements.append(dict(i=i, j=j, k=k, w=dx, l=dy, h=h, p=pn, n=nm, c=col, t=kind, g=grp))
    inv = Counter((p['p'], p['n'], p['c']) for p in placements)
    inventory = [dict(part=pn, name=nm, colour=c, qty=q, bl=COLORS[c][1], ldraw=COLORS[c][2])
                 for (pn, nm, c), q in sorted(inv.items(), key=lambda t: (t[0][2], t[0][1]))]
    return placements, inventory

