"""
Renders the images for the LEGO instruction booklet (Blender Workbench, instruction-manual look).
  booklet/cover.png, booklet/step_###.png, booklet/parts/<key>.png, booklet/steps.json
Units: 1 = one stud (8 mm); a plate is 0.4 (3.2 mm).
"""
import os, sys, json, math
import bpy, bmesh
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get('OUTDIR') or os.path.join(HERE, 'booklet'); os.makedirs(os.path.join(OUT, 'parts'), exist_ok=True)
D = json.load(open(os.environ.get('LEGO_JSON') or os.path.join(HERE, 'lego.json')))
PH = 0.4
ONLY = os.environ.get('ONLY')          # 'parts' | 'steps' | 'cover' to render a subset

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sh = sc.display.shading
sh.light = 'STUDIO'; sh.color_type = 'OBJECT'
sh.show_object_outline = True; sh.object_outline_color = (0.08, 0.08, 0.08)
sh.show_cavity = True; sh.cavity_type = 'BOTH'; sh.cavity_ridge_factor = 0.6; sh.cavity_valley_factor = 1.0
sh.show_shadows = True; sh.shadow_intensity = 0.35
sh.show_specular_highlight = True
sc.display.shadow_focus = 0.4
sc.render.film_transparent = False
sc.world = bpy.data.worlds.new('w'); sc.world.color = (1, 1, 1)
sh.background_type = 'VIEWPORT'; sh.background_color = (1, 1, 1)
sc.view_settings.view_transform = 'Standard'
sc.view_settings.exposure = 0.35
sh.studio_light = 'paint.sl' if 'paint.sl' in [l.name for l in bpy.context.preferences.studio_lights] else sh.studio_light

def srgb2lin(h):
    c = [int(h[i:i+2], 16)/255 for i in (1, 3, 5)]
    return [x/12.92 if x <= 0.04045 else ((x + 0.055)/1.055)**2.4 for x in c]

MESH = {}
def part_mesh(w, l, h, tile):
    key = (w, l, h, tile)
    if key in MESH: return MESH[key]
    bm = bmesh.new()
    g = 0.02
    r = bmesh.ops.create_cube(bm, size=1.0)
    for v in r['verts']:
        v.co.x = (v.co.x + 0.5)*(w - 2*g) + g; v.co.y = (v.co.y + 0.5)*(l - 2*g) + g; v.co.z = (v.co.z + 0.5)*(h*PH - 0.01)
    if not tile:
        for a in range(w):
            for b in range(l):
                c = bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.3, radius2=0.3, depth=0.17)
                for v in c['verts']: v.co += Vector((a + 0.5, b + 0.5, h*PH + 0.085 - 0.005))
    me = bpy.data.meshes.new('part_%dx%dx%d%s' % (w, l, h, 't' if tile else ''))
    bm.to_mesh(me); bm.free()
    MESH[key] = me; return me

col = bpy.data.collections.new('Lego'); sc.collection.children.link(col)
objs = []
for n, p in enumerate(D['placements']):
    ob = bpy.data.objects.new('p%d' % n, part_mesh(p['w'], p['l'], p['h'], p['t'] == 'tile'))
    ob.location = (p['i'], p['j'], p['k']*PH)
    col.objects.link(ob); objs.append(ob)
