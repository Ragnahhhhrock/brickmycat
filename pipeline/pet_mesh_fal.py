"""
Photos of a pet -> textured 3D model (GLB) via fal.ai (pay per use, no subscription).

    FAL_KEY=... python pet_mesh_fal.py <out.glb> photo1.jpg [photo2.jpg ... up to 4]

Env:  FAL_KEY       required
      FAL_MODEL     'trellis' (default, ~2 cents, textured) or 'hunyuan' (Tencent Hunyuan3D multi-view;
                    needs front/back/left photos, white mesh unless FAL_TEXTURED=1)
      FAL_TEXTURED  hunyuan only: 1 = textured mesh (3x price)
"""
import base64, json, mimetypes, os, sys, time, urllib.request, urllib.error

QUEUE = 'https://queue.fal.run/'
MODELS = {'trellis': 'fal-ai/trellis/multi', 'trellis2': 'fal-ai/trellis-2', 'hunyuan': 'fal-ai/hunyuan3d/v2/multi-view/turbo'}


def data_uri(path):
    mime = mimetypes.guess_type(path)[0] or 'image/jpeg'
    return 'data:%s;base64,%s' % (mime, base64.b64encode(open(path, 'rb').read()).decode())


def call(method, url, key, body=None):
    req = urllib.request.Request(url, method=method, headers={'Authorization': 'Key ' + key, 'Content-Type': 'application/json'},
                                 data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise SystemExit('fal %s %s: %s' % (e.code, url, e.read().decode()[:500]))


def cutout(path, key):
    """Remove the background (fal rembg, ~0.1 cent) and put the cat on plain white, so the 3D model is the cat only
    and not the pavement, sofa or garden it was photographed on. Set FAL_NO_CUTOUT=1 to skip."""
    if os.environ.get('FAL_NO_CUTOUT') == '1': return data_uri(path)
    job = call('POST', QUEUE + 'fal-ai/imageutils/rembg', key, {'image_url': data_uri(path)})
    while True:
        st = call('GET', job['status_url'], key)
        if st['status'] == 'COMPLETED': break
        time.sleep(2)
    url = call('GET', job['response_url'], key)['image']['url']
    import io
    from PIL import Image
    raw = urllib.request.urlopen(url, timeout=120).read()
    im = Image.open(io.BytesIO(raw)).convert('RGBA')
    box = im.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox()
    if box:                                   # crop tight with a small margin
        m = int(0.08 * max(box[2] - box[0], box[3] - box[1]))
        im = im.crop((max(0, box[0] - m), max(0, box[1] - m), min(im.width, box[2] + m), min(im.height, box[3] + m)))
    bg = Image.new('RGBA', im.size, (255, 255, 255, 255)); bg.alpha_composite(im)
    buf = io.BytesIO(); bg.convert('RGB').save(buf, 'JPEG', quality=92)
    return 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode()


def payload(model, images, key):
    uris = [cutout(p, key) for p in images[:4]]
    if model == 'trellis2':
        return {'image_url': uris[0], 'resolution': int(os.environ.get('FAL_RES', 512)), 'texture_size': 1024}
    if model == 'trellis':
        return {'image_urls': uris, 'texture_size': 1024, 'mesh_simplify': 0.95}
    if len(uris) < 3: raise SystemExit('hunyuan needs 3 photos: front, back, left')
    return {'front_image_url': uris[0], 'back_image_url': uris[1], 'left_image_url': uris[2],
            'textured_mesh': os.environ.get('FAL_TEXTURED') == '1', 'octree_resolution': 256}


def main():
    if len(sys.argv) < 3: raise SystemExit(__doc__)
    out, images = sys.argv[1], sys.argv[2:]
    key = os.environ.get('FAL_KEY') or sys.exit('Set FAL_KEY')
    name = os.environ.get('FAL_MODEL', 'trellis'); endpoint = MODELS[name]
    job = call('POST', QUEUE + endpoint, key, payload(name, images, key))
    print('fal request', job['request_id'])
    t0 = time.time()
    while True:
        st = call('GET', job['status_url'], key)
        print('  ', st['status'], flush=True)
        if st['status'] == 'COMPLETED': break
        if time.time() - t0 > 1200: raise SystemExit('fal timed out: ' + job['request_id'])
        time.sleep(5)
    res = call('GET', job['response_url'], key)
    mesh = res.get('model_mesh') or res['model_glb']
    url = mesh['url']
    urllib.request.urlretrieve(url, out)
    json.dump({'model': endpoint, 'request_id': job['request_id'], 'url': url}, open(os.path.splitext(out)[0] + '.fal.json', 'w'), indent=1)
    print('saved', out, '(%s)' % mesh.get('content_type'))


if __name__ == '__main__':
    main()
