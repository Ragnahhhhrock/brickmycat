"""
Brickify My Home: social and metadata image set.
Each asset is an HTML layout rendered to PNG at its platform's exact size (Chromium via Playwright).
Run: python make_social.py   ->  out/*.png
"""
import os, json, subprocess, math
HERE = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.join(HERE, 'src'); OUT = os.path.join(HERE, 'out'); os.makedirs(OUT, exist_ok=True)
F = '/home/claude/brand/fonts/'
BR = dict(terracotta='#C4502B', ochre='#E3A73A', garden='#5E9A6E', sky='#4C8CC4', coral='#EC7A5B', plum='#7C4F8C', blueprint='#1F2B45', sand='#E6C88E')
ORDER = ['terracotta', 'ochre', 'sky', 'garden', 'coral', 'blueprint', 'plum', 'terracotta', 'sky', 'ochre', 'garden', 'coral']

CSS = f"""
@font-face {{ font-family: 'Bricolage Grotesque'; font-weight: 800; src: url('file://{F}bricolage-grotesque-latin-800-normal.woff2'); }}
@font-face {{ font-family: 'Bricolage Grotesque'; font-weight: 700; src: url('file://{F}bricolage-grotesque-latin-700-normal.woff2'); }}
@font-face {{ font-family: 'Figtree'; font-weight: 400; src: url('file://{F}figtree-latin-400-normal.woff2'); }}
@font-face {{ font-family: 'Figtree'; font-weight: 600; src: url('file://{F}figtree-latin-600-normal.woff2'); }}
@font-face {{ font-family: 'Figtree'; font-weight: 700; src: url('file://{F}figtree-latin-700-normal.woff2'); }}
@font-face {{ font-family: 'JetBrains Mono'; font-weight: 500; src: url('file://{F}jetbrains-mono-latin-500-normal.woff2'); }}
:root {{ --surface:#F4EFE6; --raised:#FFFFFF; --ink:#1F2B45; --muted:#5F6877; --brand:#C4502B; --brand-text:#A8401F; --night:#141A2A; }}
* {{ box-sizing: border-box; }}
html, body {{ margin: 0; }}
body {{ font-family: 'Figtree', sans-serif; color: var(--ink); background: var(--surface); overflow: hidden; }}
.display {{ font-family: 'Bricolage Grotesque', sans-serif; font-weight: 800; letter-spacing: -0.03em; line-height: .94; margin: 0; }}
.mono {{ font-family: 'JetBrains Mono', monospace; font-weight: 500; }}
.frame {{ background: var(--raised); border-radius: 16px; box-shadow: 0 4px 0 rgba(31,43,69,.16); overflow: hidden; }}
.frame img {{ display: block; width: 100%; height: 100%; object-fit: cover; }}
.frame.model {{ background: #F9F6F0; }}
.frame.model img {{ object-fit: contain; }}
.tag {{ display: inline-block; font-weight: 700; font-size: 13px; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }}
"""

def bricks(width, rows=1, unit=48, h=40, gap=8, start=0, stud=True, pal_shift=0):
    """A strip of multi-coloured bricks in running bond, as an inline SVG sized width x height."""
    H = rows*(h + gap) + (12 if stud else 0)
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{H}" viewBox="0 0 {width} {H}" style="display:block">']
    lens = [3, 2, 4, 2, 3, 5, 2, 3, 4, 2]
    k = pal_shift
    for r in range(rows):
        x = -unit*(1 if r % 2 else 0) - start; y = (12 if stud else 0) + r*(h + gap)
        i = r*3
        while x < width:
            n = lens[i % len(lens)]; w = n*unit - gap; c = BR[ORDER[k % len(ORDER)]]
            o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="7" fill="{c}"/>')
            if stud and r == 0:
                for s in range(n):
                    sx = x + s*unit + (unit - gap)/2 - 11
                    if 0 <= sx < width: o.append(f'<rect x="{sx:.0f}" y="{y - 9}" width="22" height="12" rx="4" fill="{c}"/>')
            x += n*unit; i += 1; k += 1
    o.append('</svg>'); return ''.join(o)

