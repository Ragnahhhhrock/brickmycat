# Hero demo video

`site/assets/video/brickify-demo.{mp4,webm}` (21 s, 1280×720, 30 fps) and its poster are made from the real site.

1. Serve the site with the backend: `npx wrangler pages dev site --port 8788 --d1 DB=local --r2 UPLOADS=local --binding ADMIN_TOKEN=testtoken`
   and copy `wipe.html` and `end.html` into `site/_vid/` (delete them afterwards).
2. Create a project with `lego.json` as an output and put its `/model/?id=..&k=..` link in `model_url.txt`.
3. `node record.js` → `frames/` and `events.json` (resumable per scene: `START=4 node record.js`).
4. `python3 audio.py events.json` → `audio.wav`: an original music bed (112 bpm, C–G–Am–F) and sound effects
   synthesised with numpy, timed to the clicks, typing, build steps, cart and end card. No samples or licensed music.
5. Encode:
   `ffmpeg -framerate 30 -i frames/f%04d.jpg -i audio.wav -c:v libx264 -crf 26 -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 128k -shortest brickify-demo.mp4`
   `ffmpeg -framerate 30 -i frames/f%04d.jpg -i audio.wav -c:v libvpx-vp9 -crf 38 -b:v 0 -c:a libopus -b:a 96k -shortest brickify-demo.webm`

Assets under /assets/ are cached for a year, so give a new cut a new file name (e.g. brickify-demo-v2.mp4).
