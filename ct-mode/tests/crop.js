// A close picture of the slice panel for one child at chosen levels.  node crop.js <site root> <out.png prefix> <size> <id> <downs,comma separated> [page path]
const H = require('./harness.js');
const root = process.argv[2], out = process.argv[3], size = process.argv[4], id = process.argv[5], downs = process.argv[6].split(',').map(Number), pagePath = process.argv[7] || '/childrens-airways/';
(async () => {
  const srv = await H.serve(root), browser = await H.launch(), o = await H.open(browser, 'http://127.0.0.1:' + srv.port + pagePath + '#' + id + '-ct', size), page = o.page;
  await page.waitForFunction(() => JSON.parse(document.getElementById('gl').getAttribute('data-ct') || '{}').st === 'ready', null, { timeout: 20000 }); await H.settle(page, 300);
  await page.focus('#gl'); for (let i = 0; i < 90; i++) await page.keyboard.press('ArrowUp'); await H.settle(page, 200); let at = 0;
  for (const dn of downs) { while (at < dn) { await page.keyboard.press('ArrowDown'); at++; } await H.settle(page, 250); await page.locator('#ctp').screenshot({ path: out + '-' + dn + '.png' }); }
  console.log(o.errs.length ? 'ERRORS ' + JSON.stringify(o.errs) : 'no page errors'); await browser.close(); await srv.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
