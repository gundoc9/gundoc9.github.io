#!/usr/bin/env python3
# pack_ct.py: the second half of the offline preparation for the CT slice mode of Children's airways in 3D.
#
# Reads the file saved by pull_ct.js (one sheet of axial slices per child, already at the app's levels and in the app's frame),
# checks every child against the app's own data, takes the table and everything else outside the child out of the pictures,
# crops to the trunk, sets the grey scale, and writes one WebP sheet per child (data/ct/<id>.webp) plus the small index the page reads.
#
#   python3 pack_ct.py <file from pull_ct.js> <app folder> <out folder> [--cell 320] [--quality 82] [--only id,id] [--jobs 2]
#                      [--also 448:80,512:80]     (the same pictures at other sizes, in <out>/also-<cell>-<quality>/, for comparing)
#
# A child is left out, and listed in <out>/qc.json, when any check fails:
#   - the scan's recorded sex and age differ from the app's;
#   - the app's own small CT cut-outs do not match the slices (likeness under 0.95 at the middle level, or under 0.90 at any);
#   - the cut-outs match the mirror image nearly as well (left/right or front/back: a lead under 0.15), or the next level as well;
#   - the app's airway outline does not lie on air in the slices;
#   - the experts' lung outlines do not lie on the lungs;
#   - the experts' oesophagus outline is not behind the airway, or their right lung is not on the viewer's left.
# The mask of the child uses the experts' body outline as well as the density (see ctlib.body_mask and experts.py).
import sys, os, json, struct
import numpy as np
import cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ctlib, appdata, experts

COLS = 8
# The picture's grey scale, in HU: air black, lung dark grey with its vessels showing, fat, muscle and contrast-filled vessels apart, bone white.
GX = [-1000, -900, -800, -650, -400, -150, -50, 50, 150, 300, 600, 1200]
GY = [0, 26, 48, 70, 96, 126, 150, 180, 204, 228, 246, 255]
def grey(hu):
    return np.interp(hu, GX, GY).astype(np.float32)

def ncc(a, b):
    a = a.astype(np.float64).ravel(); b = b.astype(np.float64).ravel(); a = a - a.mean(); b = b - b.mean()
    d = np.sqrt((a * a).sum() * (b * b).sum())
    return float((a * b).sum() / d) if d > 1e-9 else 0.0

