"""
Assembles the Brickify My Home instruction booklets (A4 landscape, three books like a boxed set):
  Book 1  Baseplates, floors & paving   (layer 0)
  Book 2  Walls, windows, doors & fittings (layers 1 to roof_from - 1)
  Book 3  Roof module + full parts inventory (layers roof_from+; roof_from comes from lego.json, default 20)
Needs booklet/ renders from lego_booklet_render.py.

Settings (environment variables, all optional):
  LEGO_JSON     model to use                      (default pipeline/lego.json)
  BOOKLET_DIR   renders from lego_booklet_render  (default pipeline/booklet)
  BRAND_DIR     folder with fonts/*.ttf, png/logo-horizontal-reversed.png, palette.json (default /home/claude/brand)
  PDF_OUT       output folder                     (default pipeline/dist)
  MODEL_NAME    name printed on covers and footers (default '2/10 Hillcrest Road')
  STEP_WIDTH    pixel width of step images in the PDF (default 1500; lower = smaller file)
  STEP_QUALITY  JPEG quality of step images       (default 82)
  TIER          build tier printed on the covers: basic | intermediate | advanced (default: lego.json's `tier`)
  PDF_PREFIX    file-name prefix, e.g. 'basic-' so the site knows which build the books belong to (default: '<tier>-'
                for Basic and Intermediate, none for Advanced)
"""
import os, json
from collections import Counter, OrderedDict
from reportlab.lib.pagesizes import A4, landscape
from reportlab import rl_config
rl_config.useA85 = 0          # binary image streams: about 25% smaller than the default ASCII85
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import HexColor, white
from reportlab.lib.utils import ImageReader

HERE = os.path.dirname(os.path.abspath(__file__))
BK = os.environ.get('BOOKLET_DIR') or os.path.join(HERE, 'booklet'); BR = os.environ.get('BRAND_DIR') or '/home/claude/brand'
OUT = os.environ.get('PDF_OUT') or os.path.join(HERE, 'dist'); os.makedirs(OUT, exist_ok=True)
D = json.load(open(os.environ.get('LEGO_JSON') or os.path.join(HERE, 'lego.json'))); P = D['placements']
STEPS = json.load(open(os.path.join(BK, 'steps.json')))
C = json.load(open(os.path.join(BR, 'palette.json')))
for nm, f in [('Display', 'bricolage-grotesque-latin-800-normal.ttf'), ('DisplayMed', 'bricolage-grotesque-latin-600-normal.ttf'),
              ('Body', 'figtree-latin-400-normal.ttf'), ('BodyBold', 'figtree-latin-700-normal.ttf'), ('Mono', 'jetbrains-mono-latin-500-normal.ttf')]:
    pdfmetrics.registerFont(TTFont(nm, os.path.join(BR, 'fonts', f)))
W, H = landscape(A4)
MM = 72/25.4
INK, ACC, MORTAR, NIGHT, SLATE, GREY, SAND = (HexColor(C[k]) for k in ('blueprint', 'terracotta', 'mortar', 'night', 'slate', 'grey', 'sandstone'))
MODEL = os.environ.get('MODEL_NAME') or '2/10 Hillcrest Road'
TIER = os.environ.get('TIER') or D.get('tier') or 'advanced'
_TT = json.load(open(os.path.join(HERE, '..', 'lib', 'tiers.json')))['tiers'].get(TIER, {}).get('title', TIER.capitalize())
_PET = D.get('books') and D.get('kind') not in (None, 'house')
if _PET: MODEL = f'{MODEL} ({_TT})'
elif TIER != 'advanced': MODEL = f'{MODEL} ({TIER.capitalize()})'
PREFIX = os.environ.get('PDF_PREFIX', '' if TIER == 'advanced' else TIER + '-')
ROOF = int(D.get('roof_from', 20))
SCALE = (str(D.get('scale', '1:42')).split(' ') or ['1:42'])[0]
_fp = D.get('totals', {}).get('footprint_mm') or [D['size'][0] * 8, D['size'][1] * 8]
SIZE = f'{round(_fp[0] / 10)} × {round(_fp[1] / 10)} cm'
if _PET: SIZE = f'{round(D["totals"]["height_mm"] / 10)} cm tall'
BASEPLATES = sum(i['qty'] for i in D.get('inventory', []) if str(i.get('name', '')).startswith('Baseplate'))

