# Build tools for the CT slice mode of Children's airways in 3D

Not part of the website. This branch only holds the scripts that prepare the CT slices and add the CT view to the page; the site is on `main`.

## What each script does

- `ct-mode/pull_ct.js` runs in a browser tab on The Cancer Imaging Archive's public interface. For each child it downloads the scan, finds the app's own carina cut-out in it, and cuts one slice for each level of the airway, in the app's frame. It saves one file for all the children.
- `ct-mode/pack_ct.py` checks every child against the app's data (the app's cut-outs, the airway outline, the experts' lung outlines, left and right, front and back, the level), takes the table and anything else outside the child out of the pictures, and writes one WebP sheet per child plus `ct-index.json`. A child that fails a check is left out and listed in `qc.json`.
- `ct-mode/ctlib.py`, `ct-mode/experts.py`, `ct-mode/appdata.py` are the parts `pack_ct.py` uses: the mask of the child, the experts' body outline, the readers for the app's files.
- `ct-mode/apply_ct.py` adds the CT view to the app's `index.html`. Every change is a named replacement that must match exactly once, so it stops if the page has changed.
- `ct-mode/remove_scope.py` takes the Scope view out of the page (the button inside simulations, its styles, its code and its section in the About sheet). Added on 11 December 2026 at Dr Sivasankara's word: the drawn view was not a realistic view down a scope.
- `ct-mode/remove_back_link.py` takes the link back to ganeshsivasankara.com out of an app's opening screen (its style block and its link). Added on 11 December 2026 at Dr Sivasankara's word; it works on any of the apps that carry the link.
- `ct-mode/remove_child.py` takes one child out of the app: the entry in the page's list, the child's own files, the child's half of the chest file it shared, and the number of children wherever the page, the Home Screen file and the table state it. Added on 11 December 2026 at Dr Sivasankara's word for 176261A0: that scan and 92891A2F are one scan, held twice by the archive at two sharpness settings. The app keeps 92891A2F and now has 189 children.
- `ct-mode/card.html` with `ct-mode/card_pic.png` is the source of the link-preview card, which states the number of children; `ct-mode/childrens-airways-card.png` is the card made from it (1200 by 630).
- `ct-mode/sw.js` is the app's offline worker as it is with the CT view: it also keeps a child's CT slices on the phone the first time CT is opened on that child.
- `ct-mode/make_preview.py` makes the preview page that stood beside the live app while the CT view was being tried. The preview page came off the site when the CT view went live.
- `ct-mode/build_site.sh` runs them together into a copy of the site. Run on the app as it was on 10 December 2026, it gives the app that went live on 11 December 2026, file for file.
- `ct-mode/sheets.py` makes contact sheets of the finished pictures for checking by eye.
- `ct-mode/tests/` holds the browser tests (existing modes before and after, the level in motion, links, the offline worker, a spot check on the page). `tests/scope.js` belongs to the page as it was with Scope and no longer applies once Scope is out. `tests/gone.js` checks the app after a child is taken out: a link to that child opens the first child, the child that stays opens with its CT, and the neighbour that shared the chest file still builds its chest.

## The run of 11 December 2026

    python3 pack_ct.py childrens-airways-ct-slices.bin childrens-airways out --cell 448 --quality 82
    ./build_site.sh childrens-airways out site

190 children fetched, 190 passed every check, none left out. `ct-mode/qc.json` holds each child's measurements and `ct-mode/ct-index.json` the index the page reads.

The CT view went live in the app the same day, with Scope, the link back to the site and the child held twice taken out: 189 children.

## Source of the scans

Jordan P et al. Pediatric Chest/Abdomen/Pelvic CT Exams with Expert Organ Contours (Pediatric-CT-SEG), version 2. The Cancer Imaging Archive, 2021. https://doi.org/10.7937/TCIA.X0H0-1706. Licence CC BY 4.0.
