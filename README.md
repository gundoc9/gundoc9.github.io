# Build tools for the CT slice mode of Children's airways in 3D

Not part of the website. This branch only holds the scripts that prepare the CT slices; the site is on `main`.

- `ct-mode/pull_ct.js` runs in a browser tab on The Cancer Imaging Archive's public interface and cuts out the slices the app needs.
- `ct-mode/pack_ct.py` checks each child and writes the small pictures the app loads.

Scans: Jordan P et al. Pediatric Chest/Abdomen/Pelvic CT Exams with Expert Organ Contours (Pediatric-CT-SEG), version 2. The Cancer Imaging Archive, 2021. https://doi.org/10.7937/TCIA.X0H0-1706. Licence CC BY 4.0.
