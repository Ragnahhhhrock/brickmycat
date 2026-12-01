"""
Photo of a pet -> flat brick mosaic (2D portrait in real LEGO-compatible tiles), parts list and build guide.

    FAL_KEY=... python pet_mosaic.py <photo.jpg> <out_dir> [--size 48] [--name "Mittens"] [--colours 12]
                                     [--bg auto|<colour name>] [--no-cutout] [--no-avatar] [--style anime|chibi]

Steps: cut the pet out of its background (fal rembg, a fraction of a cent) -> crop square -> shrink to size x size studs
-> map every cell to the nearest real brick colour (Lab) from the few colours the image really needs -> pack runs of one
colour into 1x1..1x4 tiles (fewer, cheaper parts) -> mosaic.json, preview.png, parts list (BrickLink XML/CSV), guide.pdf.

Sizes (studs): 32 = 25.6 cm, 48 = 38.4 cm, 64 = 51.2 cm square.  Tiles sit on 16x16 or 32x32 baseplates.
"""
import sys, os, io, json, math, base64
from collections import Counter
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageOps

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lego_pack as P
import parts_cost

HERE = os.path.dirname(os.path.abspath(__file__))
STUD = 8.0
EXCLUDE = {'Trans-Clear', 'Pearl Dark Gray'}          # not offered as mosaic tiles
CANDIDATES = [c for c in P.COLORS if c not in EXCLUDE]
BASEPLATE = ('3811', 'Baseplate 32 x 32', 32)                      # grey baseplates hold the tiles
BASE_COLOUR = 'Dark Bluish Gray'
T_BASEPLATE_G = 115
DEFAULT_SIZE = 48                                                  # the one size we sell: 48 x 48 studs, 38.4 cm square


def arg(name, default=None):
    a = sys.argv
    return a[a.index(name) + 1] if name in a else default


# ---------------------------------------------------------------- colour
def lab(rgb):
    c = np.asarray(rgb, float).reshape(-1, 3) / 255
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    xyz = c @ np.array([[0.4124, 0.2126, 0.0193], [0.3576, 0.7152, 0.1192], [0.1805, 0.0722, 0.9505]])
    xyz /= np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[:, 1] - 16, 500 * (f[:, 0] - f[:, 1]), 200 * (f[:, 1] - f[:, 2])], 1)


def hex_rgb(h):
    h = h.lstrip('#'); return [int(h[i:i + 2], 16) for i in (0, 2, 4)]


PAL_RGB = {c: hex_rgb(P.COLORS[c][0]) for c in CANDIDATES}


def nearest(rgb, names, chroma=1.0):
    pl = lab([PAL_RGB[n] for n in names])
    w = np.array([1.6, 1.0, 1.0])                                         # lightness matters most for a readable portrait
    li = lab(rgb); c = np.hypot(li[:, 1], li[:, 2]); li[:, 1:] *= np.where((c < 26) | (li[:, 0] < 38), chroma, 1.0)[:, None]   # room light tints grey fur olive/brown: pull dull colours to neutral, keep vivid eyes
    d = (((li[:, None, :] - pl[None]) * w) ** 2).sum(-1)
    return d.argmin(1)


# ---------------------------------------------------------------- photo
def data_uri(im):
    b = io.BytesIO(); im.convert('RGB').save(b, 'JPEG', quality=92)
    return 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()


def cutout(im):
    """RGBA of the pet alone (fal rembg). Falls back to the whole photo if FAL_KEY is missing."""
    import pet_mesh_fal as F
    key = os.environ.get('FAL_KEY')
    if not key: print('  (no FAL_KEY: using the whole photo)'); return im.convert('RGBA')
    import time, urllib.request
    job = F.call('POST', F.QUEUE + 'fal-ai/birefnet/v2', key, {'image_url': data_uri(im)})
    while F.call('GET', job['status_url'], key)['status'] != 'COMPLETED': time.sleep(2)
    url = F.call('GET', job['response_url'], key)['image']['url']
    return Image.open(io.BytesIO(urllib.request.urlopen(url, timeout=120).read())).convert('RGBA')


