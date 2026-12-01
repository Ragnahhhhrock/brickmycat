"""
A procedural sitting tabby cat (GLB, Y-up, vertex colours) for testing the pipeline without an API key.

    python test_pet.py <out.glb> [--colour ginger|grey|black|white]
"""
import sys, numpy as np, trimesh
from trimesh.creation import icosphere, cone, capsule

FUR = {'ginger': ((230, 140, 50), (170, 85, 20), (250, 235, 215)),
       'grey': ((150, 152, 155), (95, 97, 100), (240, 240, 240)),
       'black': ((30, 32, 36), (20, 20, 22), (30, 32, 36)),
       'white': ((244, 244, 244), (225, 225, 225), (244, 244, 244))}


def ell(c, r, sub=4):
    m = icosphere(sub); m.apply_scale(r); m.apply_translation(c); return m


def build(colour='ginger'):
    base, stripe, chest = FUR[colour]
    parts = []   # (mesh, painter)
    tabby = lambda p: np.where((np.sin(p[:, 2] * 0.55 + p[:, 0] * 0.15) > 0.55)[:, None], stripe, base)
    belly = lambda p: np.where(((p[:, 1] < -14) & (np.abs(p[:, 0]) < 9) & (p[:, 2] < 40))[:, None], chest, tabby(p))
    # Z-up while modelling, mm. Cat faces -Y.
    parts.append((ell((0, 4, 22), (24, 30, 24)), belly))                        # haunches/body
    parts.append((ell((0, -8, 46), (17, 17, 24)), belly))                        # chest
    parts.append((ell((0, -12, 76), (17, 15, 15)), tabby))                       # head
    parts.append((ell((0, -25, 71), (8, 6, 6)), lambda p: np.tile(chest, (len(p), 1))))   # muzzle
    for sx in (-1, 1):
        e = cone(6, 12, sections=24); e.apply_translation((sx * 10, -10, 86)); parts.append((e, tabby))  # ears
        leg = capsule(height=30, radius=4.5); leg.apply_translation((sx * 7, -16, 17)); parts.append((leg, lambda p: np.tile(chest, (len(p), 1))))
        paw = ell((sx * 7, -20, 4), (6, 8, 4)); parts.append((paw, lambda p: np.tile(chest, (len(p), 1))))
        eye = ell((sx * 6.5, -25.5, 79), (3.2, 2, 3.2), 3); parts.append((eye, lambda p: np.tile((160, 200, 40), (len(p), 1))))
    nose = ell((0, -31, 74), (2.5, 1.5, 2), 3); parts.append((nose, lambda p: np.tile((230, 160, 190), (len(p), 1))))
    tail = capsule(height=46, radius=4.5); tail.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, (0, 1, 0)))
    tail.apply_translation((10, -14, 4)); parts.append((tail, tabby))           # tail wrapped round the front paws
    meshes = []
    for m, paint in parts:
        m.visual = trimesh.visual.ColorVisuals(m, vertex_colors=np.c_[paint(m.vertices).astype(np.uint8), np.full(len(m.vertices), 255, np.uint8)])
        meshes.append(m)
    cat = trimesh.util.concatenate(meshes)
    cat.apply_transform(trimesh.transformations.rotation_matrix(-np.pi / 2, (1, 0, 0)))   # Z-up -> Y-up, like Meshy GLBs
    return cat


if __name__ == '__main__':
    a = sys.argv[1:]
    col = a[a.index('--colour') + 1] if '--colour' in a else 'ginger'
    build(col).export(a[0]); print('test cat ->', a[0])