def app_tiles(cid, d):
    from PIL import Image
    sp = d['sp']; im = np.asarray(Image.open(os.path.join(appdata.APP, 'data', cid + '.webp')).convert('L')); n = len(d['sl']['Y'])
    return [im[sp['hc'] + (k // sp['cols']) * sp['cut']: sp['hc'] + (k // sp['cols'] + 1) * sp['cut'], (k % sp['cols']) * sp['cut']:(k % sp['cols'] + 1) * sp['cut']] for k in range(n)]

def check_child(rec, hu, d, tiles, chest, mask):
    """Every check that needs no judgement. Returns a dict of measurements and a list of failures."""
    sl = d['sl']; n, H, W = hu.shape; mm, X0, Z0 = rec['mm'], rec['X0'], rec['Z0']; F = d['sp']['F']; q = {}; bad = []
    # 1. the app's cut-outs against the same squares of the slices: as they lie, mirrored left to right, mirrored front to back, and one level off
    N = 96; g = (np.arange(N) + 0.5 - N / 2) * F / N
    def square(k, cx, cz, fx=False, fz=False):
        gx = -g if fx else g; gz = -g if fz else g
        mx = ((cx + gx[None, :] - X0) / mm - 0.5).astype(np.float32).repeat(N, 0); my = ((Z0 - (cz - gz[:, None])) / mm - 0.5).astype(np.float32).repeat(N, 1)
        return cv2.remap(ctlib.app_tone(hu[k]), mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    like, lr, ap, off = [], [], [], []
    for k in range(n):
        t = cv2.resize(tiles[k].astype(np.float32), (N, N), interpolation=cv2.INTER_AREA); cx, cz = sl['X'][k], sl['Z'][k]
        like.append(ncc(square(k, cx, cz), t)); lr.append(ncc(square(k, cx, cz, fx=True), t)); ap.append(ncc(square(k, cx, cz, fz=True), t))
        off.append(max(ncc(square(j, cx, cz), t) for j in (k - 1, k + 1) if 0 <= j < n))
    q['like_min'] = round(min(like), 3); q['like_med'] = round(float(np.median(like)), 3)
    q['like_mirror_lr'] = round(float(np.median(lr)), 3); q['like_mirror_ap'] = round(float(np.median(ap)), 3); q['like_level_off'] = round(float(np.median(off)), 3)
    if q['like_med'] < 0.95 or q['like_min'] < 0.90: bad.append('cut-outs do not match (median %.3f, lowest %.3f)' % (q['like_med'], q['like_min']))
    if q['like_med'] - q['like_mirror_lr'] < 0.15: bad.append('left and right not confirmed (as it lies %.3f, mirrored %.3f)' % (q['like_med'], q['like_mirror_lr']))
    if q['like_med'] - q['like_mirror_ap'] < 0.15: bad.append('front and back not confirmed (as it lies %.3f, mirrored %.3f)' % (q['like_med'], q['like_mirror_ap']))
    if q['like_med'] <= q['like_level_off']: bad.append('the level is not confirmed (as it lies %.3f, one level off %.3f)' % (q['like_med'], q['like_level_off']))
    # 2. the app's airway outline: is it full of air, and does the airway divide where the app says it does
    S = 4; air_in = []; first_two_app = None; first_two_ct = None; edge = int(np.ceil(6.0 / mm))
    for k in range(n):
        polys = [p for p in sl['c'][k] if len(p) >= 6]
        if not polys: continue
        fx = [(sl['X'][k] + np.array(p[0::2]) / 10.0 - X0) / mm for p in polys]; fy = [(Z0 - (sl['Z'][k] - np.array(p[1::2]) / 10.0)) / mm for p in polys]
        a0 = max(0, int(np.floor(min(v.min() for v in fx))) - edge); a1 = min(W, int(np.ceil(max(v.max() for v in fx))) + edge)
        b0 = max(0, int(np.floor(min(v.min() for v in fy))) - edge); b1 = min(H, int(np.ceil(max(v.max() for v in fy))) + edge)
        if a1 - a0 < 4 or b1 - b0 < 4: continue
        # only the part of the slice around the airway, at four times the size, laid out as cv2.resize lays it out
        up = cv2.resize(hu[k, b0:b1, a0:a1], ((a1 - a0) * S, (b1 - b0) * S), interpolation=cv2.INTER_LINEAR)
        pts = [np.stack([(x - a0) * S, (y - b0) * S], 1).round().astype(np.int32) for x, y in zip(fx, fy)]
        m = np.zeros(up.shape, np.uint8); cv2.fillPoly(m, pts, 1)
        er = cv2.erode(m, np.ones((3, 3), np.uint8))                       # a quarter-pixel in from the line
        if er.sum() > 20: air_in.append(float((up[er > 0] < -400).mean()))
        if len(pts) >= 2:
            if first_two_app is None: first_two_app = k
            # are the two outlines' air spaces joined, or parted by the carina
            dil = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * int(round(1.2 / mm * S)) + 1,) * 2))
            nl, lab = cv2.connectedComponents(((up < -500) & (dil > 0)).astype(np.uint8))
            ids = set()
            for p in pts[:2]:
                c = p.mean(0).round().astype(int); v = lab[np.clip(c[1], 0, up.shape[0] - 1), np.clip(c[0], 0, up.shape[1] - 1)]
                if v: ids.add(int(v))
            if len(ids) >= 2 and first_two_ct is None: first_two_ct = k
    q['air_in_outline'] = round(float(np.median(air_in)), 3) if air_in else None; q['air_in_outline_min'] = round(min(air_in), 3) if air_in else None
    if not air_in or q['air_in_outline'] < 0.85: bad.append('the airway outline is not on air (%s)' % q['air_in_outline'])
    q['two_bronchi_app_Y'] = sl['Y'][first_two_app] if first_two_app is not None else None
    q['two_bronchi_ct_Y'] = sl['Y'][first_two_ct] if first_two_ct is not None else None
    # 3. the experts' organ outlines (already in the app's frame). Lungs: the air inside the child should be where the experts drew the lungs.
    #    Small children's lungs are denser than adults' (down to a quarter air in these scans), so "air" here is anything under -200 HU.
    if chest is not None:
        C, Lb = chest; o, dd = C['o'], C['d']; nx, ny, nz = C['n']
        px = (np.arange(W) + 0.5) * mm + X0; pz = Z0 - (np.arange(H) + 0.5) * mm
        fi = (px - o[0]) / dd[0]; fj = (o[2] - pz) / dd[2]
        ii = np.clip(np.round(fi).astype(int), 0, nx - 1); jj = np.clip(np.round(fj).astype(int), 0, ny - 1)
        ok = ((fj > -0.5) & (fj < ny - 0.5))[:, None] & ((fi > -0.5) & (fi < nx - 0.5))[None, :]
        dice = lambda a, b: 2.0 * float((a & b).sum()) / max(1, int(a.sum()) + int(b.sum()))
        ke = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * int(round(3.0 / mm)) + 1,) * 2)
        ds, rcol, lcol, sp_row, aw_row = [], [], [], [], []
        for k in range(n):
            kk = int(round((o[1] - sl['Y'][k]) / dd[1]))
            if kk < 0 or kk >= nz: continue
            L = np.where(ok, Lb[kk][jj][:, ii], 0)
            lung = (L == 6) | (L == 7)
            if lung.sum() < 400: continue
            inner = cv2.erode(mask[k].astype(np.uint8), ke).astype(bool) & ok          # 3 mm in from the skin
            ds.append(dice(lung, (hu[k] < -200) & inner))
            if (L == 6).sum() > 100 and (L == 7).sum() > 100: rcol.append(np.where(L == 6)[1].mean()); lcol.append(np.where(L == 7)[1].mean())
            if (L == 10).sum() > 6: sp_row.append(np.where(L == 10)[0].mean()); aw_row.append((Z0 - sl['Z'][k]) / mm)
        if ds:
            q['lung_dice'] = round(float(np.median(ds)), 3); q['lung_levels'] = len(ds)
            if q['lung_dice'] < 0.65: bad.append('the lung outlines are not on the lungs (%.2f)' % q['lung_dice'])
        if rcol:
            q['right_lung_on_left'] = bool(np.median(np.array(lcol) - np.array(rcol)) > 0)
            if not q['right_lung_on_left']: bad.append('the right lung is not on the viewer\'s left')
        if sp_row:
            q['oesophagus_behind_airway'] = bool(np.median(np.array(sp_row) - np.array(aw_row)) > 0)
            if not q['oesophagus_behind_airway']: bad.append('the oesophagus is not behind the airway')
    return q, bad

