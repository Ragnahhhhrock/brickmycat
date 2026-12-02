"""Looping animation: cat picture -> grid -> pixelate -> brick colours -> studded mosaic.
    python3 brand/scripts/make_loop.py [src.jpg] [out_basename]"""
import sys, numpy as np
from collections import deque
from PIL import Image, ImageDraw
SRC = sys.argv[1] if len(sys.argv) > 1 else 'site/assets/img/avatar-chair.jpg'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'site/assets/img/cat-to-bricks'
N, S = 48, 10; W = N * S                      # 48x48 studs, 10px per stud -> 480px
BG = (244, 239, 230)                          # brand "mortar"
PAL = {'Black': (27, 42, 52), 'White': (244, 244, 244), 'Dark Bluish Gray': (99, 95, 98), 'Light Bluish Gray': (163, 162, 164),
       'Dark Gray': (70, 72, 82), 'Bright Light Yellow': (255, 222, 90), 'Bright Pink': (228, 173, 200), 'Medium Blue': (115, 150, 200)}
BASE = (228, 205, 158)   # Tan baseplate, background only
pal = np.array(list(PAL.values()), float)

im = Image.open(SRC).convert('RGB'); s = max(im.size)
sq = Image.new('RGB', (s, s), im.getpixel((2, 2))); sq.paste(im, ((s - im.width) // 2, (s - im.height) // 2))
photo = sq.resize((W, W), Image.LANCZOS)
# background mask: flood from the borders through near-backdrop colours
a = np.asarray(sq.resize((192, 192), Image.LANCZOS), float); ref = a[2, 2]
near = np.abs(a - ref).sum(2) < 90; bg = np.zeros_like(near); q = deque()
for i in range(192):
    for p in ((0, i), (191, i), (i, 0), (i, 191)):
        if near[p] and not bg[p]: bg[p] = True; q.append(p)
while q:
    y, x = q.popleft()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        yy, xx = y + dy, x + dx
        if 0 <= yy < 192 and 0 <= xx < 192 and near[yy, xx] and not bg[yy, xx]: bg[yy, xx] = True; q.append((yy, xx))
bgm = np.asarray(Image.fromarray((bg * 255).astype('uint8')).resize((N, N), Image.BOX), float) / 255 > 0.5
small = np.asarray(sq.resize((N, N), Image.BOX), float)
idx = ((small[:, :, None, :] - pal[None, None]) ** 2).sum(3).argmin(2)
cells = pal[idx].astype(int); cells[bgm] = BASE

def shade(c, k): return tuple(max(0, min(255, int(v * k))) for v in c)
def tile_img(reveal=None):
    """reveal: (N,N) array in 0..1; 1 = studded brick, 0 = flat averaged colour"""
    img = Image.new('RGB', (W, W), BG); d = ImageDraw.Draw(img)
    for y in range(N):
        for x in range(N):
            r = 1 if reveal is None else reveal[y, x]
            if r <= 0: continue
            c = tuple(cells[y, x]); x0, y0 = x * S, y * S
            d.rectangle([x0, y0, x0 + S - 1, y0 + S - 1], fill=shade(c, 0.78))
            d.rectangle([x0 + 1, y0 + 1, x0 + S - 1, y0 + S - 1], fill=c)
            if r >= 1:
                m = 2; d.ellipse([x0 + m, y0 + m, x0 + S - m - 1, y0 + S - m - 1], fill=shade(c, 1.1), outline=shade(c, 0.8))
                d.ellipse([x0 + 3, y0 + 3, x0 + 5, y0 + 5], fill=shade(c, 1.35))
    return img
def blend(a, b, t): return Image.blend(a, b, max(0, min(1, t)))
def pix(res):
    return photo.resize((res, res), Image.BOX).resize((W, W), Image.NEAREST)
def grid(img, t):
    g = img.copy(); d = ImageDraw.Draw(g)
    ov = Image.new('RGB', (W, W), (31, 43, 69)); mask = Image.new('L', (W, W), 0); md = ImageDraw.Draw(mask)
    for i in range(0, W + 1, S): md.line([(i, 0), (i, W)], fill=int(110 * t)); md.line([(0, i), (W, i)], fill=int(110 * t))
    g.paste(ov, (0, 0), mask); return g

flat = tile_img(np.zeros((N, N)) + 0.5)       # flat quantised colours (no studs)
final = tile_img()
yy, xx = np.mgrid[0:N, 0:N]; diag = (xx + yy) / (2 * N - 2)
frames, dur = [], []
def add(img, ms): frames.append(img); dur.append(ms)
for _ in range(10): add(photo, 100)                                   # 1. the picture
for t in np.linspace(0.15, 1, 6): add(grid(photo, t), 70)             # 2. grid appears
for r in (240, 160, 96, 64, 48):                                      # 3. pixelate to 48 x 48
    p = pix(r); add(grid(p, 1), 110)
for t in np.linspace(0.2, 1, 5): add(blend(grid(pix(48), 1), flat, t), 80)   # 4. snap to brick colours
for k in range(16):                                                   # 5. studs ripple in diagonally
    front = k / 15 * 1.25; rev = np.clip((front - diag) / 0.25, 0, 1)
    rev = np.where(rev > 0, np.where(rev >= 1, 1, 0.5), 0.5 * 0)      # stud on once the wave passes
    img = flat.copy(); st = tile_img(np.where(front > diag, 1.0, 0.0)); m = Image.fromarray(((front > diag) * 255).astype('uint8')).resize((W, W), Image.NEAREST)
    img.paste(st, (0, 0), m); add(img, 60)
for _ in range(16): add(final, 100)                                   # 6. finished brick portrait
for t in np.linspace(0.2, 1, 6): add(blend(final, photo, t), 80)      # 7. back to the picture
pf = [f.quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE) for f in frames]
pf[0].save(OUT + '.gif', save_all=True, append_images=pf[1:], duration=dur, loop=0, optimize=True, disposal=1)
frames[0].save(OUT + '.webp', save_all=True, append_images=frames[1:], duration=dur, loop=0, quality=80, method=6)
Image.open(OUT + '.gif'); print(len(frames), 'frames', sum(dur) / 1000, 's')
final.save('/tmp/final.png'); frames[10 + 6 + 3].save('/tmp/mid.png')
