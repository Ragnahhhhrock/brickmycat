"""
Brick My Cat logos: a ginger tabby face built from side-on bricks, plus the wordmark in Bricolage Grotesque (outlined).

    python brand/scripts/cat_logo.py      (from the repo root; needs fonttools + brotli; uses /tmp/t/brand fonts or site fonts)
Writes brand/logos/{mark,logo-primary,logo-night,logo-stacked}.svg and site/favicon.svg
"""
import os, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'brand', 'logos')
O, D, W, G, K, P, N = '#F08A24', '#B85A12', '#F4EFE6', '#8CC63F', '#1B2A34', '#E89BB8', '#141A2A'
# the face, one character per stud: o orange, d dark stripe, w white, g eye, k pupil, p nose, . empty
FACE = [
    'o.........o',
    'oo.......oo',
    'odo.....odo',
    'ooodddddooo',
    'ooooooooooo',
    'oogkooogkoo',
    'ooooowooooo',
    'dowwwpwwwod',
    'oowwwwwwwoo',
    '.ooowwwooo.',
    '..ooooooo..',
]
COL = {'o': O, 'd': D, 'w': '#F9D9B0', 'g': G, 'k': K, 'p': P}
U, H = 10, 12          # stud width, brick height (px in mark units)


def mark(x0=0, y0=0, s=1.0, outline=None):
    out = []
    for r, row in enumerate(FACE):
        c = 0
        while c < len(row):
            ch = row[c]
            if ch == '.': c += 1; continue
            n = 1
            while c + n < len(row) and row[c + n] == ch and n < 4: n += 1
            x, y = x0 + c * U * s, y0 + (r * H + 4) * s
            out.append(f'<rect x="{x + .5*s:.1f}" y="{y + .5*s:.1f}" width="{(n*U - 1)*s:.1f}" height="{(H - 1)*s:.1f}" rx="{1.4*s:.1f}" fill="{COL[ch]}"/>')
            for m in range(n):   # studs where nothing sits on top
                if r == 0 or FACE[r - 1][c + m] == '.':
                    out.append(f'<rect x="{x + (m*U + 2.4)*s:.1f}" y="{y - 3*s:.1f}" width="{5.2*s:.1f}" height="{3.1*s:.1f}" rx="{.8*s:.1f}" fill="{COL[ch]}"/>')
            c += n
    return ''.join(out)


MW, MH = len(FACE[0]) * U, len(FACE) * H + 4


def font_path():
    for d in (os.path.join(ROOT, 'site', 'assets', 'fonts'),):
        p = os.path.join(d, 'bricolage-grotesque-latin-800-normal.woff2')
        if os.path.exists(p): return p
    raise SystemExit('font not found')


F = TTFont(font_path())


def text(txt, size, x, y, fill):
    gs = F.getGlyphSet(); cmap = F.getBestCmap(); s = size / F['head'].unitsPerEm
    pen = SVGPathPen(gs); cx = 0
    for ch in txt:
        g = cmap[ord(ch)]; gs[g].draw(TransformPen(pen, (s, 0, 0, -s, x + cx, y))); cx += gs[g].width * s
    return f'<path fill="{fill}" d="{pen.getCommands()}"/>', cx


def write(name, body, w, h):
    open(os.path.join(OUT, name), 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.0f} {h:.0f}" width="{w:.0f}" height="{h:.0f}">{body}</svg>')


write('mark.svg', mark(), MW, MH)
for name, ink, accent in (('logo-primary.svg', N, '#C4502B'), ('logo-night.svg', W, '#F08A24')):
    s = 0.62; mh = MH * s
    a, w1 = text('Brick My ', 46, MW * s + 16, mh * 0.78, ink)
    b, w2 = text('Cat', 46, MW * s + 16 + w1, mh * 0.78, accent)
    write(name, mark(0, 0, s) + a + b, MW * s + 16 + w1 + w2 + 4, mh)
a, w1 = text('Brick My Cat', 40, 0, 0, N)
tw = w1; W2 = max(MW, tw)
a, _ = text('Brick My Cat', 40, (W2 - tw) / 2, MH + 44, N)
write('logo-stacked.svg', mark((W2 - MW) / 2, 0) + a, W2, MH + 56)
sc = 52 / max(MW, MH)
open(os.path.join(ROOT, 'site', 'favicon.svg'), 'w').write(
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><rect width="64" height="64" rx="14" fill="{W}"/>'
    f'<g transform="translate({(64 - MW*sc)/2:.1f},{(64 - MH*sc)/2:.1f}) scale({sc:.4f})">{mark()}</g></svg>')
print('logos ->', OUT)
