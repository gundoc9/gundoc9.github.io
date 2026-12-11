#!/usr/bin/env python3
# remove_child.py: takes one child out of the app folder of Children's airways in 3D.
#
#   python3 remove_child.py <app folder> <child id>
#
# Written for 176261A0 on 11 December 2026: that scan and 92891A2F are one scan, held twice by the archive at two sharpness
# settings (176261A0 is the bone one). The app keeps 92891A2F. This removes the child from the list in the page, puts the
# number of children right wherever the page, the Home Screen file and the table state it, deletes the child's own files and
# takes the child's half out of the chest file it shared. Every change must find its place exactly; nothing else is touched.
import sys, os, re, json

app, cid = sys.argv[1], sys.argv[2]
page = os.path.join(app, 'index.html')
s = open(page, encoding='utf-8').read()

# ---------------------------------------------------------------- the list of children
a = s.index('var KIDS=') + 9
kids, end = json.JSONDecoder().raw_decode(s, a)
assert json.dumps(kids, separators=(',', ':'), ensure_ascii=False) == s[a:end], 'the list of children does not survive a rewrite unchanged'
gone = [k for k in kids if k['id'] == cid]
assert len(gone) == 1, 'the child is in the list %d times' % len(gone)
group = gone[0]['c'][10]
left = [k for k in kids if k['id'] != cid]
n0, n1 = len(kids), len(left)
s = s[:a] + json.dumps(left, separators=(',', ':'), ensure_ascii=False) + s[end:]

# ---------------------------------------------------------------- the number of children, wherever it is stated
def rep(name, old, new, count):
    global s
    n = s.count(old)
    assert n == count, '%s: found %d times, wanted %d' % (name, n, count)
    s = s.replace(old, new)

rep('descriptions', 'The airways of %d children aged 1 to 16' % n0, 'The airways of %d children aged 1 to 16' % n1, 2)
rep('opening screen', 'The airways of <b>%d children</b> aged 1 to 16' % n0, 'The airways of <b>%d children</b> aged 1 to 16' % n1, 1)
rep('the table line', 'The measurements for all %d children are in' % n0, 'The measurements for all %d children are in' % n1, 1)
rep('the About line', '<p>%d children, one CT scan each.' % n0, '<p>%d children, one CT scan each.' % n1, 1)
plain = re.sub(r'data:[^"\')]{200,}', '', s)
assert not re.search(r'(?<![\d.])%d children' % n0, plain) and cid not in plain, 'the old number or the child is still in the page'
open(page, 'w', encoding='utf-8').write(s)

# ---------------------------------------------------------------- the Home Screen file
mf = os.path.join(app, 'manifest.webmanifest')
m = open(mf, encoding='utf-8').read()
assert m.count('The airways of %d children' % n0) == 1
open(mf, 'w', encoding='utf-8').write(m.replace('The airways of %d children' % n0, 'The airways of %d children' % n1))

# ---------------------------------------------------------------- the table
csvp = os.path.join(app, 'children-airways.csv')
rows = open(csvp, encoding='utf-8').read().split('\n')
hit = [r for r in rows if r.startswith(cid + ',')]
assert len(hit) == 1, 'the child is in the table %d times' % len(hit)
out = [r for r in rows if not r.startswith(cid + ',')]
assert len([r for r in out if r.strip()]) == n1 + 1, 'the table does not have one row for each child left'
open(csvp, 'w', encoding='utf-8').write('\n'.join(out))

# ---------------------------------------------------------------- the child's own files
removed = []
for rel in ('data/%s.js' % cid, 'data/%s.webp' % cid, 'data/ct/%s.webp' % cid):
    p = os.path.join(app, rel)
    if os.path.exists(p): os.remove(p); removed.append(rel)
assert 'data/%s.js' % cid in removed and 'data/%s.webp' % cid in removed, 'the child\'s own files were not there'

# ---------------------------------------------------------------- the chest file shared with a neighbour
cp = os.path.join(app, 'data', 'chest%02d.js' % group)
c = open(cp, encoding='utf-8').read()
parts = re.split(r'(?m)^(?=window\.CHESTP\[")', c)
head, stmts = parts[0], parts[1:]
mine = [t for t in stmts if t.startswith('window.CHESTP["%s"]=' % cid)]
others = [t for t in stmts if not t.startswith('window.CHESTP["%s"]=' % cid)]
assert len(mine) == 1 and len(others) >= 1 and head.strip() == 'window.CHESTP=window.CHESTP||{};', 'the chest file is not laid out as expected'
open(cp, 'w', encoding='utf-8').write(head + ''.join(others))

print('%s taken out: %d children left; files removed: %s; chest%02d.js from %d to %d bytes, still holding %s' % (
    cid, n1, ', '.join(removed), group, len(c), len(head + ''.join(others)), ', '.join(re.findall(r'CHESTP\["(\w+)"\]=', ''.join(others)))))