def main_subject(rgba):
    """Drop small stray blobs (a second cat in the background, furniture bits): keep only components >= 30% of the largest."""
    from scipy import ndimage
    a = np.asarray(rgba.getchannel('A')) > 24
    lab_, n = ndimage.label(a)
    if n <= 1: return rgba
    sizes = ndimage.sum(a, lab_, range(1, n + 1)); keep = [i + 1 for i, z in enumerate(sizes) if z >= 0.3 * sizes.max()]
    m = np.isin(lab_, keep)
    m = ndimage.binary_closing(m, iterations=3)
    arr = np.asarray(rgba).copy(); arr[..., 3] = np.where(m, arr[..., 3], 0)
    return Image.fromarray(arr, 'RGBA')


def square_crop(rgba, margin=0.06):
    rgba = main_subject(rgba)
    a = rgba.getchannel('A').point(lambda v: 255 if v > 24 else 0)
    box = a.getbbox() or (0, 0, rgba.width, rgba.height)
    w, h = box[2] - box[0], box[3] - box[1]; s = int(max(w, h) * (1 + 2 * margin))
    cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    l, t = int(cx - s / 2), int(cy - s / 2)
    canvas = Image.new('RGBA', (s, s), (0, 0, 0, 0)); canvas.paste(rgba, (-l, -t))
    return canvas


def pick_background(keep):
    """Plain background: whichever calm colour sits furthest from every colour the pet uses (so the outline reads)."""
    opts = [c for c in ('Tan', 'Medium Nougat', 'Dark Green', 'Dark Red', 'Dark Tan', 'Medium Azure', 'Reddish Brown') if c in PAL_RGB and c not in keep]
    kl = lab([PAL_RGB[c] for c in keep])
    return max(opts, key=lambda c: ((lab(PAL_RGB[c]) - kl) ** 2).sum(1).min())


# ---------------------------------------------------------------- mosaic
def build(photo, size, ncol, bg_name, do_cut):
    src = ImageOps.exif_transpose(Image.open(photo)).convert('RGB'); src.thumbnail((1600, 1600))
    rgba = square_crop(cutout(src) if do_cut else src.convert('RGBA'))
    big = rgba.resize((size * 8, size * 8), Image.LANCZOS)
    alpha = np.asarray(big.getchannel('A')).astype(float) / 255
    rgb = big.convert('RGB')
    arr = np.asarray(rgb).astype(float); m8 = alpha > 0.5
    if m8.sum() > 50 and '--no-wb' not in sys.argv:                       # gray-world white balance over the pet only (undo yellow/green room light)
        mean = arr[m8].mean(0); gain = mean.mean() / np.maximum(mean, 1); gain = np.clip(gain, 0.8, 1.25) ** float(arg('--wb', 0.7))
        arr = np.clip(arr * gain, 0, 255)
    rgb = Image.fromarray(arr.astype(np.uint8))
    rgb = ImageOps.autocontrast(rgb, cutoff=1); rgb = ImageEnhance.Color(rgb).enhance(float(arg('--sat', 1.0))); rgb = ImageEnhance.Contrast(rgb).enhance(1.12)
    rgb = rgb.filter(ImageFilter.UnsharpMask(radius=3, percent=80, threshold=2))
    small = np.asarray(rgb.resize((size, size), Image.BOX)).astype(float)
    cov = np.asarray(Image.fromarray((alpha * 255).astype(np.uint8)).resize((size, size), Image.BOX)).astype(float) / 255
    mask = cov >= 0.5
    # first pass over every colour, keep those the picture really uses
    ch = lab(small[mask])[:, 1:]; mean_chroma = float(np.hypot(ch[:, 0], ch[:, 1]).mean())
    chroma = float(arg('--chroma', 0.2 if mean_chroma < 22 else 1.0)); print('  fur chroma %.1f -> colour weight %.2f' % (mean_chroma, chroma))
    idx = nearest(small[mask], CANDIDATES, chroma)
    use = Counter(idx.tolist())
    total = mask.sum()
    keep = [CANDIDATES[i] for i, n in use.most_common() if n / total >= 0.003][:ncol]
    if chroma < 1.0:
        for c in ('White', 'Light Bluish Gray', 'Dark Bluish Gray', 'Black'):
            if c not in keep: keep.append(c)
    if not keep: keep = [CANDIDATES[use.most_common(1)[0][0]]]
    if bg_name == 'auto': bg_name = pick_background(keep)
    grid = [[bg_name] * size for _ in range(size)]
    sel = nearest(small[mask], keep, chroma)
    ys, xs = np.nonzero(mask)
    for (y, x), s in zip(zip(ys, xs), sel): grid[y][x] = keep[s]
    if '--no-eyes' not in sys.argv:                                       # eyes are a few cells but make the portrait: vivid yellow-green pixels -> Lime / Yellow
        L = lab(small.reshape(-1, 3)).reshape(size, size, 3); ch = np.hypot(L[..., 1], L[..., 2])
        from scipy import ndimage as ndi
        eyes = ndi.binary_erosion(mask, iterations=3) & (ch > 30) & (L[..., 0] > 40) & (L[..., 2] > 25) & (L[..., 1] < 6)
        for y, x in zip(*np.nonzero(eyes)): grid[y][x] = 'Lime' if L[y, x, 1] < -6 else 'Yellow'
        for c in {grid[y][x] for y, x in zip(*np.nonzero(eyes))}:
            if c not in keep: keep.append(c)
    return grid, bg_name, keep, src