def airway_masks(rec, d, shape):
    """The app's airway trace at each level as a mask on the slices' pixels, grown by 3 mm."""
    sl = d['sl']; H, W = shape; mm, X0, Z0 = rec['mm'], rec['X0'], rec['Z0']; n = len(sl['Y']); out = np.zeros((n, H, W), bool)
    r = max(1, int(round(3.0 / mm))); k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    for i in range(n):
        pts = [np.stack([(sl['X'][i] + np.array(p[0::2]) / 10.0 - X0) / mm, (Z0 - (sl['Z'][i] - np.array(p[1::2]) / 10.0)) / mm], 1).round().astype(np.int32) for p in sl['c'][i] if len(p) >= 6]
        if not pts: continue
        m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, pts, 1); out[i] = cv2.dilate(m, k).astype(bool)
    return out

def prep_child(rec, lv, Ys=None, chest=None, info=None, air=None):
    """The child's slices in HU, the mask of the child, the frame (the trunk and 4 mm) the pictures are cut to, and the pictures' grey.
    Ys are the levels' heights and chest the experts' outlines (C, labels), when the app has them for this child."""
    hu = ctlib.to_hu(lv, rec.get('tone')); n, H, W = hu.shape; mm = rec['mm']
    wide = inner = have = lungs = None
    if chest is not None and Ys is not None:
        wide, inner, have, has_body, lungs = experts.experts_body(chest[0], chest[1], rec, Ys, (H, W))
        if not has_body: wide = inner = have = lungs = None
    mask, trunk = ctlib.body_mask(hu, mm, wide, inner, have, info, lungs, air)
    ys = np.where(trunk.any((0, 2)))[0]; xs = np.where(trunk.any((0, 1)))[0]; pad = int(round(4.0 / mm))
    box = (max(0, ys.min() - pad), min(H, ys.max() + 1 + pad), max(0, xs.min() - pad), min(W, xs.max() + 1 + pad))
    g = grey(hu); g[~mask] = 0
    return hu, mask, box, g

