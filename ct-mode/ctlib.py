# Shared pieces for the CT slice mode's offline preparation: the travelling file's format, grey scales, the body mask.
import io, json, struct
import numpy as np
import cv2
from scipy import ndimage as ndi

MAGIC = b'KIDSCT06'

# ---------- the file pull_ct.js saves: a list of (JSON record, WebP sheet) ----------
def read_bundle(path):
    """Yields (record, sheet as a uint8 array or None) for each child in a file saved by pull_ct.js."""
    with open(path, 'rb') as f:
        assert f.read(8) == MAGIC, 'not a pull_ct.js file'
        while True:
            h = f.read(4)
            if len(h) < 4: return
            rec = json.loads(f.read(struct.unpack('<I', h)[0]).decode('utf-8'))
            n = struct.unpack('<I', f.read(4))[0]
            sheet = None
            if n:
                sheet = cv2.imdecode(np.frombuffer(f.read(n), np.uint8), cv2.IMREAD_GRAYSCALE)
            yield rec, sheet

def levels_of(rec, sheet):
    """The sheet cut into its levels: an array [levels, H, W] of the travelling grey."""
    W, H, n, gc = rec['W'], rec['H'], rec['levels'], rec['gcols']
    return np.stack([sheet[(k // gc) * H:(k // gc + 1) * H, (k % gc) * W:(k % gc + 1) * W] for k in range(n)])

# ---------- grey scales ----------
TX, TY = [-1024, -200, 300, 1200], [0, 110, 240, 255]        # the grey the slices travel in (pull_ct.js)
def to_hu(t, tone=None):
    tx, ty = tone if tone else (TX, TY)
    return np.interp(t.astype(np.float32), ty, tx).astype(np.float32)
def app_tone(hu):
    """The app's own grey for its CT pictures, measured from them: a straight ramp from -1000 HU (black) to +500 HU (white)."""
    return np.clip((hu + 1000.0) / 1500.0, 0, 1) * 255.0

# ---------- the child without the table ----------
def _disc(r):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))

def _no_crumbs(m, core):
    """Of the pieces of a level's mask, keep those that hold some of the child's core and are at least a hundredth of the largest
    piece: a speck of table or a sliver of an arm at the picture's edge goes."""
    nc, cl, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=8)
    if nc <= 2: return m
    area = st[:, cv2.CC_STAT_AREA].copy(); area[0] = 0
    good = [c for c in np.unique(cl[core]) if c > 0 and area[c] >= 0.01 * area.max()]
    return np.isin(cl, good)

def body_mask(hu, mm, wide=None, inner=None, have=None, info=None, lungs=None, airway=None):
    """For a stack [levels, H, W] in HU: True inside the child. The table, the mattress, sheets, tubing and anything else lying
    apart from the child are outside. Thin things are taken off first (they are what joins a child to the table), then every piece
    that is not part of the child is dropped, then the child's own edge is restored and the air inside it (lungs, airway) filled in.
    wide and inner, when given, are the experts' body outline on the same pixels (see experts.py) and have says which levels it
    covers. The outline says what is the child and what is not; the density says exactly where the skin is. At each level the
    distance between the two is measured where the skin is free (it differs from child to child, up to 2.5 mm), and whatever lies
    further out than that plus 1.5 mm goes: a table the back rests on, a ring or a hand on the chest. A space of air is filled in
    only where it is the child's: where the experts drew lung (lungs, their outlines grown by 3 mm), where the app traces the
    airway (airway), or where it lies at least 6 mm inside the child. A pocket between the back and a table's shell stays open,
    so the shell, like any thin thing still hanging on, is shaved off (things under 8 mm thick; behind the child, under 13 mm).
    Returns (mask, trunk): the trunk is the child's main piece, which the pictures are framed on. info, a dict, receives measurements."""
    n, H, W = hu.shape
    tissue = hu > -350
    r = max(2, int(round(1.6 / mm)))                                   # about 1.6 mm: thinner than skin and fat, thicker than a table's shell
    k = _disc(r)
    core = np.stack([cv2.morphologyEx(t.astype(np.uint8), cv2.MORPH_OPEN, k) for t in tissue]).astype(bool)
    lab, nl = ndi.label(core, structure=np.ones((3, 3, 3), bool))
    if nl == 0: return np.zeros_like(tissue), np.zeros_like(tissue)
    vol = np.bincount(lab.ravel(), minlength=nl + 1); vol[0] = 0
    big = int(np.argmax(vol))
    # the trunk, and any other piece of the child of some size (an arm lying beside the chest); a piece counts when it is at least a fiftieth of the trunk
    keep = np.zeros(nl + 1, bool); keep[vol >= 0.02 * vol[big]] = True; keep[0] = False
    kept = keep[lab]
    out = np.zeros_like(kept); offs = []; cuts = []
    k2 = _disc(r + 1); k3mm = _disc(max(1, int(round(3.0 / mm)))); ks = _disc(max(2, int(round(4.0 / mm)))); ks2 = _disc(max(3, int(round(6.5 / mm)))); kback = _disc(max(1, int(round(2.0 / mm)))); e3 = np.ones((3, 3), np.uint8)
    def skin(c, i):                                                    # a core, back out to the skin
        m = cv2.dilate(c.astype(np.uint8), k2).astype(bool) & (hu[i] > -500)
        return cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, k).astype(bool)
    use = [wide is not None and bool(have[i]) and bool(inner[i].any()) for i in range(n)]
    # first, level by level: how far outside the experts' outline the free skin lies (it differs from child to child), and so where the child may be
    allow = [None] * n; tight = [None] * n
    for i in range(n):
        if not use[i]: continue
        m = skin(kept[i], i)
        d_out = cv2.distanceTransform((~inner[i]).astype(np.uint8), cv2.DIST_L2, 5); d_in = cv2.distanceTransform(inner[i].astype(np.uint8), cv2.DIST_L2, 5)
        edge = m & ~cv2.erode(m.astype(np.uint8), e3).astype(bool)
        off = float(np.median((d_out - d_in)[edge])) if edge.any() else 0.0
        off = min(max(off, 0.0), 4.0 / mm); offs.append(off * mm)
        d_wide = cv2.distanceTransform((~wide[i]).astype(np.uint8), cv2.DIST_L2, 5)
        allow[i] = d_wide <= off + 1.5 / mm; tight[i] = d_wide <= off + 0.4 / mm
    # a piece apart from the trunk (an arm, the chin, or a hand, a bottle, a strap) is in or out as a whole, at every level alike:
    # in when most of it lies inside the experts' outline
    extra = np.zeros(nl + 1, bool)
    for p in np.where(keep)[0]:
        if p == big: continue
        tot = ins = 0
        for i in range(n):
            pm = lab[i] == p
            if not pm.any(): continue
            if not use[i]: tot += int(pm.sum()); ins += int(pm.sum()); continue
            tot += int(pm.sum()); ins += int((pm & allow[i]).sum())
        extra[p] = tot > 0 and ins >= 0.5 * tot
    pieces = extra[lab]; trunk0 = lab == big; dropped = int(keep.sum()) - 1 - int(extra.sum())
    for i in range(n):
        if not use[i]:
            m = ndi.binary_fill_holes(skin(kept[i], i)); out[i] = _no_crumbs(m, kept[i] & m); continue
        m = skin(trunk0[i], i)
        cut = m & ~allow[i]                                            # solid things beyond the skin
        m &= allow[i]; cuts.append(float(cut.sum()) * mm * mm)
        if cut.any():                                                  # where the cut runs through something solid, the skin is where the outline puts it
            m &= ~(cv2.dilate(cut.astype(np.uint8), k3mm).astype(bool) & ~tight[i])
        if pieces[i].any(): m |= skin(pieces[i], i)
        holes = ndi.binary_fill_holes(m) & ~m
        if holes.any():
            nh, hl = cv2.connectedComponents(holes.astype(np.uint8), connectivity=4)
            tot = np.bincount(hl.ravel(), minlength=nh); ins = np.bincount(hl[inner[i]].ravel(), minlength=nh)
            ok = (ins >= 0.5 * tot) & (np.arange(nh) > 0)
            if lungs is not None:
                deep = cv2.distanceTransform((m | holes).astype(np.uint8), cv2.DIST_L2, 5)        # how far inside the child, pixels
                least = ndi.minimum(deep, labels=hl, index=np.arange(nh)); least = np.asarray(least, float)
                mine = (np.bincount(hl[lungs[i]].ravel(), minlength=nh) >= 0.3 * tot) | (least * mm >= 6.0)
                if airway is not None: mine |= np.bincount(hl[airway[i]].ravel(), minlength=nh) > 0
                ok &= mine
            m |= np.isin(hl, np.where(ok)[0])
        solid = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, ks)                 # shave thin things still hanging on
        m &= cv2.dilate(solid, kback).astype(bool)
        rows = np.where(m.any(1))[0]
        if len(rows):                                                  # behind the child a table's double shell is thicker: shave deeper there
            cy = int(round(float(np.average(np.arange(H), weights=m.sum(1)))))
            solid2 = cv2.dilate(cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, ks2), kback).astype(bool)
            m[cy:] &= solid2[cy:]
        out[i] = _no_crumbs(m, (trunk0[i] | pieces[i]) & m)
    if info is not None: info['pieces_kept'] = int(extra.sum()); info['pieces_dropped'] = dropped
    if info is not None and offs:
        info['outline_inside_skin_mm'] = round(float(np.median(offs)), 2); info['outline_inside_skin_max_mm'] = round(float(np.max(offs)), 2)
        info['cut_cm2_max'] = round(float(np.max(cuts)) / 100.0, 2); info['cut_levels'] = int(sum(1 for c in cuts if c > 20.0))
    return out, (lab == big) & out
