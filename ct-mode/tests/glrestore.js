// The 3D lost and given back (as a phone does when the app comes back from the background), inside a simulation: the page must carry on without errors.
const H = require('./harness.js');
(async () => {
  const root = process.argv[2], pagePath = process.argv[3] || '/childrens-airways/', srv = await H.serve(root), browser = await H.launch(), url = 'http://127.0.0.1:' + srv.port + pagePath;
  const o = await H.open(browser, url, 'phone'), page = o.page;
  await page.click('#simb'); await H.settle(page, 500); await page.click('#tms'); await H.settle(page, 800);
  const r = await page.evaluate(async () => {
    const c = document.getElementById('gl'), g = c.getContext('webgl') || c.getContext('experimental-webgl'); if (!g) return 'no gl';
    const x = g.getExtension('WEBGL_lose_context'); if (!x) return 'no lose_context';
    x.loseContext(); await new Promise(z => setTimeout(z, 500)); const lostNow = g.isContextLost();
    x.restoreContext(); await new Promise(z => setTimeout(z, 1200));
    return 'lost ' + lostNow + ', back ' + !g.isContextLost();
  });
  await page.focus('#gl'); for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown'); await H.settle(page, 400);
  await page.screenshot({ path: process.argv[4] || '/tmp/glrestore.png' });
  const st = await page.evaluate(() => ({ sim: document.getElementById('gl').getAttribute('data-sim') !== null, k: document.getElementById('gl').getAttribute('data-k'), scp: !!document.getElementById('scp') }));
  console.log(root.split('/').pop(), pagePath, r, JSON.stringify(st), o.errs.length ? 'ERRORS ' + JSON.stringify(o.errs) : 'no page errors');
  await o.ctx.close(); await browser.close(); await srv.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
