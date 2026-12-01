"""
Photos of a pet -> textured 3D model (GLB) via the Meshy Multi-Image to 3D API.

    MESHY_API_KEY=... SPECIES=cat python pet_mesh.py <out.glb> photo1.jpg [photo2.jpg ... up to 4]

Best results: 1-4 photos of the same animal in the same pose (front, side, three-quarter, back), cat filling the
frame, plain background, even light. The first photo is treated as the front. A sitting or loaf pose bricks best.

Docs: https://docs.meshy.ai/api/multi-image-to-3d   (one task costs credits; failed tasks are refunded)
Env:  MESHY_API_KEY      required
      MESHY_MODEL        ai_model, default 'latest'
      MESHY_POLYCOUNT    target_polycount, default 60000
"""
import base64, json, mimetypes, os, sys, time, urllib.request, urllib.error

API = 'https://api.meshy.ai/openapi/v1/multi-image-to-3d'


def data_uri(path):
    mime = mimetypes.guess_type(path)[0] or 'image/jpeg'
    return 'data:%s;base64,%s' % (mime, base64.b64encode(open(path, 'rb').read()).decode())


def call(method, url, key, body=None):
    req = urllib.request.Request(url, method=method, headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'},
                                 data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise SystemExit('Meshy %s %s: %s' % (e.code, url, e.read().decode()[:500]))


def create(images, key):
    body = {
        'image_urls': [data_uri(p) for p in images[:4]],
        'ai_model': os.environ.get('MESHY_MODEL', 'latest'),
        'should_texture': True,          # we need the fur colours
        'enable_pbr': False,             # base colour is all we sample
        'remove_lighting': True,         # flat albedo -> truer brick colours
        'target_polycount': int(os.environ.get('MESHY_POLYCOUNT', 60000)),
        'target_formats': ['glb'],
        'auto_size': True, 'origin_at': 'bottom',
        'texture_prompt': json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'species', os.environ.get('SPECIES', 'cat') + '.json')))['texture_prompt'],
    }
    return call('POST', API, key, body)['result']


def wait(task_id, key, every=10, timeout=1800):
    t0 = time.time()
    while True:
        t = call('GET', '%s/%s' % (API, task_id), key)
        print('  %s %s%%' % (t['status'], t.get('progress', 0)), flush=True)
        if t['status'] == 'SUCCEEDED': return t
        if t['status'] in ('FAILED', 'CANCELED'): raise SystemExit('Meshy task %s: %s' % (t['status'], t.get('task_error')))
        if time.time() - t0 > timeout: raise SystemExit('Meshy task timed out: ' + task_id)
        time.sleep(every)


def main():
    if len(sys.argv) < 3: raise SystemExit(__doc__)
    out, images = sys.argv[1], sys.argv[2:]
    key = os.environ.get('MESHY_API_KEY') or sys.exit('Set MESHY_API_KEY')
    tid = create(images, key); print('Meshy task', tid)
    t = wait(tid, key)
    urllib.request.urlretrieve(t['model_urls']['glb'], out)
    json.dump({k: t.get(k) for k in ('id', 'thumbnail_url', 'consumed_credits', 'finished_at')},
              open(os.path.splitext(out)[0] + '.meshy.json', 'w'), indent=1)
    print('saved', out)


if __name__ == '__main__':
    main()
