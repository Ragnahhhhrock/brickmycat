#!/usr/bin/env bash
# One command from a customer's pet photos to a published project page.
#
#   scripts/run-job.sh jobs/mittens <project-id> [--name "Mittens"] [--species cat] [--notify]
#
# jobs/<slug>/ holds photos/*.jpg|png (1-4 photos of the same pet) or a ready model.glb (skips the API).
# 1. pet_mesh_fal.py  photos -> model.glb            (fal.ai Trellis; needs FAL_KEY. MESH_BACKEND=meshy uses pet_mesh.py + MESHY_API_KEY)
# 2. pet_to_lego.py   model.glb -> lego.json (Large), lego-intermediate.json (Medium), lego-basic.json (Small),
#                     tier thumbnails and tiers.json (pieces, steps, parts cost, prices)
# 3. lego_booklet_render.py (bpy) + lego_booklet_pdf.py -> 3 instruction books per size
# 4. make_bricklink.py -> BrickLink wanted list + CSV parts list per size
# 5. publish-job.mjs   -> uploads all three sizes to the project page (skip with --no-publish or without ADMIN_TOKEN)
# Needs: pip install bpy trimesh scipy shapely rtree reportlab pillow fonttools brotli cairosvg
set -euo pipefail
JOB="${1:?job folder, e.g. jobs/mittens}"; PROJECT="${2:-}"; shift 2 || shift $# || true
NAME=""; SPECIES="${SPECIES:-cat}"; PUBLISH_ARGS=(); NOPUB=""
while [ $# -gt 0 ]; do case "$1" in
  --name) NAME="$2"; shift 2;; --species) SPECIES="$2"; shift 2;; --no-publish) NOPUB=1; shift;; *) PUBLISH_ARGS+=("$1"); shift;; esac; done
export SPECIES
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; JOB="$(cd "$JOB" && pwd)"; OUT="$JOB/out"
mkdir -p "$OUT"
[ -z "$NAME" ] && NAME="$(basename "$JOB" | sed 's/-/ /g; s/\b./\u&/g')"
if [ ! -f "$JOB/model.glb" ]; then
  shopt -s nullglob nocaseglob; PHOTOS=("$JOB"/photos/*.{jpg,jpeg,png,webp}); shopt -u nocaseglob
  [ ${#PHOTOS[@]} -eq 0 ] && { echo "No photos in $JOB/photos and no model.glb"; exit 2; }
  if [ "${MESH_BACKEND:-fal}" = meshy ]; then MESH=pet_mesh.py; else MESH=pet_mesh_fal.py; fi
  python3 "$ROOT/pipeline/$MESH" "$JOB/model.glb" "${PHOTOS[@]:0:4}"
fi
python3 "$ROOT/pipeline/pet_to_lego.py" "$JOB/model.glb" "$OUT" --species "$SPECIES" --name "$NAME" | tee "$OUT/build.log"
BRAND="$(mktemp -d)"; python3 "$ROOT/pipeline/make_brand_dir.py" "$BRAND" >/dev/null
rm -rf "$OUT"/booklet* "$OUT/pdf" "$OUT/bricklink"*
for TIER in basic intermediate advanced; do
  MODEL="$OUT/lego.json"; [ "$TIER" != advanced ] && MODEL="$OUT/lego-$TIER.json"
  BK="$OUT/booklet-$TIER"
  ( cd "$ROOT/pipeline" && LEGO_JSON="$MODEL" OUTDIR="$BK" python3 lego_booklet_render.py >"$OUT/booklet-$TIER.log" 2>&1 )
  ( cd "$ROOT/pipeline" && LEGO_JSON="$MODEL" BOOKLET_DIR="$BK" BRAND_DIR="$BRAND" PDF_OUT="$OUT/pdf" TIER="$TIER" MODEL_NAME="$NAME" python3 lego_booklet_pdf.py )
  python3 "$ROOT/pipeline/make_bricklink.py" "$MODEL" "$OUT/bricklink-$TIER" --name "$NAME ($TIER)" >/dev/null
done
cp "$OUT/booklet-advanced/cover.png" "$OUT/preview.png"
python3 "$ROOT/pipeline/make_og.py" "$OUT/preview.png" "$NAME" "$OUT/og.png" "$BRAND"
echo "Outputs in $OUT: pdf/, bricklink-*/, preview.png, tiers.json"
if [ -n "$NOPUB" ] || [ -z "$PROJECT" ] || [ -z "${ADMIN_TOKEN:-}" ]; then echo "Not published (no project id / ADMIN_TOKEN, or --no-publish)."; exit 0; fi
node "$ROOT/scripts/publish-job.mjs" "$OUT" --project "$PROJECT" --title "$NAME" "${PUBLISH_ARGS[@]}"
