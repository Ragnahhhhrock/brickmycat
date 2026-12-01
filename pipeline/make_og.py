"""Open Graph / Twitter card image (1200x630) for a model: the brick preview, brand band, title.

    python make_og.py <preview.png> "<title>" <out.png> [brand_dir]
Needs pillow (+ brand_dir from make_brand_dir.py for fonts/logo; falls back to default fonts).
"""
import os, sys
from PIL import Image, ImageDraw, ImageFont

prev, title, out = sys.argv[1], sys.argv[2], sys.argv[3]
brand = sys.argv[4] if len(sys.argv) > 4 else None
W, H = 1200, 630
NIGHT, TERRA, MORTAR = (20, 26, 42), (196, 80, 43), (244, 239, 230)

def font(name, size):
    try: return ImageFont.truetype(os.path.join(brand, 'fonts', name + '.ttf'), size)
    except Exception: return ImageFont.load_default()

im = Image.open(prev).convert('RGB')
s = max(W / im.width, H / im.height)                       # cover-crop, biased slightly up
im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
x, y = (im.width - W) // 2, int((im.height - H) * 0.35)
bg = im.crop((x, y, x + W, y + H)).convert('RGBA')
grad = Image.new('RGBA', (W, H), (0, 0, 0, 0)); g = ImageDraw.Draw(grad)
for i in range(H):                                          # night fade from the bottom
    a = int(245 * min(1, max(0, (i - H * 0.36) / (H * 0.4))) ** 1.2)
    g.line([(0, i), (W, i)], fill=NIGHT + (a,))
bg = Image.alpha_composite(bg, grad); d = ImageDraw.Draw(bg)

big = font('bricolage-grotesque-latin-800-normal', 66)
t = title.strip()
while d.textlength(t + ' in bricks', font=big) > W - 120 and len(big.path if hasattr(big, 'path') else '') and big.size > 40:
    big = ImageFont.truetype(big.path, big.size - 4)
d.text((60, 352), t, font=big, fill=MORTAR)
d.text((60, 352 + big.size + 2), 'in bricks', font=big, fill=(230, 200, 142))
small = font('figtree-latin-700-normal', 30)
d.rounded_rectangle((60, 548, 60 + 300, 548 + 52), 26, fill=TERRA)
d.text((60 + 150, 574), 'Explore it in 3D', font=small, fill=(255, 255, 255), anchor='mm')
d.text((390, 574), 'brickmycat.com', font=font('figtree-latin-400-normal', 28), fill=(218, 212, 200), anchor='lm')
try:
    logo = Image.open(os.path.join(brand, 'png/logo-horizontal-reversed.png')).convert('RGBA')
    lw = 240; logo = logo.resize((lw, round(logo.height * lw / logo.width)), Image.LANCZOS)
    pill = Image.new('RGBA', (lw + 44, logo.height + 32), NIGHT + (235,)); m = Image.new('L', pill.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, pill.width - 1, pill.height - 1), 20, fill=255); pill.putalpha(m)
    bg.alpha_composite(pill, (W - lw - 44 - 36, 30)); bg.alpha_composite(logo, (W - lw - 36 - 22, 30 + 16))
except Exception: pass
bg.convert('RGB').save(out, optimize=True)
print('og image:', out)
