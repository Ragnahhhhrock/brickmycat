"""
Pet photo -> flat, anime-style avatar (fal.ai image editing), ready to be turned into a brick mosaic.

    FAL_KEY=... python pet_avatar.py <photo.jpg> <out.png> [--style anime|chibi]

A photo has fur texture, shadows and clutter that a 48 x 48 grid of bricks can't hold. An avatar keeps the same markings
and colours but as a few bold, flat shapes with big eyes, which bricks reproduce well.
Env: FAL_AVATAR_MODEL  default fal-ai/flux-pro/kontext (about 4 cents per image)
"""
import sys, os, io, base64, time, urllib.request
from PIL import Image, ImageOps
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pet_mesh_fal as F

PROMPTS = {
 'anime': ("Redraw this exact cat as a cute flat-colour anime-style avatar, front-facing head and chest. Keep the cat's real fur colours "
           "and markings exactly (same patches, white blaze, white chest, eye colour). Use only a few solid flat colours with no gradients, "
           "no fur texture and no shading, thick clean dark outlines, big simple glossy eyes, small triangle nose, pointed ears. "
           "Plain flat light background. Simple bold shapes, like a sticker or app icon."),
 'chibi': ("Redraw this exact cat as a chibi kawaii sticker: big round head, tiny body, huge shiny eyes, thick outline, solid flat colours, "
           "same fur colours and markings as the photo, no gradients, plain flat background."),
}


def avatar(photo, out, style='anime'):
    key = os.environ.get('FAL_KEY') or sys.exit('Set FAL_KEY')
    im = ImageOps.exif_transpose(Image.open(photo)).convert('RGB'); im.thumbnail((1280, 1280))
    b = io.BytesIO(); im.save(b, 'JPEG', quality=92)
    ep = os.environ.get('FAL_AVATAR_MODEL', 'fal-ai/flux-pro/kontext')
    job = F.call('POST', F.QUEUE + ep, key, {'prompt': PROMPTS[style], 'image_url': 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode(),
                                              'num_images': 1, 'output_format': 'png', 'safety_tolerance': '5'})
    t0 = time.time()
    while F.call('GET', job['status_url'], key)['status'] != 'COMPLETED':
        if time.time() - t0 > 300: sys.exit('avatar timed out')
        time.sleep(3)
    res = F.call('GET', job['response_url'], key)
    url = res['images'][0]['url']
    urllib.request.urlretrieve(url, out)
    return out


if __name__ == '__main__':
    if len(sys.argv) < 3: raise SystemExit(__doc__)
    style = sys.argv[sys.argv.index('--style') + 1] if '--style' in sys.argv else 'anime'
    print('saved', avatar(sys.argv[1], sys.argv[2], style))