def prep_images():
    """JPEG copies of the step renders (small PDF) and the cover with its white background made transparent."""
    from PIL import Image
    w = int(os.environ.get('STEP_WIDTH') or 1500); jd = os.path.join(BK, 'jpg'); os.makedirs(jd, exist_ok=True)
    for n in range(1, len(STEPS) + 1):
        dst = os.path.join(jd, 'step_%03d.jpg' % n)
        if os.path.exists(dst): continue
        im = Image.open(os.path.join(BK, 'step_%03d.png' % n)).convert('RGB')
        if im.width > w: im = im.resize((w, round(im.height*w/im.width)), Image.LANCZOS)
        im.save(dst, quality=int(os.environ.get('STEP_QUALITY') or 82), optimize=True)
    dst = os.path.join(BK, 'cover_t.png')
    if not os.path.exists(dst):
        im = Image.open(os.path.join(BK, 'cover.png')).convert('RGBA')
        if im.width > 1300: im = im.resize((1300, round(im.height*1300/im.width)), Image.LANCZOS)
        px = im.load()
        for y in range(im.height):
            for x in range(im.width):
                r, g, b, a = px[x, y]
                if r > 248 and g > 248 and b > 248: px[x, y] = (255, 255, 255, 0)
        im.save(dst)
prep_images()

def pkey(p): return '%s_%s_%dx%dx%d' % (p['p'], p['c'].replace(' ', ''), min(p['w'], p['l']), max(p['w'], p['l']), p['h'])
def pname(key):
    for p in P:
        if pkey(p) == key: return p['n'], p['c'], p['p']

PET = D.get('books') and D.get('kind') not in (None, 'house')
BRAND = D.get('brand') or 'Brickify My Home'
TAGLINE = (D.get('tagline') or 'Your home, built in bricks.') + ' Instruction booklet.'
NOBASE = BASEPLATES == 0      # house-only builds (Basic): no baseplate, a plain wall outline and a solid roof
if NOBASE:
    BOOKS = [
     (1, 'The first layer', lambda s: s['layer'] == 0,
      ['Build on a flat, hard surface such as a table. There is no baseplate: the first layer of bricks sits directly on it. The long side is the front.']),
     (2, 'Walls', lambda s: 1 <= s['layer'] < ROOF,
      ['Walls are plain outlines with no windows or doors: just the shape of the house. Stack each course on the one below and overlap the joints.']),
     (3, 'Roof', lambda s: s['layer'] >= ROOF,
      ['The roof is built up in solid steps, one course at a time, as a separate module that lifts off.']),
    ]
else:
    BOOKS = [
     (1, 'Baseplates, floors & paving', lambda s: s['layer'] == 0,
      ['Clip the two green 48 × 48 baseplates together along the long edge: the street end is the front.' if BASEPLATES > 1 else
       'Start with the green 48 × 48 baseplate: the street end is the front.',
       'Floors are flat tiles so furniture minifigs can slide around. Paving and the driveway are light grey tiles with a dark grey border.']),
     (2, 'Walls, windows, doors & fittings', lambda s: 1 <= s['layer'] < ROOF,
      ['Walls are one stud thick. Outside faces are tan (the cream face brick); inside walls are white.',
       'Clear bricks are windows and sliding doors. Dark grey is the charcoal render at the entry and the blade pier.']),
     (3, 'Roof module', lambda s: s['layer'] >= ROOF,
      ['Build the roof as a separate module so it lifts off to show the rooms inside.',
       'The 25° hip roof is stepped in light grey plates, one plate per course.']),
    ]

if PET:
    _r = [lambda s: s['layer'] == 0, lambda s: 1 <= s['layer'] < ROOF, lambda s: s['layer'] >= ROOF]
    BOOKS = [(n + 1, t, _r[n], notes) for n, (t, notes) in enumerate(D['books'])]

def footer(c, book, page):
    c.setFillColor(SLATE); c.setFont('Body', 8)
    c.drawString(12*MM, 7*MM, f'{BRAND}  ·  {MODEL}  ·  Book {book} of 3')
    c.drawRightString(W - 12*MM, 7*MM, str(page))

