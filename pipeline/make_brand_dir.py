"""Build the brand folder lego_booklet_pdf.py expects (TTF fonts + reversed logo PNG) from the repo's web assets.

    python make_brand_dir.py <out_dir>
Needs: pip install fonttools brotli cairosvg
"""
import os, sys, shutil
from fontTools.ttLib import TTFont
import cairosvg

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
out = sys.argv[1]
os.makedirs(os.path.join(out, 'fonts'), exist_ok=True); os.makedirs(os.path.join(out, 'png'), exist_ok=True)
src = os.path.join(ROOT, 'site/assets/fonts')
for n in ['bricolage-grotesque-latin-800-normal', 'bricolage-grotesque-latin-700-normal', 'figtree-latin-400-normal',
          'figtree-latin-700-normal', 'jetbrains-mono-latin-500-normal']:
    f = TTFont(os.path.join(src, n + '.woff2')); f.flavor = None; f.save(os.path.join(out, 'fonts', n + '.ttf'))
# the web build ships weights 700/800; the booklet's "medium" display face reuses 700
shutil.copy(os.path.join(out, 'fonts/bricolage-grotesque-latin-700-normal.ttf'), os.path.join(out, 'fonts/bricolage-grotesque-latin-600-normal.ttf'))
shutil.copy(os.path.join(ROOT, 'brand/palette.json'), out)
cairosvg.svg2png(url=os.path.join(ROOT, 'brand/logos/logo-night.svg'), write_to=os.path.join(out, 'png/logo-horizontal-reversed.png'), output_width=1200)
print('brand dir ready:', out)
