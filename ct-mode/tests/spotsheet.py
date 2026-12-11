# Contact sheets of the on-page spot check: for each child, the page at the carina and the slice at five levels.
#   python3 spotsheet.py <folder written by spot.js> <out prefix> [children per sheet=3]
import sys, os, json
from PIL import Image, ImageDraw, ImageFont
src, out = sys.argv[1], sys.argv[2]; per = int(sys.argv[3]) if len(sys.argv) > 3 else 3
rep = json.load(open(os.path.join(src, 'spot.json')))
W, ROW, PAGE_W, GAP, TOP = 1480, 424, 232, 8, 16
try: font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 12)
except Exception: font = ImageFont.load_default()
def fit(im, w, h):
    s = min(w / im.width, h / im.height); return im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
sheets = [rep[i:i + per] for i in range(0, len(rep), per)]
for n, group in enumerate(sheets, 1):
    img = Image.new('RGB', (W, ROW * len(group) + GAP * (len(group) - 1)), (0, 0, 0)); d = ImageDraw.Draw(img)
    for r, c in enumerate(group):
        y0 = r * (ROW + GAP)
        if r: d.rectangle([0, y0 - GAP, W, y0 - 1], fill=(46, 46, 46))
        page = fit(Image.open(os.path.join(src, c['id'] + '-page-carina.png')).convert('RGB'), PAGE_W, ROW); img.paste(page, (0, y0))
        d.text((PAGE_W + 10, y0 + 1), '%s  %s  levels %d  shown at %s mm from the carina' % (c['id'], c['who'], c['levels'], c['shown']), fill=(255, 235, 80), font=font)
        sw = (W - PAGE_W - 10) // 5
        for j in range(5):
            s = fit(Image.open(os.path.join(src, '%s-slice%d.png' % (c['id'], j))).convert('RGB'), sw - 2, ROW - TOP - 2); img.paste(s, (PAGE_W + 10 + j * sw, y0 + TOP + 2))
    p = '%s-%d.png' % (out, n); img.save(p); print(p, img.size)
