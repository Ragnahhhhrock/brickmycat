# Concierge runbook: from cat photos to a customer preview

## 1. A new project arrives
- Email "New project: <name>". Open **brickmycat.com/admin/** → **Projects** → the project.
- Set status **Designing**, tick *Email the customer*, **Save update**. **Download all** the photos.

## 2. Check the photos
- Same cat, same pose, whole cat in frame. Pick the best 1–4: front first, then side, three-quarter, back.
- Blurry, cropped or mixed poses: ask the customer for better photos before spending API credits.

## 3. Build it
```bash
mkdir -p jobs/<slug>/photos && cp <best photos> jobs/<slug>/photos/
MESHY_API_KEY=... ADMIN_TOKEN=... scripts/run-job.sh jobs/<slug> <project-id> --name "<cat's name>"
```
This makes the 3D model, all three sizes, the instruction books, the BrickLink lists and uploads them to the project.
Add `--no-publish` to check the outputs first (`jobs/<slug>/out/`).

Check before sending:
- `out/booklet-advanced/cover.png` looks like the cat: colours, markings, eyes, ears.
- `out/build.log` shows `floating 0` for every size.
- Piece counts are sensible (Small ~300–700, Medium ~1,000–2,000, Large ~2,000–4,000).
- If the model faces the wrong way, rerun `pipeline/pet_to_lego.py` with `--front +z`; if it lies on its side, `--up z`.

## 4. Send the preview
Set status **Preview sent**, write a short message, tick *Email the customer*, **Save update**.
