# Contact sheets from the finished pictures, drawn as the page draws them: every child's slice at one level with the app's airway outline.
#   python3 sheets.py <app folder> <folder with ct/ and ct-index.json> <out prefix> <carina|top|bottom|N mm above carina> [cols=8] [rows=5] [thumb width=200]
import sys, os, json
import numpy as np, cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import appdata
app, src, pre, which = sys.argv[1:5]; cols = int(sys.argv[5]) if len(sys.argv) > 5 else 8; rows = int(sys.argv[6]) if len(sys.argv) > 6 else 5; tw = int(sys.argv[7]) if len(sys.argv) > 7 else 200
appdata.APP = app; kids = appdata.kids(); index = json.load(open(os.path.join(src, 'ct-index.json')))
order = [k for k in kids if k['id'] in index]; order.sort(key=lambda k: (k['age'], k['id']))
thumbs = []
for kid in order:
    cid = kid['id']; cw, ch, gc, X0, Z0, mmpp = index[cid]; d = appdata.airway(cid); sl = d['sl']; n = len(sl['Y'])
    sheet = cv2.imread(os.path.join(src, 'ct', cid + '.webp'), cv2.IMREAD_GRAYSCALE)
    if which == 'carina': k = int(np.argmin(np.abs(np.array(sl['Y']))))
    elif which == 'top': k = 0
    elif which == 'bottom': k = n - 1
    else: k = int(np.argmin(np.abs(np.array(sl['Y']) - float(which))))
    im = sheet[(k // gc) * ch:(k // gc + 1) * ch, (k % gc) * cw:(k % gc + 1) * cw]
    S = 3; big = cv2.cvtColor(cv2.resize(im, (cw * S, ch * S), interpolation=cv2.INTER_LINEAR), cv2.COLOR_GRAY2BGR)
    for p in sl['c'][k]:
        if len(p) < 6: continue
        pts = np.stack([((sl['X'][k] + np.array(p[0::2]) / 10.0 - X0) / mmpp) * S, ((Z0 - (sl['Z'][k] - np.array(p[1::2]) / 10.0)) / mmpp) * S], 1).round().astype(np.int32)
        cv2.polylines(big, [pts], True, (255, 224, 143), 2, cv2.LINE_AA)
    th = int(round(tw * ch / cw)); t = cv2.resize(big, (tw, th), interpolation=cv2.INTER_AREA)
    cell = np.zeros((int(tw * 0.86) + 16, tw, 3), np.uint8); hh = min(th, cell.shape[0] - 16); cell[16:16 + hh] = t[:hh]
    cv2.putText(cell, '%s %dy %s %+d' % (cid, kid['age'], 'F' if kid['who'].startswith('Girl') else 'M', round(sl['Y'][k])), (2, 11), cv2.FONT_HERSHEY_SIMPLEX, 0.36, (255, 255, 255), 1, cv2.LINE_AA)
    thumbs.append(cell)
per = cols * rows; out = []
for s in range(0, len(thumbs), per):
    part = thumbs[s:s + per]; part += [np.zeros_like(thumbs[0])] * (per - len(part))
    img = np.vstack([np.hstack(part[r * cols:(r + 1) * cols]) for r in range(rows)])
    name = '%s-%s-%d.png' % (pre, which, s // per + 1); cv2.imwrite(name, img); out.append(name)
print(len(order), 'children', out)
