# Readers for the app's own data files (childrens-airways/data): one child's airway file, and the shared chest label files.
import json, re, os, base64, io
import numpy as np

APP = 'childrens-airways'      # the app's folder; the scripts set it from their arguments

def kids():
    s = open(os.path.join(APP, 'index.html'), encoding='utf-8').read()
    a = s.index('var KIDS=') + 9
    return json.JSONDecoder().raw_decode(s, a)[0]

def airway(cid):
    s = open(os.path.join(APP, 'data', cid + '.js'), encoding='utf-8').read()
    a = s.index('=', s.index('window.AIRWAY["')) + 1
    return json.loads(s[a:].rstrip().rstrip(';'))

def chest_file(n):
    s = open(os.path.join(APP, 'data', 'chest%02d.js' % n), encoding='utf-8').read()
    out = {}
    for m in re.finditer(r'window\.CHESTP\["([0-9A-F]{8})"\]=(\{.*?\});\s*(?=window\.CHESTP\[|$)', s, re.S):
        out[m.group(1)] = json.loads(m.group(2))
    return out

def chest_labels(C):
    """The labelled slices as an array [nz, ny, nx] of structure ids (0 to 11)."""
    from PIL import Image
    nx, ny, nz = C['n']; cols = C['cols']
    im = np.array(Image.open(io.BytesIO(base64.b64decode(C['w']))).convert('RGB'))[:, :, 0]
    rows = -(-nz // cols)
    L = np.zeros((nz, ny, nx), np.uint8)
    for k in range(nz):
        r, c = divmod(k, cols)
        L[k] = (im[r * ny:(r + 1) * ny, c * nx:(c + 1) * nx].astype(np.int32) + 10) // 20
    return L
