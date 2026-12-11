# Build tools for the CT slice mode of Children's airways in 3D

Not part of the website. This branch only holds the scripts that prepare the CT slices and add the CT view to the page; the site is on `main`.

## What each script does

- `ct-mode/pull_ct.js` runs in a browser tab on The Cancer Imaging Archive's public interface. For each child it downloads the scan, finds the app's own carina cut-out in it, and cuts one slice for each level of the airway, in the app's frame. It saves one file for all the children.
- `ct-mode/pack_ct.py` checks every child against the app's data (the app's cut-outs, the airway outline, the experts' lung outlines, left and right, front and back, the level), takes the table and anything else outside the child out of the pictures, and writes one WebP sheet per child plus `ct-index.json`. A child that fails a check is left out and listed in `qc.json`.
- `ct-mode/ctlib.py`, `ct-mode/experts.py`, `ct-mode/appdata.py` are the parts `pack_ct.py` uses: the mask of the child, the experts' body outline, the readers for the app's files.
- `ct-mode/apply_ct.py` adds the CT view to the app's `index.html`. Every change is a named replacement that must match exactly once, so it stops if the page has changed.
- `ct-mode/remove_scope.py` takes the Scope view out of the page (the button inside simulations, its styles, its code and its section in the About sheet). Added on 11 December 2026 at Dr Sivasankara's word: the drawn view was not a realistic view down a scope.
- `ct-mode/remove_back_link.py` takes the link back to ganeshsivasankara.com out of an app's opening screen (its style block and its link). Added on 11 December 2026 at Dr Sivasankara's word; it works on any of the apps that carry the link.
- `ct-mode/make_preview.py` makes the preview page that stands beside the live app.
- `ct-mode/build_site.sh` runs them together into a copy of the site.
- `ct-mode/sheets.py` makes contact sheets of the finished pictures for checking by eye.
- `ct-mode/tests/` holds the browser tests (existing modes before and after, the level in motion, links, the offline worker, a spot check on the page). `tests/scope.js` belongs to the page as it was with Scope and no longer applies once Scope is out.

## The run of 11 December 2026

    python3 pack_ct.py childrens-airways-ct-slices.bin childrens-airways out --cell 448 --quality 82
    ./build_site.sh childrens-airways out site

190 children fetched, 190 passed every check, none left out. `ct-mode/qc.json` holds each child's measurements and `ct-mode/ct-index.json` the index the page reads.

## Source of the scans

Jordan P et al. Pediatric Chest/Abdomen/Pelvic CT Exams with Expert Organ Contours (Pediatric-CT-SEG), version 2. The Cancer Imaging Archive, 2021. https://doi.org/10.7937/TCIA.X0H0-1706. Licence CC BY 4.0.
