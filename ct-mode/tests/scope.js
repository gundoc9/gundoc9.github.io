// The Scope view inside each simulation, one picture each. Run before and after a change and compare with compare.py.
//   node scope.js <site root> <out folder> [page path] [sizes]
const H = require('./harness.js'), fs = require('fs'), path = require('path');
const root = process.argv[2], out = process.argv[3], pagePath = process.argv[4] || '/childrens-airways/', sizes = (process.argv[5] || 'phone,ipad,laptop').split(',');
const key = async (page, k, n) => { for (let i = 0; i < (n || 1); i++) await page.keyboard.press(k); };
const state = page => page.evaluate(() => {
  const c = document.getElementById('gl'), r = id => { const e = document.getElementById(id); if (!e || e.hidden) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
  const s = document.getElementById('scp');
  return { id: c.getAttribute('data-id'), k: c.getAttribute('data-k'), sim: c.getAttribute('data-sim'), label: c.getAttribute('aria-label'), pressed: s.getAttribute('aria-pressed'), shown: !s.hidden, loupe: document.getElementById('loupe').className,
    rects: { pill: r('pill'), info: r('info'), simb: r('simb'), tstb: r('tstb'), chb: r('chb'), loupe: r('loupe'), num: r('num'), scp: r('scp') } };
});
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const srv = await H.serve(root), browser = await H.launch(), url = 'http://127.0.0.1:' + srv.port + pagePath, all = {}, errs = {};
  for (const size of sizes) {
    const shot = async (page, name) => { await H.settle(page); await page.screenshot({ path: path.join(out, size + '-' + name + '.png') }); all[size + '-' + name] = await state(page); };
    const o = await H.open(browser, url, size), page = o.page;
    await page.click('#simb'); await H.settle(page, 500);
    await page.waitForFunction(() => !document.getElementById('scp').hidden, null, { timeout: 15000 });
    await page.click('#scp'); await H.settle(page, 500); await shot(page, 's1-scope-sgs');
    await page.focus('#gl'); await key(page, 'ArrowDown', 5); await shot(page, 's2-scope-sgs-down5');
    for (const [tab, nm] of [['#tms', 'mass'], ['#tfi', 'fist'], ['#tva', 'vasc']]) { await page.click(tab); await H.settle(page, 800); await shot(page, 's3-scope-' + nm); }
    await page.focus('#gl'); await key(page, 'ArrowDown', 40); await shot(page, 's4-scope-vasc-foot');
    await page.click('#scp'); await H.settle(page, 300); await shot(page, 's5-scope-off');
    await page.click('#scp'); await H.settle(page, 300); await page.click('#bx'); await shot(page, 's6-sim-closed');
    errs[size] = o.errs.slice(); await o.ctx.close();
    console.log(size, 'done', errs[size].length ? 'ERRORS ' + JSON.stringify(errs[size]) : 'no page errors');
  }
  fs.writeFileSync(path.join(out, 'states.json'), JSON.stringify(all, null, 1)); fs.writeFileSync(path.join(out, 'errors.json'), JSON.stringify(errs, null, 1));
  await browser.close(); await srv.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
