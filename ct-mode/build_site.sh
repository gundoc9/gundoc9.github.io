#!/bin/bash
# build_site.sh <pristine app folder> <packed folder (ct/ and ct-index.json)> <site root to build into>
# Lays out a complete copy of the site's two folders: childrens-airways (the app with the CT mode, without Scope and without the link back to the site) and childrens-airways-ct (the preview page).
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; SRC="$1"; PACK="$2"; ROOT="$3"
mkdir -p "$ROOT"; rm -rf "$ROOT/childrens-airways" "$ROOT/childrens-airways-ct"
cp -r "$SRC" "$ROOT/childrens-airways"
mkdir -p "$ROOT/childrens-airways/data/ct"; cp "$PACK"/ct/*.webp "$ROOT/childrens-airways/data/ct/"
python3 "$HERE/apply_ct.py" "$SRC/index.html" "$PACK/ct-index.json" "$ROOT/childrens-airways/index.html"
python3 "$HERE/remove_scope.py" "$ROOT/childrens-airways/index.html" "$ROOT/childrens-airways/index.html"
python3 "$HERE/remove_back_link.py" "$ROOT/childrens-airways/index.html" "$ROOT/childrens-airways/index.html"
python3 "$HERE/make_preview.py" "$ROOT/childrens-airways/index.html" "$ROOT/childrens-airways-ct"
ls "$ROOT/childrens-airways/data/ct" | wc -l; du -sh "$ROOT/childrens-airways/data/ct" | cut -f1