def cover(c, book, title, n_steps, n_pieces):
    c.setFillColor(MORTAR); c.rect(0, 0, W, H, fill=1, stroke=0)
    c.setFillColor(INK); c.rect(0, 0, 92*MM, H, fill=1, stroke=0)
    lg = ImageReader(os.path.join(BR, 'png/logo-horizontal-reversed.png')); lw, lh = lg.getSize(); c.drawImage(lg, 12*MM, H - 24*MM, width=68*MM, height=68*MM*lh/lw, mask='auto')
    c.setFillColor(MORTAR); c.setFont('Display', 64); c.drawString(12*MM, H - 76*MM, str(book))
    c.setFont('DisplayMed', 11); c.setFillColor(HexColor('#E27552')); c.drawString(12*MM, H - 84*MM, 'BOOK %d OF 3' % book)
    c.setFillColor(MORTAR); c.setFont('Display', 20)
    y = H - 98*MM
    for line in title.split(', '):
        c.drawString(12*MM, y, line + (',' if line != title.split(', ')[-1] else '')); y -= 8*MM
    c.setFont('Body', 10); c.setFillColor(GREY)
    c.drawString(12*MM, 34*MM, f'{n_steps} step{"" if n_steps == 1 else "s"}  ·  {n_pieces:,} pieces')
    c.drawString(12*MM, 28*MM, ('Real brick size' if _PET else f'Scale {SCALE}') + ('  ·  minifigure scale' if SCALE == '1:42' else f'  ·  {_TT if _PET else TIER.capitalize()} build'))
    c.drawString(12*MM, 22*MM, f'Complete model {D["totals"]["pieces"]:,} pieces  ·  {SIZE}')
    img = ImageReader(os.path.join(BK, 'cover_t.png'))
    c.drawImage(img, 96*MM, 20*MM, width=W - 104*MM, height=H - 40*MM, preserveAspectRatio=True, mask='auto')
    c.setFillColor(INK); c.setFont('Display', 26); c.drawString(104*MM, H - 22*MM, MODEL)
    c.setFont('Body', 11); c.setFillColor(SLATE); c.drawString(104*MM, H - 30*MM, TAGLINE)
    c.showPage()

def intro(c, book, title, notes, pieces_ctr, page):
    c.setFillColor(white); c.rect(0, 0, W, H, fill=1, stroke=0)
    c.setFillColor(INK); c.setFont('Display', 22); c.drawString(12*MM, H - 20*MM, f'Book {book}: {title}')
    c.setFont('Body', 10.5); c.setFillColor(SLATE)
    y = H - 30*MM
    for n in notes:
        c.drawString(12*MM, y, '•  ' + n); y -= 6*MM
    c.setFillColor(ACC); c.setFont('DisplayMed', 11); c.drawString(12*MM, y - 4*MM, 'PARTS IN THIS BOOK')
    items = sorted(pieces_ctr.items(), key=lambda t: (pname(t[0])[1], -t[1]))
    per_first, per = 36, 50
    chunks = [items[:per_first]] + [items[i:i + per] for i in range(per_first, len(items), per)]
    for ci, ch in enumerate(chunks):
        if ci:
            c.setFillColor(white); c.rect(0, 0, W, H, fill=1, stroke=0)
            c.setFillColor(ACC); c.setFont('DisplayMed', 11); c.drawString(12*MM, H - 18*MM, 'PARTS IN THIS BOOK (CONTINUED)')
            top = H - 22*MM
        else: top = y - 8*MM
        parts_grid(c, dict(ch), 12*MM, top, W - 24*MM, 12*MM, cell=27*MM, show_names=True)
        footer(c, book, page); c.showPage(); page += 1
    return page

