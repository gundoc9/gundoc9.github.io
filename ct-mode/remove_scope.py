#!/usr/bin/env python3
# remove_scope.py: takes the Scope view out of the page of Children's airways in 3D.
#
#   python3 remove_scope.py <index.html> <index.html to write>
#
# Scope was a button at the foot of the circle, inside a simulation, that turned the circle into a drawn view down a fibrescope.
# This removes the button, its styles, its code and its section in the About sheet. Inside a simulation the circle then shows
# the simulated CT cut, as it did with Scope switched off. Nothing else in the page is touched.
# It works on the page with or without the CT mode. Every change must find its place exactly once, so a page that has moved on
# fails loudly instead of being patched in the wrong spot.
import sys, re

src, dst = sys.argv[1], sys.argv[2]
s = open(src, encoding='utf-8').read()
before = len(s)

def rep(name, old, new, count=1):
    global s
    n = s.count(old)
    assert n == count, '%s: found %d times, wanted %d' % (name, n, count)
    s = s.replace(old, new)

def cut(name, pattern, count, flags=0):
    global s
    s, n = re.subn(pattern, '', s, flags=flags)
    assert n == count, '%s: found %d times, wanted %d' % (name, n, count)

# ---------------------------------------------------------------- styles
cut('css of the circle in scope view', r'(?m)^#loupe\.scope[^\n]*\n', 3)
cut('css of the button', r'(?m)^#scp[^\n]*\n', 5)
rep('css opening screen', 'body.opening #scp,', '')

# ---------------------------------------------------------------- the button
cut('the button', r'(?m)^<button id="scp"[^\n]*</button>\n', 1)

# ---------------------------------------------------------------- its section in the About sheet
a = s.index('<h3>The view down a fibrescope</h3>'); assert s.count('<h3>The view down a fibrescope</h3>') == 1
b = s.index('<h3>', a + 10)
sec = s[a:b]
assert sec.count('<p>') == 2 and sec.count('</p>') == 2 and re.sub(r'<p>.*?</p>', '', sec, flags=re.S).strip() == '<h3>The view down a fibrescope</h3>', 'the About section is not as expected'
s = s[:a] + s[b:]

# ---------------------------------------------------------------- the code
a = s.index('/* SCOPE-PAGE-BEGIN */'); b = s.index('/* SCOPE-PAGE-END */') + len('/* SCOPE-PAGE-END */')
assert s.count('/* SCOPE-PAGE-BEGIN */') == 1 and s.count('/* SCOPE-PAGE-END */') == 1 and a < b
assert s[b] == '\n'
s = s[:a] + s[b + 1:]
rep('hook: 3D restored', 'lost=!glSetup();scopeReup();if(', 'lost=!glSetup();if(')
rep('hook: the circle placed', '  scopePlace(lcy);addrSoon();', '  addrSoon();')

# ---------------------------------------------------------------- nothing of it left
plain = re.sub(r'data:[^"\')]{200,}', '', s)          # the embedded fonts and pictures are not text
left = re.findall(r'\b(?:scope\w*|Scope\w*|SCOPE\w*|scp|sc(?:Arc|At|Cen|Ends|In|Inside|Look|Loops|Mul|Norm|Persp|Side|Track)|VSSC|VSSW|FSSC|VSQ|FSQ|SCU)\b|fibrescope|loupe\.scope', plain)
assert not left, 'still in the page: %s' % sorted(set(left))

open(dst, 'w', encoding='utf-8').write(s)
print('Scope taken out: %d characters shorter (%d to %d)' % (before - len(s), before, len(s)))
