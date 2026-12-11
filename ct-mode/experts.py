# The experts' body outline (from the app's chest label files) laid on a child's slices, for use in the mask.
import numpy as np, cv2
from scipy import ndimage as ndi

def experts_body(C, Lb, rec, Ys, shape, bridge_mm=50.0):
    """The experts' body outline on the slices' own pixels, level by level. Returns (wide, inner, have, has_body, lungs):
    inner  [n, H, W] bool: inside the outline as the app's files hold it, with the files' one-pixel slits and row gaps mended;
    wide   [n, H, W] bool: inner, plus the outline's convex hull over the back half (the files have wider gaps there, open to the outside);
    have   list of bool: does the experts' label cover this level;  has_body: does this child have a body outline at all;
    lungs  [n, H, W] bool: the experts' two lung outlines, grown by 3 mm.
    Neither is grown: how far the outline lies inside the true skin differs from child to child, and ctlib.body_mask measures it."""
    H, W = shape; mm, X0, Z0 = rec['mm'], rec['X0'], rec['Z0']; o, dd = C['o'], C['d']; nx, ny, nz = C['n']
    has_body = 'body' in C.get('st', {})
    px = (np.arange(W) + 0.5) * mm + X0; pz = Z0 - (np.arange(H) + 0.5) * mm
    mx = ((px - o[0]) / dd[0]).astype(np.float32)[None, :].repeat(H, 0); my = ((o[2] - pz) / dd[2]).astype(np.float32)[:, None].repeat(W, 1)
    k3 = np.ones((3, 3), np.uint8); kb = np.ones((1, 2 * int(round(bridge_mm / 2 / dd[0])) + 1), np.uint8)   # a row of bridge_mm
    wide = np.zeros((len(Ys), H, W), bool); inner = np.zeros((len(Ys), H, W), bool); lungs = np.zeros((len(Ys), H, W), bool); have = []
    r3 = max(1, int(round(3.0 / mm))); k3mm = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r3 + 1, 2 * r3 + 1))
    cache = {}
    for i, Y in enumerate(Ys):
        kk = int(round((o[1] - Y) / dd[1]))
        if not has_body or kk < 0 or kk >= nz: have.append(False); continue
        if kk not in cache:
            b = (Lb[kk] > 0).astype(np.uint8)
            b = cv2.morphologyEx(b, cv2.MORPH_CLOSE, k3)                       # the one-pixel slits
            pad = kb.shape[1]; b = cv2.copyMakeBorder(b, 0, 0, pad, pad, cv2.BORDER_CONSTANT, value=0)
            b = cv2.morphologyEx(b, cv2.MORPH_CLOSE, kb)[:, pad:-pad]             # along each row, gaps with body on both sides
            b = ndi.binary_fill_holes(b).astype(np.uint8)
            a = b.copy(); pts = cv2.findNonZero(b)
            if pts is not None and len(pts) > 50:
                pts = pts.reshape(-1, 2); hull = np.zeros_like(b); cv2.fillConvexPoly(hull, cv2.convexHull(pts).reshape(-1, 2), 1)
                cy = int(round(float(pts[:, 1].mean()))); hull[:cy] = 0; a = b | hull
            up = lambda v: cv2.remap(v.astype(np.float32), mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0) >= 0.5
            lg = ((Lb[kk] == 6) | (Lb[kk] == 7)).astype(np.uint8)
            cache = {kk: (up(a), up(b), cv2.dilate(up(lg).astype(np.uint8), k3mm).astype(bool))}
        wide[i], inner[i], lungs[i] = cache[kk]; have.append(True)
    return wide, inner, have, has_body, lungs