def tiles(grid):
    """Pack each colour into 1x1..1x4 tiles (flat, smooth, cheap) and return placements + inventory."""
    size = len(grid); by = {}
    for y in range(size):
        for x in range(size): by.setdefault(grid[y][x], set()).add((x, y))
    place = []
    for c, cells in by.items():
        for (i, j, w, l, pn, nm) in P.pack_layer(cells, 'tile', c, True):
            place.append(dict(i=i, j=j, w=w, l=l, p=pn, n=nm, c=c))
    inv = Counter((p['p'], p['n'], p['c']) for p in place)
    inventory = [dict(part=pn, name=nm, colour=c, qty=q, bl=P.COLORS[c][1], ldraw=P.COLORS[c][2]) for (pn, nm, c), q in sorted(inv.items(), key=lambda t: (t[0][2], t[0][1]))]
    return place, inventory


def baseplates(size):
    n = math.ceil(size / 32) ** 2
    return [dict(part=BASEPLATE[0], name=BASEPLATE[1], colour=BASE_COLOUR, qty=n, bl=P.COLORS[BASE_COLOUR][1], ldraw=P.COLORS[BASE_COLOUR][2])]


# ---------------------------------------------------------------- pictures
def render(grid, path, cell=22, round_tiles=True):
    size = len(grid); im = Image.new('RGB', (size * cell, size * cell), (40, 42, 46)); d = ImageDraw.Draw(im)
    for y in range(size):
        for x in range(size):
            rgb = tuple(PAL_RGB[grid[y][x]]); b = [x * cell + 1, y * cell + 1, (x + 1) * cell - 2, (y + 1) * cell - 2]
            d.ellipse(b, fill=rgb) if round_tiles else d.rectangle(b, fill=rgb)
            hl = tuple(min(255, int(v * 1.18 + 12)) for v in rgb); d.arc([b[0] + 3, b[1] + 3, b[2] - 3, b[3] - 3], 200, 290, fill=hl, width=2)
    im.save(path, quality=92)