HAS_BASE = any(str(i.get('name', '')).startswith('Baseplate') for i in D.get('inventory', []))   # house-only builds have none
NX, NY = D['size']
if HAS_BASE:   # baseplates
    bpm = bpy.data.meshes.new('base'); bm = bmesh.new(); r = bmesh.ops.create_cube(bm, size=1)
    for v in r['verts']: v.co.x = (v.co.x + .5)*NX; v.co.y = (v.co.y + .5)*NY; v.co.z = (v.co.z - .5)*0.13
    bm.to_mesh(bpm); bm.free()
    base = bpy.data.objects.new('baseplate', bpm); sc.collection.objects.link(base)
    GREEN = srgb2lin('#237841') + [1]
    base.color = GREEN
    # joint line between the two 48x48 baseplates
    seam = bpy.data.objects.new('seam', bpy.data.meshes.new('seam'))
    bm = bmesh.new(); r = bmesh.ops.create_cube(bm, size=1)
    for v in r['verts']: v.co.x = (v.co.x + .5)*NX; v.co.y = v.co.y*0.06 + 48; v.co.z = v.co.z*0.02 + 0.005
    bm.to_mesh(seam.data); bm.free(); sc.collection.objects.link(seam); seam.color = (0.05, 0.25, 0.1, 1)


COL = {k: srgb2lin(v) for k, v in D['colours'].items()}
def colour(p, fade=0.0):
    c = COL[p['c']]
    c = [x + (1 - x)*fade for x in c]
    a = 0.55 if p['c'] == 'Trans-Clear' else 1.0
    return (c[0], c[1], c[2], a)

