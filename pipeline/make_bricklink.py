"""BrickLink order files from a lego.json.

    python make_bricklink.py <lego.json> <out_dir> [--spare 0.05] [--name "75 Dundas Road"]
Writes:
  bricklink_wanted_list.xml  upload at bricklink.com > Wanted > Upload > 'Upload BrickLink XML format'
  bricklink_parts.csv        one row per lot, grouped by colour (for checking / other stores)
"""
import sys, json, csv, math, os
from xml.sax.saxutils import escape

a = sys.argv[1:]
src, out = a[0], a[1]
spare = float(a[a.index('--spare') + 1]) if '--spare' in a else 0.0
name = a[a.index('--name') + 1] if '--name' in a else ''
inv = json.load(open(src))['inventory']
os.makedirs(out, exist_ok=True)
qty = lambda n: n + math.ceil(n * spare) if spare else n
rows = sorted(inv, key=lambda i: (i['colour'], i['name'], i['part']))
with open(os.path.join(out, 'bricklink_wanted_list.xml'), 'w') as f:
    f.write('<INVENTORY>\n')
    for i in rows:
        f.write(f"  <ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>{escape(i['part'])}</ITEMID><COLOR>{i['bl']}</COLOR><MINQTY>{qty(i['qty'])}</MINQTY>"
                f"<CONDITION>N</CONDITION><REMARKS>{escape((name + ' - ' if name else '') + i['name'] + ', ' + i['colour'])}</REMARKS></ITEM>\n")
    f.write('</INVENTORY>\n')
with open(os.path.join(out, 'bricklink_parts.csv'), 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['Colour', 'BrickLink colour ID', 'Part name', 'BrickLink item no.', 'Qty needed', 'Qty to order'])
    for i in rows: w.writerow([i['colour'], i['bl'], i['name'], i['part'], i['qty'], qty(i['qty'])])
    w.writerow([]); w.writerow(['TOTAL', '', f'{len(rows)} lots', '', sum(i['qty'] for i in rows), sum(qty(i['qty']) for i in rows)])
print(f'{len(rows)} lots, {sum(i["qty"] for i in rows)} pieces ->', out)
