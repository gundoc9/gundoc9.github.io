#!/usr/bin/env python3
# make_preview.py: the page with the CT slice mode as a preview that stands beside the live app, not in its place.
#
#   python3 make_preview.py <index.html with the CT mode> <folder to write, e.g. site/childrens-airways-ct>
#
# The preview reads the live app's own data folder (../childrens-airways/data), so there is one copy of every child's files.
# It differs from the page that would go live in these ways only: where its files are read from, no offline copy (it stands
# outside the live app's folder, so the live app's offline worker never sees it), its own Home Screen name, and a line asking
# search engines not to list it.
import sys, os, json

src, out = sys.argv[1], sys.argv[2]
s = open(src, encoding='utf-8').read()
LIVE = '../childrens-airways/'

def rep(name, old, new, count=1):
    global s
    n = s.count(old)
    assert n == count, '%s: found %d times, wanted %d' % (name, n, count)
    s = s.replace(old, new)

rep('canonical', '<link rel="canonical" href="https://ganeshsivasankara.com/childrens-airways/">', '<meta name="robots" content="noindex,nofollow">')
rep('home screen name', '<meta name="apple-mobile-web-app-title" content="Airways 3D">', '<meta name="apple-mobile-web-app-title" content="Airways CT">')
rep('manifest', '<link rel="manifest" href="manifest.webmanifest">', '<link rel="manifest" href="manifest.webmanifest">')   # its own, written below
rep('icon', '<link rel="icon" type="image/png" sizes="192x192" href="icon-192.png">', '<link rel="icon" type="image/png" sizes="192x192" href="%sicon-192.png">' % LIVE)
rep('touch icon', '<link rel="apple-touch-icon" href="apple-touch-icon.png">', '<link rel="apple-touch-icon" href="%sapple-touch-icon.png">' % LIVE)
rep('table', '<a href="children-airways.csv" download>', '<a href="%schildren-airways.csv" download>' % LIVE)
rep('child data', 'sc.src="data/"+id+".js";', 'sc.src="%sdata/"+id+".js";' % LIVE)
rep('child picture', 'im.src="data/"+id+".webp";', 'im.src="%sdata/"+id+".webp";' % LIVE)
rep('cut picture', '''cut.style.backgroundImage='url("data/'+c.d.id+'.webp")';''', '''cut.style.backgroundImage='url("%sdata/'+c.d.id+'.webp")';''' % LIVE)
rep('chest data', 'sc.src="data/chest"+(g<10?"0":"")+g+".js";', 'sc.src="%sdata/chest"+(g<10?"0":"")+g+".js";' % LIVE)
rep('ct data', 'im.src="data/ct/"+id+".webp";', 'im.src="%sdata/ct/"+id+".webp";' % LIVE)
rep('film', 'src:"film/which-side-goes-down"', 'src:"%sfilm/which-side-goes-down"' % LIVE)
rep('offline worker', 'window.addEventListener("load",function(){navigator.serviceWorker.register("sw.js").catch(function(){});});', '{/* a preview: no offline copy */}')

os.makedirs(out, exist_ok=True)
open(os.path.join(out, 'index.html'), 'w', encoding='utf-8').write(s)
json.dump({"name": "Children's airways in 3D, CT preview", "short_name": "Airways CT", "start_url": "./", "scope": "./", "display": "standalone", "orientation": "any",
           "background_color": "#000000", "theme_color": "#000000",
           "icons": [{"src": LIVE + "icon-192.png", "sizes": "192x192", "type": "image/png"}, {"src": LIVE + "icon-512.png", "sizes": "512x512", "type": "image/png"}]},
          open(os.path.join(out, 'manifest.webmanifest'), 'w'), indent=1)
print('preview written to', out, len(s), 'characters')
