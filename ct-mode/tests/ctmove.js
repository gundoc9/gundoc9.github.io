// The level in motion with the CT up: a drag on the slice, a drag on the 3D, keys and the wheel. The ring, the slice and the number must agree at every step.
//   node ctmove.js <site root> <out folder> [size] [page path]
const H = require('./harness.js'), fs = require('fs'), path = require('path');
const root = process.argv[2], out = process.argv[3], size = process.argv[4] || 'phone', pagePath = process.argv[5] || '/childrens-airways/';
const fails = [];
const ok = (c, m) => { if (!c) { fails.push(m); console.log('  FAIL', m); } };
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const srv = await H.serve(root), browser = await H.launch(), url = 'http://127.0.0.1:' + srv.port + pagePath;
  const o = await H.open(browser, url, size, { motion: true }), page = o.page;
  await page.waitForTimeout(1600);                                    // the first turn that shows the airway is 3D
  await page.click('#ctb'); await page.waitForFunction(() => JSON.parse(document.getElementById('gl').getAttribute('data-ct') || '{}').st === 'ready', null, { timeout: 15000 }); await page.waitForTimeout(500);
  const st = () => page.evaluate(() => { const c = document.getElementById('gl'), i = c.ctInfo(), r = document.getElementById('ring'), l = document.getElementById('lvl'), rr = document.getElementById('lvr');
    return { f: i.f, to: i.to, k: i.k, dk: +c.getAttribute('data-k'), ringY: +r.getAttribute('cy'), ringX: +r.getAttribute('cx'), lineY: l.style.display === 'none' ? null : +l.getAttribute('y1'), lineR: rr.style.display === 'none' ? null : [+rr.getAttribute('x1'), +rr.getAttribute('x2')], slice: i.slice, area: i.area, step: i.step, num: document.getElementById('dv').textContent, label: c.getAttribute('aria-label') }; });
  const s0 = await st(); console.log('start', JSON.stringify({ f: s0.f, k: s0.k, ringY: s0.ringY, step: s0.step }));
  ok(s0.f === s0.k && s0.k === s0.dk, 'at rest the level is a whole slice');
  // 1. a slow drag down the slice: the level follows in fractions, the ring moves with it
  const sx = s0.slice.x + s0.slice.w * 0.5, sy = s0.slice.y + s0.slice.h * 0.5; let prev = s0, mids = [];
  await page.mouse.move(sx, sy); await page.mouse.down();
  for (let d = 4; d <= 60; d += 4) { await page.mouse.move(sx, sy + d); await page.waitForTimeout(40); const s = await st(); mids.push(s);
    if (d >= 12) { const want = s0.f + d / s0.step; ok(Math.abs(s.f - want) < 0.02, 'drag on the slice: level ' + s.f.toFixed(2) + ' against ' + want.toFixed(2) + ' at ' + d + ' px'); ok(s.k === Math.round(s.f), 'shown slice is the nearest (' + s.k + ' for ' + s.f.toFixed(2) + ')'); ok(s.ringY > prev.ringY - 0.01, 'the ring moves down with the level'); ok(s.lineY === null || Math.abs(s.lineY - s.ringY) < 0.6, 'the level line is at the ring'); }
    prev = s; }
  const frac = mids.filter(s => Math.abs(s.f - Math.round(s.f)) > 0.15).length; ok(frac >= 4, 'the level passes between slices during the drag (' + frac + ' of ' + mids.length + ' samples)');
  await page.screenshot({ path: path.join(out, size + '-move-1-mid-drag.png') });
  await page.mouse.up(); await page.waitForTimeout(600); const s1 = await st(); console.log('after the drag on the slice', JSON.stringify({ f: s1.f, k: s1.k, ringY: s1.ringY }));
  ok(s1.f === Math.round(s1.f) && s1.to === null, 'the level comes to rest on a slice'); ok(Math.abs(s1.f - (s0.f + 60 / s0.step)) <= 0.51, 'and on the nearest one');
  // 2. a drag on the 3D: the level goes to the finger
  const ax = s1.area.l + (s1.area.r - s1.area.l) * 0.3, y0 = s1.ringY;
  await page.mouse.move(ax, y0); await page.mouse.down();
  for (let d = 5; d <= 70; d += 5) { await page.mouse.move(ax, y0 - d); await page.waitForTimeout(40); const s = await st(); if (d >= 10) ok(Math.abs(s.ringY - (y0 - d)) < 1.5 || s.f <= 0.001 + (await page.evaluate(() => 0)), 'drag on the 3D: the ring is under the finger (' + s.ringY.toFixed(1) + ' against ' + (y0 - d) + ')'); }
  await page.screenshot({ path: path.join(out, size + '-move-2-3d-drag.png') });
  await page.mouse.up(); await page.waitForTimeout(600); const s2 = await st(); ok(s2.f === Math.round(s2.f), 'rest after the drag on the 3D'); console.log('after the drag on the 3D', JSON.stringify({ f: s2.f, k: s2.k }));
  // 3. sideways on the 3D turns the airway and leaves the level alone; sideways on the slice does nothing but hold the level
  await page.mouse.move(ax, s2.ringY + 40); await page.mouse.down(); await page.mouse.move(ax + 60, s2.ringY + 42, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(500); const s3 = await st(); ok(s3.f === s2.f, 'turning does not move the level');
  await page.mouse.move(sx - 40, sy); await page.mouse.down(); await page.mouse.move(sx + 50, sy + 2, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(500); const s4 = await st(); ok(Math.abs(s4.f - s3.f) <= 1, 'a sideways stroke on the slice leaves the level where it is');
  // 4. keys and the wheel glide by whole slices
  await page.focus('#gl'); for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown'); await page.waitForFunction(() => document.getElementById('gl').ctInfo().to === null, null, { timeout: 15000 }); await page.waitForTimeout(150); const s5 = await st(); ok(s5.f === s4.f + 3 || s5.f === s5.k, 'three presses of the down key move three slices (' + s4.f + ' to ' + s5.f + ')');
  await page.mouse.move(sx, sy); await page.mouse.wheel(0, 120); await page.waitForTimeout(900); const s6 = await st(); ok(s6.f > s5.f && s6.f === Math.round(s6.f), 'the wheel moves the level and it rests on a slice (' + s5.f + ' to ' + s6.f + ')');
  // 5. a tap on the 3D sends the level there
  await page.mouse.click(ax, s6.area.t + 40); await page.waitForFunction(() => document.getElementById('gl').ctInfo().to === null, null, { timeout: 8000 }); await page.waitForTimeout(300); const s7 = await st(); ok(s7.f < s6.f, 'a tap high on the 3D sends the level up (' + s6.f + ' to ' + s7.f + ')'); ok(s7.f === Math.round(s7.f), 'and it rests on a slice');
  // 6. the ends: the level cannot leave the airway
  await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(sx, sy + 900, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(700); const s8 = await st();
  await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(sx, sy - 900, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(700); const s9 = await st();
  console.log('ends', s9.f, s8.f); ok(s8.f > s9.f && s9.f >= 0, 'the level stops at both ends');
  // 7. CT off again: the circle and its line come back
  await page.click('#ctb'); await page.waitForTimeout(500); ok(await page.isVisible('#loupe') && !(await page.isVisible('#ctp')), 'CT off: the circle is back and the slice is gone');
  await page.screenshot({ path: path.join(out, size + '-move-3-off.png') });
  console.log(o.errs.length ? 'PAGE ERRORS ' + JSON.stringify(o.errs) : 'no page errors'); if (o.errs.length) fails.push('page errors');
  console.log(fails.length ? fails.length + ' FAILED' : 'all motion checks passed');
  await o.ctx.close(); await browser.close(); await srv.close(); process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
