"""Indicative parts cost for a lego.json (same rates and maths as lib/partsCost.js).

    python parts_cost.py <lego.json> [--write]     # prints the estimate; --write stores it in totals.parts_cost
"""
import json, math, os, re, sys

R = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib', 'parts-cost-rates.json')))


def piece_cost(item):
    name = str(item.get('name', ''))
    if name in R['fixed']:
        return R['fixed'][name]
    m = re.match(r'^(Brick|Plate|Tile|Slope)\b', name)
    k = R['kinds'].get(m.group(1) if m else 'Other', R['kinds']['Other'])
    d = re.search(r'(\d+)\s*x\s*(\d+)', name)
    studs = int(d.group(1)) * int(d.group(2)) if d else 2
    c = k['base'] + k['per_stud'] * studs
    for needle, f in R['special_name_factor'].items():
        if needle in name:
            c *= f
    return c * R['colour_factor'].get(item.get('colour'), R['colour_factor_default'])


def estimate(inventory):
    if not inventory:
        return None
    mid = sum(piece_cost(i) * i.get('qty', 0) for i in inventory)
    r = R['range']['round_to']
    return {'low': max(r, math.floor(mid * R['range']['low'] / r) * r), 'high': math.ceil(mid * R['range']['high'] / r) * r, 'currency': R['currency']}


if __name__ == '__main__':
    p = sys.argv[1]
    d = json.load(open(p))
    est = estimate(d.get('inventory'))
    print(json.dumps(est))
    if '--write' in sys.argv and est:
        d.setdefault('totals', {})['parts_cost'] = est
        json.dump(d, open(p, 'w'), separators=(',', ':'))