def render(rec, g, box, cell):
    """The finished sheet at one size. Returns (sheet as uint8, index entry)."""
    n = g.shape[0]; mm = rec['mm']; y0, y1, x0, x1 = box
    cw = min(cell, x1 - x0); ch = int(round(cw * (y1 - y0) / (x1 - x0)))
    rows = -(-n // COLS); sheet = np.zeros((rows * ch, COLS * cw), np.uint8)
    for k in range(n):
        c = cv2.resize(g[k, y0:y1, x0:x1], (cw, ch), interpolation=cv2.INTER_AREA)
        sheet[(k // COLS) * ch:(k // COLS + 1) * ch, (k % COLS) * cw:(k % COLS + 1) * cw] = np.clip(c + 0.5, 0, 255).astype(np.uint8)
    entry = [int(cw), int(ch), COLS, round(float(rec['X0'] + x0 * mm), 2), round(float(rec['Z0'] - y0 * mm), 2), round(float((x1 - x0) * mm / cw), 4)]
    return sheet, entry

def webp_bytes(sheet, quality):
    ok, enc = cv2.imencode('.webp', sheet, [cv2.IMWRITE_WEBP_QUALITY, quality]); assert ok
    return enc.tobytes()

_chest_cache = {}
def chest_for(cid, kid):
    if not kid.get('c') or len(kid['c']) < 11: return None
    n = kid['c'][10]
    if n not in _chest_cache: _chest_cache.clear(); _chest_cache[n] = appdata.chest_file(n)
    C = _chest_cache[n].get(cid)
    return (C, appdata.chest_labels(C)) if C else None

def scan_bundle(path):
    """Where each child's record starts in the file: [(id, offset)], without unpacking the pictures."""
    out = []
    with open(path, 'rb') as f:
        assert f.read(8) == ctlib.MAGIC, 'not a pull_ct.js file'
        while True:
            at = f.tell(); h = f.read(4)
            if len(h) < 4: break
            rec = json.loads(f.read(struct.unpack('<I', h)[0]).decode('utf-8')); n = struct.unpack('<I', f.read(4))[0]; f.seek(n, 1)
            out.append((rec['id'], at))
    return out

def read_at(path, at):
    with open(path, 'rb') as f:
        f.seek(at); rec = json.loads(f.read(struct.unpack('<I', f.read(4))[0]).decode('utf-8')); n = struct.unpack('<I', f.read(4))[0]
        return rec, (cv2.imdecode(np.frombuffer(f.read(n), np.uint8), cv2.IMREAD_GRAYSCALE) if n else None)

KIDS = {}
def one_child(job):
    """Checks and packs one child. Returns (id, index entries by size, measurements, failures, a line for the log)."""
    src, app, out, at, sizes = job
    appdata.APP = app; cv2.setNumThreads(1)
    if not KIDS: KIDS.update({k['id']: k for k in appdata.kids()})
    rec, sheet = read_at(src, at); cid = rec['id']
    kid = KIDS.get(cid)
    if kid is None: return cid, None, None, ['not one of the app\'s children'], 'LEFT OUT %s: not one of the app\'s children' % cid
    if rec.get('status') != 'ok' or sheet is None: return cid, None, None, ['the fetch failed: ' + str(rec.get('reason') or rec.get('status'))], 'LEFT OUT %s: the fetch failed' % cid
    d = appdata.airway(cid); bad = []
    sex = 'F' if kid['who'].startswith('Girl') else 'M'
    if rec.get('sex') != sex or int(str(rec.get('age') or '0')[:3]) != kid['age']: bad.append('sex or age differ: app %s, scan %s %s' % (kid['who'], rec.get('sex'), rec.get('age')))
    if rec['levels'] != len(d['sl']['Y']): bad.append('level count differs')
    if not all(rec.get('cover', [1])): bad.append('levels beyond the scan')
    lv = ctlib.levels_of(rec, sheet)
    chest = chest_for(cid, kid)
    minfo = {}
    hu, mask, box, g = prep_child(rec, lv, d['sl']['Y'], chest, minfo, airway_masks(rec, d, lv.shape[1:]))
    q, b2 = check_child(rec, hu, d, app_tiles(cid, d), chest, mask); bad += b2; q['mask'] = minfo
    y0, y1, x0, x1 = box; mm = rec['mm']
    q.update(frame_mm=[round((x1 - x0) * mm, 1), round((y1 - y0) * mm, 1)], source_px=[int(x1 - x0), int(y1 - y0)], removed_share=round(float(1 - mask.mean()), 3),
             dense_outside=round(float(((hu > -350) & ~mask).mean()), 4), levels=int(rec['levels']))
    q['fetch_like_med'] = rec.get('nccMed'); q['fetch_like_min'] = rec.get('nccMin')
    q['scan'] = dict(dz=rec.get('dzScan'), thick=rec.get('thick'), pos=rec.get('pos'), ps=rec.get('ps'), kernel=rec.get('kernel'), contrast=rec.get('contrast'), maker=rec.get('maker'))
    if bad: return cid, None, q, bad, 'LEFT OUT %s %s: %s' % (cid, kid['who'], '; '.join(bad))
    entries = {}; kbs = {}
    for name, cell, quality in sizes:
        sh, entry = render(rec, g, box, cell); b = webp_bytes(sh, quality)
        folder = os.path.join(out, 'ct') if name == 'main' else os.path.join(out, name, 'ct')
        open(os.path.join(folder, cid + '.webp'), 'wb').write(b); entries[name] = entry; kbs[name] = len(b)
    q['bytes'] = kbs
    line = '%s %-15s %2d levels %dx%d %4d KB | like %.3f/%.3f mirrored %.2f %.2f level off %.3f | air %.2f lungs %s' % (cid, kid['who'], rec['levels'], entries['main'][0], entries['main'][1], round(kbs['main'] / 1024), q['like_med'], q['like_min'], q['like_mirror_lr'], q['like_mirror_ap'], q['like_level_off'], q['air_in_outline'], q.get('lung_dice'))
    return cid, entries, q, [], line

def main():
    a = sys.argv[1:]; src, app, out = a[0], a[1], a[2]
    cell = int(a[a.index('--cell') + 1]) if '--cell' in a else 320; quality = int(a[a.index('--quality') + 1]) if '--quality' in a else 82
    only = set(a[a.index('--only') + 1].split(',')) if '--only' in a else None; jobs = int(a[a.index('--jobs') + 1]) if '--jobs' in a else 2
    sizes = [('main', cell, quality)]
    if '--also' in a:
        for s in a[a.index('--also') + 1].split(','):
            c, qq = s.split(':'); sizes.append(('also-%s-%s' % (c, qq), int(c), int(qq)))
    appdata.APP = app
    for name, _, _ in sizes: os.makedirs(os.path.join(out, 'ct') if name == 'main' else os.path.join(out, name, 'ct'), exist_ok=True)
    todo = [(src, app, out, at, sizes) for cid, at in scan_bundle(src) if not only or cid in only]
    index = {name: {} for name, _, _ in sizes}; qc = {}; left = {}; total = {name: 0 for name, _, _ in sizes}
    from multiprocessing import Pool
    with Pool(jobs) as pool:
        for cid, entries, q, bad, line in pool.imap(one_child, todo, chunksize=2):
            if q is not None: qc[cid] = q
            if line: print(line, flush=True)
            if bad: left[cid] = bad; continue
            for name in entries: index[name][cid] = entries[name]; total[name] += q['bytes'][name]
    for name, c, qq in sizes:
        folder = out if name == 'main' else os.path.join(out, name)
        json.dump(index[name], open(os.path.join(folder, 'ct-index.json'), 'w'), separators=(',', ':'))
        print('%s: cell %d quality %d: %d children, %.1f MB' % (name, c, qq, len(index[name]), total[name] / 1e6))
    json.dump(dict(packed=len(index['main']), left_out=left, total_mb=round(total['main'] / 1e6, 1), cell=cell, quality=quality, grey=[GX, GY], children=qc), open(os.path.join(out, 'qc.json'), 'w'), indent=1)
    print('packed %d children, %.1f MB; left out %d' % (len(index['main']), total['main'] / 1e6, len(left)))

if __name__ == '__main__':
    main()
