// Spot check on the finished pictures: for each child, the page itself at the carina, and the slice at five levels down the airway.
//   node spot.js <site root> <out folder> <ids,comma separated> [page path]
const H = require('./harness.js'), fs = require('fs'), path = require('path');
const root = process.argv[2], out = process.argv[3], ids = process.argv[4].split(','), pagePath = process.argv[5] || '/childrens-airways/';
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const srv = await H.serve(root), browser = await H.launch(), url = 'http://127.0.0.1:' + srv.port + pagePath, rep = [];
  for (const id of ids) {
    const o = await H.open(browser, url + '#' + id + '-ct', 'phone'), page = o.page;
    await page.waitForFunction(() => JSON.parse(document.getElementById('gl').getAttribute('data-ct') || '{}').st === 'ready', null, { timeout: 20000 }); await H.settle(page, 300);
    const info = await page.evaluate(() => { const c = document.getElementById('gl'), i = c.ctInfo(); return { k: i.k, who: document.getElementById('who').textContent }; });
    // the levels: from the top of the airway to its foot, by keys; the page says where each lies
    await page.focus('#gl'); for (let i = 0; i < 80; i++) await page.keyboard.press('ArrowUp'); await H.settle(page, 150);
    const levels = []; let last = -1;
    for (let i = 0; i < 90; i++) { const s = await page.evaluate(() => { const c = document.getElementById('gl'); return { k: +c.getAttribute('data-k'), label: c.getAttribute('aria-label') }; }); if (s.k === last) break; last = s.k; const m = /(\d+) millimetres (above|below) the carina/.exec(s.label); levels.push({ k: s.k, y: m ? (m[2] === 'above' ? +m[1] : -m[1]) : 0 }); await page.keyboard.press('ArrowDown'); await H.settle(page, 30); }
    const n = levels.length, car = levels.reduce((b, l) => Math.abs(l.y) < Math.abs(b.y) ? l : b, levels[0]);
    const want = [levels[0], levels[Math.round((car.k - levels[0].k) * 0.5)], levels[Math.max(0, car.k - levels[0].k - 2)], car, levels[Math.min(n - 1, car.k - levels[0].k + 3)]];
    for (let i = 0; i < 80; i++) await page.keyboard.press('ArrowUp'); await H.settle(page, 150);
    let cur = levels[0].k;
    for (let j = 0; j < want.length; j++) { while (cur < want[j].k) { await page.keyboard.press('ArrowDown'); cur++; } await H.settle(page, 120);
      await page.locator('#ctv').screenshot({ path: path.join(out, id + '-slice' + j + '.png') });
      if (j === 3) await page.screenshot({ path: path.join(out, id + '-page-carina.png') }); }
    rep.push({ id, who: info.who, levels: n, top: levels[0].y, foot: levels[n - 1].y, shown: want.map(w => w.y), errs: o.errs }); console.log(id, info.who, n, 'levels', levels[0].y, 'to', levels[n - 1].y, o.errs.length ? 'ERRORS ' + JSON.stringify(o.errs) : '');
    await o.ctx.close();
  }
  fs.writeFileSync(path.join(out, 'spot.json'), JSON.stringify(rep, null, 1)); await browser.close(); await srv.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
