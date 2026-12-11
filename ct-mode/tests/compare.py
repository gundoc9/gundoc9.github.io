# Compares two runs of scenes.js picture by picture. Prints, for each scene, how much of the picture changed and where.
import sys, os, json
import numpy as np
from PIL import Image
a, b = sys.argv[1], sys.argv[2]; tol = 6
names = sorted(f for f in os.listdir(a) if f.endswith('.png')); rows = []
sa = json.load(open(os.path.join(a, 'states.json'))); sb = json.load(open(os.path.join(b, 'states.json')))
for f in names:
    if not os.path.exists(os.path.join(b, f)): rows.append((f, 'MISSING', '')); continue
    A = np.asarray(Image.open(os.path.join(a, f)).convert('RGB')).astype(np.int16); B = np.asarray(Image.open(os.path.join(b, f)).convert('RGB')).astype(np.int16)
    if A.shape != B.shape: rows.append((f, 'SIZE', '%s %s' % (A.shape, B.shape))); continue
    d = (np.abs(A - B).max(2) > tol)
    if not d.any(): rows.append((f, 'same', '')); continue
    ys, xs = np.where(d); H, W = d.shape
    key = f[:-4]; dsf = W / (sb[key]['rects']['pill'][0] * 0 + 1)  # placeholder
    rows.append((f, '%.3f%%' % (100.0 * d.mean()), 'box x %d-%d y %d-%d of %dx%d' % (xs.min(), xs.max(), ys.min(), ys.max(), W, H)))
for r in rows: print('%-34s %-9s %s' % r)
# the states (levels, numbers, places of the controls)
diff = 0
for k in sa:
    if k not in sb: print('state missing', k); continue
    for kk in sa[k]:
        if kk == 'rects':
            for e in sa[k]['rects']:
                if sa[k]['rects'][e] != sb[k]['rects'].get(e): diff += 1; print('  place differs', k, e, sa[k]['rects'][e], sb[k]['rects'].get(e))
        elif sa[k][kk] != sb[k].get(kk): diff += 1; print('  state differs', k, kk, str(sa[k][kk])[:80], '|', str(sb[k].get(kk))[:80])
print('state differences:', diff)