def guide(grid, inventory, name, out_pdf, bg):
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas
    from reportlab.lib.colors import Color
    W, H = A4; size = len(grid); cs = 16; cols = sorted({c for r in grid for c in r}, key=lambda c: -sum(r.count(c) for r in grid))
    sym = {c: '123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i] for i, c in enumerate(cols)}
    rgbf = lambda c: Color(*[v / 255 for v in PAL_RGB[c]])
    cv = canvas.Canvas(out_pdf, pagesize=A4)
    # cover
    cv.setFont('Helvetica-Bold', 28); cv.drawCentredString(W / 2, H - 60, '%s - brick portrait' % name)
    cv.setFont('Helvetica', 12); cv.drawCentredString(W / 2, H - 82, '%d x %d studs  -  %.1f cm square  -  %d tiles' % (size, size, size * STUD / 10, sum(i['qty'] for i in inventory if i['part'] != BASEPLATE[0])))
    cw = (W - 100) / size; ox, oy = 50, H - 130 - cw * size
    for y in range(size):
        for x in range(size): cv.setFillColor(rgbf(grid[y][x])); cv.rect(ox + x * cw, oy + (size - 1 - y) * cw, cw, cw, stroke=0, fill=1)
    cv.setFillColor(Color(0, 0, 0)); cv.setFont('Helvetica', 10)
    cv.drawString(50, oy - 24, 'Build one 16 x 16 square at a time, left to right, top to bottom. Tiles lie flat on the baseplate; no studs show.')
    cv.showPage()
    # parts list
    cv.setFont('Helvetica-Bold', 18); cv.drawString(50, H - 60, 'Parts you need'); y = H - 90; cv.setFont('Helvetica', 10)
    for c in cols:
        cv.setFillColor(rgbf(c)); cv.rect(50, y - 2, 12, 12, stroke=1, fill=1); cv.setFillColor(Color(0, 0, 0))
        cv.drawString(70, y, '[%s]  %s' % (sym[c], c)); x = 230
        for i in [i for i in inventory if i['colour'] == c]:
            cv.drawString(x, y, '%dx %s' % (i['qty'], i['name'].replace('Tile ', '')))
            x += 80
        y -= 18
        if y < 80: cv.showPage(); y = H - 60; cv.setFont('Helvetica', 10)
    for i in inventory:
        if i['part'] == BASEPLATE[0]: cv.drawString(50, y - 10, '%dx %s (grey)' % (i['qty'], i['name']))
    cv.showPage()
    # one page per 16x16 square
    n = math.ceil(size / cs); g = (W - 100) / cs
    for sy in range(n):
        for sx in range(n):
            cv.setFont('Helvetica-Bold', 16); cv.setFillColor(Color(0, 0, 0))
            cv.drawString(50, H - 50, 'Square %d of %d  (column %d, row %d)' % (sy * n + sx + 1, n * n, sx + 1, sy + 1))
            top = H - 90 - g * cs
            for j in range(cs):
                for i in range(cs):
                    X, Y = sx * cs + i, sy * cs + j
                    if X >= size or Y >= size: continue
                    c = grid[Y][X]; cv.setFillColor(rgbf(c)); cv.setStrokeColor(Color(.6, .6, .6)); cv.rect(50 + i * g, top + (cs - 1 - j) * g, g, g, stroke=1, fill=1)
                    lum = sum(PAL_RGB[c]) / 3; cv.setFillColor(Color(1, 1, 1) if lum < 110 else Color(0, 0, 0)); cv.setFont('Helvetica', 9)
                    cv.drawCentredString(50 + i * g + g / 2, top + (cs - 1 - j) * g + g / 2 - 3, sym[c])
            cv.showPage()
    cv.save()


def main():
    if len(sys.argv) < 3: raise SystemExit(__doc__)
    photo, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
    size = int(arg('--size', DEFAULT_SIZE)); name = arg('--name', 'Your cat'); ncol = int(arg('--colours', 12))
    if '--no-avatar' not in sys.argv and os.environ.get('FAL_KEY'):       # photo -> flat anime avatar first: bricks can't hold fur texture, but they hold bold flat shapes
        import pet_avatar
        av = os.path.join(out, 'avatar.png'); pet_avatar.avatar(photo, av, arg('--style', 'anime')); photo = av
        for flag in ('--no-eyes', '--chroma', '--wb'):
            if flag not in sys.argv: sys.argv += [flag] + (['1'] if flag == '--chroma' else ['0'] if flag == '--wb' else [])
    grid, bg, keep, src = build(photo, size, ncol, arg('--bg', 'auto'), '--no-cutout' not in sys.argv)
    place, inventory = tiles(grid)
    inventory += baseplates(size)
    est = parts_cost.estimate(inventory)
    json.dump(dict(name=name, kind='mosaic', size=size, background=bg, colours=keep, grid=grid, placements=place, inventory=inventory,
                   totals=dict(tiles=len(place), cells=size * size, width_mm=size * STUD, parts_cost=est,
                               pieces=sum(i['qty'] for i in inventory), steps=math.ceil(size / 16) ** 2, footprint_mm=[size * STUD, size * STUD],
                               grams=round(len(place) * 0.35 + sum(i['qty'] for i in inventory if i['part'] == BASEPLATE[0]) * T_BASEPLATE_G))), open(os.path.join(out, 'mosaic.json'), 'w'), separators=(',', ':'))
    render(grid, os.path.join(out, 'preview.png'), round_tiles='--square' not in sys.argv)
    guide(grid, inventory, name, os.path.join(out, 'guide.pdf'), bg)
    os.system('python3 "%s" "%s" "%s" --name "%s" >/dev/null' % (os.path.join(HERE, 'make_bricklink.py'), os.path.join(out, 'mosaic.json'), out, name))
    print('%dx%d studs (%.1f cm)  %d tiles  %d colours  background %s  parts $%s-%s' % (size, size, size * STUD / 10, len(place), len(keep), bg, est['low'], est['high']))


if __name__ == '__main__':
    main()
