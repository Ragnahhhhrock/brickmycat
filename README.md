# brickmycat

Your cat as a plastic brick kit. Customers upload 1–4 photos of their cat; we turn them into a 3D model, then a brick
model in three sizes (Small, Medium, Large), with PDF instruction books, a parts list (CSV + BrickLink wanted list)
and an optional kit of every part.

Started as a copy of [brickifymyhome](https://github.com/Ragnahhhhrock/brickifymyhome): the brick packer, instruction
books, BrickLink export, pricing, upload/checkout backend and site carry over. What's new is the **pet engine**:
photos → 3D → bricks, driven by a species config so the dog site is a new `species/dog.json`, not new code.

| Folder | What it is |
| --- | --- |
| [`site/`](site/) | brickmycat.com: landing page, customer project page, admin, and the 3D brick viewer at `/model/` (example cat in `/example/`). Cloudflare Pages via `.github/workflows/deploy-site.yml`. |
| [`functions/`](functions/), [`lib/`](lib/) | `/api` endpoints (uploads to R2, projects in D1, Stripe checkout, emails). `lib/tiers.json` sets the three sizes and their prices. |
| [`pipeline/`](pipeline/) | Python: photos → 3D model → brick models → instruction books and parts lists. |
| [`scripts/run-job.sh`](scripts/run-job.sh) | One command from a job folder of photos to PDFs, parts lists and a published project page. |
| [`brand/`](brand/) | Logos (`brand/scripts/cat_logo.py`), palette. |

## Pipeline

```
pipeline/pet_mesh_fal.py  photos -> model.glb          fal.ai Trellis (FAL_KEY); pet_mesh.py = Meshy alternative
pipeline/pet_to_lego.py   model.glb -> lego.json (Large), lego-intermediate.json (Medium), lego-basic.json (Small),
                          tier thumbnails, tiers.json (pieces, parts cost, plans and kit prices)
pipeline/lego_booklet_render.py   instruction-book images (Blender, `pip install bpy`)
pipeline/lego_booklet_pdf.py      3 instruction books per size (A4 landscape PDF)
pipeline/make_bricklink.py        BrickLink wanted list XML + parts CSV
pipeline/species/cat.json         colours, wording and book titles for cats (copy for dogs)
pipeline/test_pet.py              a procedural sitting tabby for testing without an API key
```

```bash
pip install bpy trimesh scipy shapely rtree reportlab pillow fonttools brotli cairosvg
python pipeline/test_pet.py /tmp/cat/model.glb                      # or put 1-4 photos in /tmp/cat/photos/
FAL_KEY=... scripts/run-job.sh /tmp/cat "" --name "Mittens" --no-publish
```

How `pet_to_lego.py` makes a size: mesh to Z-up and scaled to the size's height → voxelised on the real brick grid
(8 mm studs, 3.2 mm plates) and filled → each surface voxel takes the fur colour under it, matched in CIELAB to the
species palette (lone specks cleaned up, eyes and nose kept) → hollowed to a 2-stud shell with hidden parts in a common
colour → display base under the paws → packed into real parts (`lego_pack.py`; rare colours only use small, easy-to-buy
parts) → every part checked for a stud connection down to the base; floating parts get support columns and it repacks.

Test tabby: Small 496 pieces / 12 cm, Medium 1,368 / 20 cm, Large 2,828 / 31 cm; under 5 s for all three sizes,
then about 3, 8 and 15 minutes of Blender rendering for the books.

## Dogs next

1. Copy `pipeline/species/cat.json` to `dog.json`: brand, site, tagline, `texture_prompt`, fur palette (add e.g.
   Reddish Brown / Dark Tan shades), book titles and notes. Dogs stand: try `head_from` ≈ 0.6 and expect more
   support columns under the belly.
2. Copy this repo (or the site folder) for brickmydog.com; run jobs with `--species dog`.
3. Logo: `brand/scripts/cat_logo.py` draws the face from a text grid; draw a dog face the same way.

## Deploy

See [`site/README.md`](site/README.md). Cloudflare: Pages project **brickmycat**, D1 database **brickmycat** bound as
`DB`, R2 bucket **brickmycat-uploads** bound as `UPLOADS`, plus `ADMIN_TOKEN` (and later `STRIPE_*`, `RESEND_API_KEY`,
`MAIL_FROM`). GitHub secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` switch on auto-deploy.

LEGO® is a trademark of the LEGO Group, which does not sponsor, authorise or endorse this project.