def logo(name='M01-primary.svg', h=56): return f'<img src="file://{SRC}/{name}" style="height:{h}px;display:block">'
def pair(house_w, house_h, model_w, model_h, gap=28, arrow=True, vertical=False):
    arr = ('<svg width="44" height="44" viewBox="0 0 44 44" style="flex:none"><path d="M6 22 H36 M26 12 L37 22 L26 32" fill="none" stroke="#C4502B" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
           if not vertical else '<svg width="44" height="44" viewBox="0 0 44 44" style="flex:none"><path d="M22 6 V36 M12 26 L22 37 L32 26" fill="none" stroke="#C4502B" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>')
    d = 'column' if vertical else 'row'
    return (f'<div style="display:flex;flex-direction:{d};align-items:center;gap:{gap}px">'
            f'<div class="frame" style="width:{house_w}px;height:{house_h}px"><img src="file://{SRC}/house.jpg" alt=""></div>' + (arr if arrow else '') +
            f'<div class="frame model" style="width:{model_w}px;height:{model_h}px;padding:14px"><img src="file://{SRC}/lego-front.png" alt=""></div></div>')

HEAD = 'Your home, in&nbsp;bricks.'
SUB = 'Upload your plans or a few photos. We design the model, pick every part and ship the bricks to your door.'

