// The CT view where the browser has no 3D (the page falls back to its flat picture).
const H = require('./harness.js'), { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const srv = await H.serve(process.argv[2]), url = 'http://127.0.0.1:' + srv.port + (process.argv[3] || '/childrens-airways/');
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-gpu', '--disable-software-rasterizer', '--disable-3d-apis', '--disable-background-networking'] });
  const o = await H.open(browser, url, 'phone'), page = o.page;
  console.log('webgl available:', await page.evaluate(() => { try { return !!document.createElement('canvas').getContext('webgl'); } catch (e) { return false; } }));
  await page.click('#ctb'); await page.waitForFunction(() => JSON.parse(document.getElementById('gl').getAttribute('data-ct') || '{}').st === 'ready', null, { timeout: 15000 }); await H.settle(page, 400);
  await page.focus('#gl'); for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown'); await H.settle(page, 400);
  await page.screenshot({ path: process.argv[4] || 'nogl.png' });
  console.log(JSON.stringify(await page.evaluate(() => document.getElementById('gl').ctInfo())), o.errs.length ? 'ERRORS ' + JSON.stringify(o.errs) : 'no page errors');
  await browser.close(); await srv.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