cam_d = bpy.data.cameras.new('cam'); cam_d.type = 'ORTHO'
cam = bpy.data.objects.new('cam', cam_d); sc.collection.objects.link(cam); sc.camera = cam
def aim(target, dist=200, az=-38, el=38, scale=40):
    t = Vector(target)
    d = Vector((math.sin(math.radians(az))*math.cos(math.radians(el)), -math.cos(math.radians(az))*math.cos(math.radians(el)), math.sin(math.radians(el))))
    cam.location = t + d*dist
    cam.rotation_euler = (t - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam_d.ortho_scale = scale; cam_d.clip_end = 1000
def aim_fit(parts, az=-30, el=28, rx=1500, ry=1000, margin=1.12):
    """Ortho camera at (az, el) framed tight on the bounding box of these placements, centred in the picture."""
    x0 = min(p['i'] for p in parts); x1 = max(p['i'] + p['w'] for p in parts)
    y0 = min(p['j'] for p in parts); y1 = max(p['j'] + p['l'] for p in parts)
    z0 = min(p['k'] for p in parts)*PH; z1 = max(p['k'] + p['h'] for p in parts)*PH
    d = Vector((math.sin(math.radians(az))*math.cos(math.radians(el)), -math.cos(math.radians(az))*math.cos(math.radians(el)), math.sin(math.radians(el))))
    q = (-d).to_track_quat('-Z', 'Y'); R = q.to_matrix(); Rt = R.transposed()
    loc = [Rt @ Vector((x, y, z)) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    lx = [v.x for v in loc]; ly = [v.y for v in loc]; lz = [v.z for v in loc]
    cx, cy = (min(lx) + max(lx))/2, (min(ly) + max(ly))/2
    cam.rotation_euler = q.to_euler(); cam.location = R @ Vector((cx, cy, max(lz) + 200))
    w, h = max(lx) - min(lx), max(ly) - min(ly)
    cam_d.ortho_scale = max(w, h*rx/ry)*margin + 1; cam_d.clip_end = 2000
def render(path, rx, ry):
    sc.render.resolution_x, sc.render.resolution_y = rx, ry
    sc.render.filepath = path; sc.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)

# ------------------------------------------------------------------ steps
# a plate layer can hold 100+ pieces, so each layer is split into chunks of <= 24 pieces, front to back
P = D['placements']
layers = sorted({p['k'] for p in P})
steps = []
ROOF_FROM = int(D.get('roof_from', 20))
PET = D.get('books') and D.get('kind') not in (None, 'house')
SEC0 = lambda k: ('Baseplates, floors & paving' if HAS_BASE else 'The first layer') if k == 0 else ('Roof' if k >= ROOF_FROM else ('Walls, windows, doors & fittings' if HAS_BASE else 'Walls'))
SEC = (lambda k: D['books'][0][0] if k == 0 else (D['books'][2][0] if k >= ROOF_FROM else D['books'][1][0])) if PET else SEC0
for k in layers:
    idx = sorted([n for n, p in enumerate(P) if p['k'] == k], key=lambda n: (P[n]['j'], P[n]['i']))
    nchunk = max(1, math.ceil(len(idx)/24))
    size = math.ceil(len(idx)/nchunk)
    for c in range(nchunk):
        steps.append(dict(layer=k, section=SEC(k), pieces=idx[c*size:(c + 1)*size]))
print('steps', len(steps))

if ONLY in (None, 'steps'):
    order = {}
    for s_n, s in enumerate(steps):
        for n in s['pieces']: order[n] = s_n
    for s_n, s in enumerate(steps):
        new = set(s['pieces'])
        for n, ob in enumerate(objs):
            vis = order[n] <= s_n
            ob.hide_render = not vis
            if vis: ob.color = colour(P[n], 0.0 if n in new else 0.3)
        xs = [P[n]['i'] for n in new] + [P[n]['i'] + P[n]['w'] for n in new]
        ys = [P[n]['j'] for n in new] + [P[n]['j'] + P[n]['l'] for n in new]
        cx, cy = (min(xs) + max(xs))/2, (min(ys) + max(ys))/2
        ext = max(max(xs) - min(xs), (max(ys) - min(ys))*0.8, min(16, max(NX, NY)))
        # keep the whole house in view for full-width layers; zoom in on small groups
        if PET:   # frame everything built so far (base included), so the model grows in a steady view
            aim_fit([P[n] for n in order if order[n] <= s_n], az=-30, el=30)
        else:
            aim((cx, cy, s['layer']*PH), scale=min(95, ext*1.35 + 8))
        render(os.path.join(OUT, 'step_%03d.png' % (s_n + 1)), 1500, 1000)
        s['bbox'] = [min(xs), min(ys), max(xs), max(ys)]
    for ob in objs: ob.hide_render = False

if ONLY in (None, 'cover'):
    for n, ob in enumerate(objs): ob.hide_render = False; ob.color = colour(P[n])
    if PET:
        aim_fit(P, az=-28, el=16, rx=1800, ry=1300, margin=1.08)
    else:
        aim((NX/2, NY/2 - 4*(NY/96), 3), az=-35, el=34, scale=min(105, max(NX, NY)*1.15 + 6))
    render(os.path.join(OUT, 'cover.png'), 1800, 1300)
    aim((NX/2, NY/2, 0), az=0, el=89.9, scale=min(100, max(NX, NY)*1.1 + 6))
    render(os.path.join(OUT, 'plan.png'), 1000, 1000)

if ONLY == 'card':
    # product shot for the plan card: front three-quarter view of the house, framed tight. CARD_HIDE = groups to leave out
    # (e.g. Fences), CARD_FOCUS = groups the camera frames (default Walls,Roof).
    hide = set(filter(None, os.environ.get('CARD_HIDE', 'Fences').split(',')))
    focus = set(os.environ.get('CARD_FOCUS', 'Walls,Roof').split(','))
    for n, ob in enumerate(objs): ob.color = colour(P[n]); ob.hide_render = P[n].get('g') in hide
    if HAS_BASE: base.hide_render = True; seam.hide_render = True
    F = [p for p in P if p.get('g') in focus] or P
    x0, x1 = min(p['i'] for p in F), max(p['i'] + p['w'] for p in F); y0, y1 = min(p['j'] for p in F), max(p['j'] + p['l'] for p in F)
    top = max(p['k'] + p['h'] for p in F)*PH
    az, el = float(os.environ.get('CARD_AZ', -35)), float(os.environ.get('CARD_EL', 30))
    dx, dy = x1 - x0, y1 - y0
    pw = dx*abs(math.cos(math.radians(az))) + dy*abs(math.sin(math.radians(az)))                       # projected width
    ph = (dx*abs(math.sin(math.radians(az))) + dy*abs(math.cos(math.radians(az))))*math.sin(math.radians(el)) + top*math.cos(math.radians(el))
    aim(((x0 + x1)/2, (y0 + y1)/2, top/2), az=az, el=el, scale=max(pw, ph*1800/1300)*1.12 + 2)
    render(os.path.join(OUT, 'card.png'), 1800, 1300)

if ONLY in (None, 'parts'):
    # one thumbnail per part + colour, drawn alone at a fixed scale
    for ob in objs: ob.hide_render = True
    if HAS_BASE: base.hide_render = True; seam.hide_render = True
    kinds = {}
    for n, p in enumerate(P):
        key = '%s_%s_%dx%dx%d' % (p['p'], p['c'].replace(' ', ''), min(p['w'], p['l']), max(p['w'], p['l']), p['h'])
        kinds.setdefault(key, n)
    tmp = None
    for key, n in kinds.items():
        p = P[n]
        w, l = min(p['w'], p['l']), max(p['w'], p['l'])
        tmp = bpy.data.objects.new('thumb', part_mesh(w, l, p['h'], p['t'] == 'tile'))
        sc.collection.objects.link(tmp); tmp.location = (0, 0, 0); tmp.color = colour(p)
        aim((w/2, l/2, p['h']*PH/2), az=-50, el=32, scale=max(3.2, l*1.05 + 1.2))
        render(os.path.join(OUT, 'parts', key + '.png'), 260, 200)
        bpy.data.objects.remove(tmp)
    json.dump(sorted(kinds.keys()), open(os.path.join(OUT, 'parts.json'), 'w'))

if ONLY == 'landmark':
    for n, ob in enumerate(objs): ob.hide_render = False; ob.color = colour(P[n])
    if HAS_BASE: seam.hide_render = True
    sh.background_type = 'WORLD'; sc.world.color = (0.80, 0.76, 0.69)
    H_ = max(p['k'] + p['h'] for p in P)*PH
    for nm, az, el, sc_, rx, ry in [('hero', -35, 16, H_*1.08, 900, 1125), ('cover', -35, 22, H_*1.1, 1800, 1300)]:
        aim((NX/2, NY/2, H_*0.46), az=az, el=el, scale=sc_)
        render(os.path.join(OUT, nm + '.png'), rx, ry)
    raise SystemExit
if ONLY == 'street':
    # same camera as the photoreal 'Cam - Street' (plan metres -> lego units: 1 unit = 0.336 m on every axis)
    for n, ob in enumerate(objs): ob.hide_render = False; ob.color = colour(P[n])
    X0m, Y0m = D['origin']; S_ = D['stud']
    u = lambda x, y, z: Vector(((x - X0m)/S_, (y - Y0m)/S_, z/S_))
    cam_d.type = 'PERSP'; cam_d.lens = 30; cam_d.clip_end = 2000
    loc, tgt = u(5.6, -12.5, 1.6), u(5.4, 3.0, 1.6)
    cam.location = loc; cam.rotation_euler = (tgt - loc).to_track_quat('-Z', 'Y').to_euler()
    sh.background_type = 'WORLD'; sc.world.color = (0.74, 0.80, 0.86)
    sc.render.film_transparent = False
    render(os.path.join(OUT, 'street_lego.png'), 1800, 1200)
    raise SystemExit
if ONLY == 'hero':
    for n, ob in enumerate(objs): ob.hide_render = False; ob.color = colour(P[n])
    sc.render.film_transparent = True
    for nm, az, el, sc_ in [('hero_front', -16, 14, 60), ('hero_three_quarter', -38, 24, 72)]:
        aim((NX/2, 50, 5), az=az, el=el, scale=sc_)
        render(os.path.join(OUT, nm + '.png'), 1800, 1100)
    raise SystemExit
json.dump([dict(layer=s['layer'], section=s['section'], pieces=s['pieces']) for s in steps], open(os.path.join(OUT, 'steps.json'), 'w'))
print('BOOKLET RENDERS OK')
