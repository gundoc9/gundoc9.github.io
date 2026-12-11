#!/usr/bin/env python3
# remove_back_link.py: takes the link back to ganeshsivasankara.com out of an app's page.
#
#   python3 remove_back_link.py <page.html> <page to write>
#
# The link ("‹ ganeshsivasankara.com", opening My work) was put on every app on 9 December 2026: one <style> block that begins with
# the comment "The way back to the author's site", and one <div class="gsback"> wherever the link shows. This removes both and
# nothing else. It stops, writing nothing, if the page does not hold them in that form or if anything of the link is left over.
import sys, re

src, dst = sys.argv[1], sys.argv[2]
s = open(src, encoding='utf-8').read()
before = len(s)

# the style block, with the blank line that led into it
style = re.compile(r"\n?<style>\s*/\* The way back to the author's site(?:(?!</style>).)*</style>\n", re.S)
found = style.findall(s)
assert len(found) == 1, 'style block: found %d times, wanted 1' % len(found)
assert all('gsback' in line or not line.strip() or line.strip().startswith(('/*', '<style>', '</style>')) or line.strip().endswith('*/') or 'It opens in the same tab' in line or 'link colour and type' in line
           for line in found[0].split('\n')), 'the style block holds rules for something else:\n' + found[0]
s = style.sub('\n' if found[0].startswith('\n') else '', s, count=1)

# the link itself, wherever it shows
link = re.compile(r'<div class="gsback"><a href="https://ganeshsivasankara\.com/work\.html"[^>]*>(?:(?!</a>).)*</a></div>\n?', re.S)
n = len(link.findall(s))
assert n >= 1, 'the link: not found'
s = link.sub('', s)

plain = re.sub(r'data:[^"\')]{200,}', '', s)
assert 'gsback' not in plain and 'Back to ganeshsivasankara.com' not in plain, 'something of the link is left in the page'
open(dst, 'w', encoding='utf-8').write(s)
print('link back to the site taken out: 1 style block, %d link%s, %d characters shorter' % (n, '' if n == 1 else 's', before - len(s)))