def parts_grid(c, ctr, x0, ytop, width, ybottom, cell=24*MM, show_names=False):
    cols = int(width // cell); x, y = x0, ytop - cell
    ctr = dict(ctr)
    for i, (key, q) in enumerate(sorted(ctr.items(), key=lambda t: (pname(t[0])[1], -t[1]))):
        if i and i % cols == 0:
            x = x0; y -= cell + (3*MM if show_names else 0)
        c.drawImage(ImageReader(os.path.join(BK, 'parts', key + '.png')), x, y + 4*MM, width=cell - 3*MM, height=(cell - 3*MM)*200/260, mask='auto', preserveAspectRatio=True)
        c.setFillColor(INK); c.setFont('BodyBold', 9); c.drawString(x + 1*MM, y + 1.5*MM, f'{q}×')
        if show_names:
            nm, col, pn = pname(key)
            c.setFont('Body', 6.5); c.setFillColor(SLATE); c.drawString(x + 8*MM, y + 1.5*MM, pn)
            c.drawString(x + 1*MM, y - 1.5*MM, col[:22])
        x += cell
    return None

def step_page(c, book, n, step, page):
    c.setFillColor(white); c.rect(0, 0, W, H, fill=1, stroke=0)
    # step image (3:2) on the right, callout top-left
    img = ImageReader(os.path.join(BK, 'jpg', 'step_%03d.jpg' % n))
    ih = H - 40*MM; iw = ih*1.5
    c.drawImage(img, W - 8*MM - iw, 12*MM, width=iw, height=ih, preserveAspectRatio=True)
    c.setStrokeColor(GREY); c.setLineWidth(0.6); c.line(10*MM, H - 27*MM, W - 10*MM, H - 27*MM)
    ctr = Counter(pkey(P[i]) for i in step['pieces'])
    # callout box
    cell = 21*MM; cols = min(4, max(1, len(ctr))); rows = (len(ctr) + cols - 1)//cols
    bw = cols*cell + 6*MM; bh = rows*cell + 8*MM
    bx, by = 10*MM, H - 30*MM - bh
    c.setFillColor(HexColor('#EAF0F6')); c.setStrokeColor(INK); c.setLineWidth(1.2)
    c.roundRect(bx, by, bw, bh, 3*MM, fill=1, stroke=1)
    xx, yy = bx + 3*MM, by + bh - 4*MM - cell
    for i, (key, q) in enumerate(sorted(ctr.items(), key=lambda t: -t[1])):
        if i and i % cols == 0: xx = bx + 3*MM; yy -= cell
        c.drawImage(ImageReader(os.path.join(BK, 'parts', key + '.png')), xx, yy + 3.5*MM, width=cell - 2*MM, height=(cell - 2*MM)*200/260, mask='auto', preserveAspectRatio=True)
        c.setFillColor(INK); c.setFont('BodyBold', 9); c.drawString(xx + 1*MM, yy + 1.2*MM, f'{q}×')
        xx += cell
    # step number
    c.setFillColor(INK); c.setFont('Display', 40); c.drawString(10*MM, H - 22*MM, str(n))
    c.setFont('Body', 8.5); c.setFillColor(SLATE)
    c.drawString(10*MM + c.stringWidth(str(n), 'Display', 40) + 4*MM, H - 15*MM, f'Layer {step["layer"]}  ·  {step["layer"]*3.2:.1f} mm up')
    c.drawString(10*MM + c.stringWidth(str(n), 'Display', 40) + 4*MM, H - 20*MM, f'{len(step["pieces"])} pieces · full colour = add now')
    footer(c, book, page); c.showPage()

def inventory(c, book, page):
    ctr = Counter(pkey(p) for p in P)
    items = sorted(ctr.items(), key=lambda t: (pname(t[0])[1], -t[1]))
    per = 7*4
    for start in range(0, len(items), per):
        c.setFillColor(white); c.rect(0, 0, W, H, fill=1, stroke=0)
        c.setFillColor(INK); c.setFont('Display', 22); c.drawString(12*MM, H - 20*MM, 'Complete parts list')
        c.setFont('Body', 9.5); c.setFillColor(SLATE)
        c.drawString(12*MM, H - 27*MM, f'{D["totals"]["pieces"]:,} pieces in {D["totals"]["lots"]} lots' + (f', plus {BASEPLATES} green 48 × 48 baseplate' + ('s' if BASEPLATES > 1 else '') + ' (4186)' if BASEPLATES else '') + '. Order by part number and BrickLink colour.')
        cellw, cellh = (W - 24*MM)/7, 38*MM
        for i, (key, q) in enumerate(items[start:start + per]):
            x = 12*MM + (i % 7)*cellw; y = H - 34*MM - (i//7 + 1)*cellh
            c.drawImage(ImageReader(os.path.join(BK, 'parts', key + '.png')), x, y + 12*MM, width=cellw - 4*MM, height=24*MM, mask='auto', preserveAspectRatio=True)
            nm, col, pn = pname(key)
            c.setFillColor(INK); c.setFont('BodyBold', 10); c.drawString(x + 2*MM, y + 8*MM, f'{q}×  {pn}')
            c.setFont('Body', 7.5); c.setFillColor(SLATE); c.drawString(x + 2*MM, y + 4*MM, nm); c.drawString(x + 2*MM, y + 0.8*MM, col)
        footer(c, book, page); page += 1; c.showPage()
    return page

made = []
for book, title, sel, notes in BOOKS:
    idx = [n for n, s in enumerate(STEPS, 1) if sel(s)]
    pieces = [i for n in idx for i in STEPS[n - 1]['pieces']]
    path = os.path.join(OUT, f'{PREFIX}brickify_instructions_book{book}.pdf')
    c = canvas.Canvas(path, pagesize=(W, H))
    c.setTitle(f'{BRAND}: {MODEL}, Book {book} of 3'); c.setAuthor(BRAND)
    cover(c, book, title, len(idx), len(pieces))
    page = 2
    page = intro(c, book, title, notes, Counter(pkey(P[i]) for i in pieces), page)
    for n in idx:
        step_page(c, book, n, STEPS[n - 1], page); page += 1
    if book == 3: page = inventory(c, book, page)
    c.save(); made.append((path, page - 1))
for p, n in made: print(os.path.basename(p), n, 'pages', round(os.path.getsize(p)/1e6, 1), 'MB')