ASSETS = {}
# 1. Open Graph 1200 x 630 (Facebook, LinkedIn, iMessage, Slack, WhatsApp previews)
ASSETS['og-image'] = (1200, 630, f"""
<div style="position:absolute;inset:0;padding:56px 60px 0 60px">
  {logo(h=52)}
  <h1 class="display" style="font-size:78px;margin-top:40px;max-width:520px">{HEAD}</h1>
  <p style="font-size:22px;line-height:32px;color:var(--muted);max-width:470px;margin:22px 0 0">{SUB}</p>
  <div class="mono" style="position:absolute;left:60px;bottom:92px;font-size:20px;color:var(--brand-text)">brickifymyhome.com</div>
</div>
<div style="position:absolute;right:56px;top:64px;display:flex;flex-direction:column;gap:18px;align-items:flex-end">
  <div class="frame" style="width:520px;height:228px"><img src="file://{SRC}/house.jpg" alt=""></div>
  <div class="frame model" style="width:520px;height:250px;padding:12px"><img src="file://{SRC}/lego-front.png" alt=""></div>
</div>
<div style="position:absolute;left:0;bottom:0">{bricks(1200, rows=1, unit=40, h=34, gap=6)}</div>
""")
# 2. Twitter / X summary_large_image 1200 x 600
ASSETS['twitter-card'] = (1200, 600, f"""
<div style="position:absolute;inset:0;padding:52px 60px">
  {logo(h=48)}
  <h1 class="display" style="font-size:72px;margin-top:34px;max-width:500px">{HEAD}</h1>
  <p style="font-size:21px;line-height:30px;color:var(--muted);max-width:460px;margin:20px 0 0">Plans or photos in. A 3D preview, a parts list and every brick out.</p>
</div>
<div style="position:absolute;right:56px;top:60px;display:flex;flex-direction:column;gap:16px">
  <div class="frame" style="width:540px;height:220px"><img src="file://{SRC}/house.jpg" alt=""></div>
  <div class="frame model" style="width:540px;height:236px;padding:12px"><img src="file://{SRC}/lego-front.png" alt=""></div>
</div>
<div style="position:absolute;left:0;bottom:0">{bricks(1200, rows=1, unit=40, h=30, gap=6, pal_shift=3)}</div>
""")
# 3. Instagram / Facebook square post 1080 x 1080
ASSETS['instagram-post'] = (1080, 1080, f"""
<div style="position:absolute;inset:0;padding:72px 72px 0">
  {logo(h=58)}
  <h1 class="display" style="font-size:104px;margin-top:48px">{HEAD}</h1>
</div>
<div style="position:absolute;left:72px;right:72px;top:432px">{pair(430, 300, 430, 300, gap=20)}</div>
<p style="position:absolute;left:72px;right:72px;top:790px;margin:0;font-size:28px;line-height:40px;color:var(--muted)">{SUB}</p>
<div style="position:absolute;left:0;bottom:0">{bricks(1080, rows=2, unit=54, h=44, gap=8)}</div>
""")
# 4. Instagram / Facebook story & Reels cover 1080 x 1920 (keep 250 px top and bottom clear of UI)
ASSETS['instagram-story'] = (1080, 1920, f"""
<div style="position:absolute;left:0;right:0;top:0">{bricks(1080, rows=2, unit=54, h=44, gap=8, pal_shift=5)}</div>
<div style="position:absolute;left:84px;right:84px;top:300px">
  {logo(h=64)}
  <h1 class="display" style="font-size:132px;margin-top:64px">{HEAD}</h1>
  <p style="font-size:34px;line-height:48px;color:var(--muted);margin:36px 0 0">{SUB}</p>
</div>
<div style="position:absolute;left:84px;right:84px;top:990px">{pair(912, 290, 912, 330, gap=14, vertical=True)}</div>
""")
# 5. Facebook page cover 1640 x 624 (desktop shows all; mobile crops ~180 px each side: text kept central)
ASSETS['facebook-cover'] = (1640, 624, f"""
<div style="position:absolute;left:200px;top:110px">
  <h1 class="display" style="font-size:84px;max-width:500px">{HEAD}</h1>
  <p style="font-size:24px;line-height:34px;color:var(--muted);max-width:470px;margin:24px 0 0">Plans or photos in. A 3D preview, a parts list and every brick out.</p>
</div>
<div style="position:absolute;right:200px;top:110px">{pair(300, 220, 320, 220, gap=18)}</div>
<div style="position:absolute;left:0;bottom:0">{bricks(1640, rows=1, unit=48, h=40, gap=8)}</div>
""")
# 6. LinkedIn company banner 1584 x 396 (logo avatar overlaps bottom-left: keep that corner clear)
ASSETS['linkedin-banner'] = (1584, 396, f"""
<div style="position:absolute;left:420px;top:92px">
  <h1 class="display" style="font-size:60px;max-width:440px">{HEAD}</h1>
  <p style="font-size:19px;line-height:27px;color:var(--muted);max-width:430px;margin:14px 0 0">Plans or photos in. A 3D preview, a parts list and every brick out.</p>
</div>
<div style="position:absolute;right:64px;top:88px">{pair(240, 176, 260, 176, gap=14)}</div>
<div style="position:absolute;left:0;bottom:0">{bricks(1584, rows=1, unit=40, h=26, gap=6, stud=False, pal_shift=2)}</div>
""")
# 7. YouTube channel banner 2560 x 1440 (everything important inside the central 1546 x 423 safe area)
ASSETS['youtube-banner'] = (2560, 1440, f"""
<div style="position:absolute;left:0;right:0;top:0">{bricks(2560, rows=4, unit=64, h=56, gap=10, pal_shift=1)}</div>
<div style="position:absolute;left:0;right:0;bottom:0">{bricks(2560, rows=4, unit=64, h=56, gap=10, stud=False, pal_shift=6)}</div>
<div style="position:absolute;left:507px;top:508px;width:1546px;height:423px;display:flex;align-items:center;justify-content:space-between;gap:40px">
  <div>{logo(h=64)}<h1 class="display" style="font-size:96px;margin-top:28px;max-width:640px">{HEAD}</h1></div>
  {pair(340, 250, 360, 250, gap=16)}
</div>
""")
# 8. Pinterest pin 1000 x 1500
ASSETS['pinterest-pin'] = (1000, 1500, f"""
<div style="position:absolute;left:72px;right:72px;top:80px">
  {logo(h=56)}
  <h1 class="display" style="font-size:112px;margin-top:52px">{HEAD}</h1>
  <p style="font-size:30px;line-height:42px;color:var(--muted);margin:30px 0 0">{SUB}</p>
</div>
<div style="position:absolute;left:72px;right:72px;top:720px">{pair(856, 290, 856, 330, gap=12, vertical=True)}</div>
<div style="position:absolute;left:0;bottom:0">{bricks(1000, rows=1, unit=50, h=40, gap=8)}</div>
""")
# 9. Profile avatar 800 x 800 (shown as a circle everywhere: mark centred inside the circle's safe area)
ASSETS['profile-avatar'] = (800, 800, f"""
<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center">
  <img src="file://{SRC}/mark.svg" style="width:430px;height:auto;margin-top:-10px">
</div>
""")
ASSETS['profile-avatar-dark'] = (800, 800, f"""
<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:var(--ink)">
  <img src="file://{SRC}/mark-on-dark.svg" style="width:430px;height:auto;margin-top:-10px">
</div>
""")
# 10. App / touch icons (square, the mark on mortar with padding; maskable has a wider safe zone)
for size, name, pad in [(180, 'apple-touch-icon', 0.18), (192, 'icon-192', 0.16), (512, 'icon-512', 0.16), (512, 'icon-maskable-512', 0.26)]:
    w = int(size*(1 - 2*pad))
    ASSETS[name] = (size, size, f'<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center"><img src="file://{SRC}/mark.svg" style="width:{w}px;height:auto"></div>')
