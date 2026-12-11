// The existing modes, one picture each, at several screen sizes. Run before and after a change and compare.
//   node scenes.js <site root> <out folder> [page path] [sizes]
const H = require('./harness.js'), fs = require('fs'), path = require('path');
const root = process.argv[2], out = process.argv[3], pagePath = process.argv[4] || '/childrens-airways/', sizes = (process.argv[5] || 'phone,phoneSmall,phoneSide,ipad,laptop').split(',');
const key = async (page, k, n) => { for (let i = 0; i < (n || 1); i++) await page.keyboard.press(k); };
const state = page => page.evaluate(() => { const c = document.getElementById('gl'), r = id => { const e = document.getElementById(id); if (!e || e.hidden) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
  return { id: c.getAttribute('data-id'), k: c.getAttribute('data-k'), m: c.getAttribute('data-m'), sim: c.getAttribute('data-sim'), chest: c.getAttribute('data-chest'), label: c.getAttribute('aria-label'), hash: location.hash, who: document.getElementById('who').textContent,
    num: document.getElementById('dv').textContent + '|' + document.getElementById('ev').textContent, rects: { pill: r('pill'), info: r('info'), simb: r('simb'), tstb: r('tstb'), chb: r('chb'), loupe: r('loupe'), num: r('num'), bar: r('bar'), scp: r('scp') } }; });
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const srv = await H.serve(root), browser = await H.launch(), url = 'http://127.0.0.1:' + srv.port + pagePath, all = {}, errs = {};
  for (const size of sizes) {
    const shot = async (page, name) => { await H.settle(page); await page.screenshot({ path: path.join(out, size + '-' + name + '.png') }); all[size + '-' + name] = await state(page); };
    // 1. the opening screen, then the tool as it starts
    let o = await H.open(browser, url, size, { keepOpening: true }); let page = o.page;
    await shot(page, '01-opening'); await page.click('#ostart'); await page.waitForFunction(() => document.getElementById('open').hidden); await shot(page, '02-start');
    // 2. down the airway by keys, and turned
    await page.focus('#gl'); await key(page, 'ArrowDown', 6); await shot(page, '03-down6'); await key(page, 'ArrowRight', 2); await shot(page, '04-turned'); await key(page, 'Home'); await key(page, 'ArrowUp', 30); await shot(page, '05-top');
    // 3. a drag on the picture, up and down
    const vp = page.viewportSize(); await page.mouse.move(vp.width * 0.3, vp.height * 0.45); await page.mouse.down(); await page.mouse.move(vp.width * 0.3, vp.height * 0.62, { steps: 6 }); await page.mouse.up(); await shot(page, '06-dragged');
    // 4. the whole chest
    if (await page.isVisible('#chb')) { await page.click('#chb'); await page.waitForFunction(() => { const d = JSON.parse(document.getElementById('gl').getAttribute('data-chest') || '{}'); return d.on && d.st === 'ready' && d.left === 0; }, null, { timeout: 60000 }); await H.settle(page, 500); await shot(page, '07-chest'); await page.click('#chb'); await H.settle(page, 300); }
    // 5. each simulation
    await page.click('#simb'); await shot(page, '08-sim-sgs');
    for (const [tab, nm] of [['#tms', 'mass'], ['#tfi', 'fist'], ['#tva', 'vasc']]) { await page.click(tab); await H.settle(page, 700); await shot(page, '09-sim-' + nm); }
    await page.click('#bx'); await shot(page, '10-sim-closed');
    // 6. a test
    await page.click('#tstb'); await H.settle(page, 400); all[size + '-11-test'] = { rects: (await state(page)).rects }; await page.click('#bx'); await H.settle(page, 300);
    // 7. the sheets
    await page.click('#info'); await shot(page, '12-about'); await page.click('#about .x'); await page.click('#who'); await shot(page, '13-list'); await page.click('#list .x');
    // 8. the next child and a later one
    await page.click('#next'); await page.waitForFunction(() => !document.body.classList.contains('loading')); await shot(page, '14-next');
    errs[size] = o.errs.slice(); await o.ctx.close();
    // 9. a linked case
    o = await H.open(browser, url + '#99382942-mass-1-60', size); await H.settle(o.page, 900); page = o.page; await shot(page, '15-link-mass'); errs[size] = errs[size].concat(o.errs); await o.ctx.close();
    console.log(size, 'done', errs[size].length ? 'ERRORS ' + JSON.stringify(errs[size]) : 'no page errors');
  }
  fs.writeFileSync(path.join(out, 'states.json'), JSON.stringify(all, null, 1)); fs.writeFileSync(path.join(out, 'errors.json'), JSON.stringify(errs, null, 1));
  await browser.close(); await srv.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
