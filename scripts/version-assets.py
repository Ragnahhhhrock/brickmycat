"""Stamp ?v=<content hash> on CSS/JS links in every page under site/, so browsers and Cloudflare
fetch the new file whenever it changes. Run before committing changes to CSS or JS:
    python3 scripts/version-assets.py"""
import glob, hashlib, os, re
SITE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'site')
os.chdir(SITE)
files = [f for f in glob.glob('**/*.css', recursive=True) + glob.glob('**/*.js', recursive=True) if not f.startswith(('demo/', '_vid/'))]
ver = {f: hashlib.sha1(open(f, 'rb').read()).hexdigest()[:8] for f in files}
for page in glob.glob('**/*.html', recursive=True):
    s = o = open(page).read()
    folder = os.path.dirname(page)
    def stamp(m):
        url = m.group(2); path = url.lstrip('/') if url.startswith('/') else os.path.normpath(os.path.join(folder, url))
        return m.group(1) + url + ('?v=' + ver[path] if path in ver else '') + m.group(3)
    s = re.sub(r'((?:href|src)=")([^"?#:]+\.(?:css|js))(?:\?v=[0-9a-f]+)?(")', stamp, s)
    if s != o: open(page, 'w').write(s); print('updated', page)