for size in (16, 32, 48):
    w = int(size*0.9)
    ASSETS[f'favicon-{size}'] = (size, size, f'<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:transparent"><img src="file://{SRC}/mark.svg" style="width:{w}px;height:auto"></div>')

os.makedirs(os.path.join(HERE, 'html'), exist_ok=True)
jobs = []
for name, (w, h, body) in ASSETS.items():
    bg = 'transparent' if name.startswith('favicon') else 'var(--surface)'
    page = f'<!doctype html><html><head><meta charset="utf-8"><style>{CSS} body{{width:{w}px;height:{h}px;position:relative;background:{bg}}}</style></head><body>{body}</body></html>'
    p = os.path.join(HERE, 'html', name + '.html'); open(p, 'w').write(page)
    jobs.append([p, os.path.join(OUT, name + '.png'), w, h, name.startswith('favicon')])
json.dump(jobs, open(os.path.join(HERE, 'html', 'jobs.json'), 'w'))
js = """
const { chromium } = require('playwright'); const jobs = require(process.argv[2]);
(async () => { const b = await chromium.launch({executablePath:'/opt/pw-browsers/chromium', args:['--allow-file-access-from-files']});
  for (const [src, out, w, h, transparent] of jobs) { const p = await b.newPage({viewport:{width:w, height:h}});
    await p.goto('file://' + src); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(250);
    await p.screenshot({path: out, omitBackground: transparent}); await p.close(); }
  await b.close(); })();
"""
open(os.path.join(HERE, 'html', 'shoot.js'), 'w').write(js)
subprocess.run(['node', os.path.join(HERE, 'html', 'shoot.js'), os.path.join(HERE, 'html', 'jobs.json')], check=True, env=dict(os.environ, NODE_PATH='/tmp/claude-0/node_modules'))
# favicon.ico with 16/32/48
from PIL import Image
ims = [Image.open(os.path.join(OUT, f'favicon-{s}.png')) for s in (16, 32, 48)]
ims[2].save(os.path.join(OUT, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)], append_images=ims[:2])
print('rendered', len(jobs))
