// The page as it would go live, with its offline worker: open a child with the CT up, cut the network, open the page again.
//   node swtest.js <site root>
const H = require('./harness.js'), { chromium } = require('/opt/npm-tools/node_modules/playwright');
const fails = []; const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails.push(m); };
(async () => {
  const srv = await H.serve(process.argv[2]), url = 'http://localhost:' + srv.port + '/childrens-airways/';
  const browser = await H.launch(), s = H.SIZES.phone;
  const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'allow' });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e.message || e)));
  const ready = () => page.waitForFunction(() => JSON.parse(document.getElementById('gl').getAttribute('data-ct') || '{}').st === 'ready', null, { timeout: 20000 });
  const boot = async hash => { await page.goto(url + hash, { waitUntil: 'load' }); await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => document.body.classList.contains('ready') && !document.body.classList.contains('loading'), null, { timeout: 30000 }); if (await page.isVisible('#ostart')) { await page.click('#ostart'); } await H.settle(page, 400); };
  await boot('#99382942-ct'); await ready();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null || navigator.serviceWorker.ready.then(() => true), null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  // a second visit, so the worker is in charge and has kept this child's files
  await boot('#99382942-ct'); await ready(); await page.waitForTimeout(1500);
  const kept = await page.evaluate(async () => { const ks = await caches.keys(), out = {}; for (const k of ks) out[k] = (await (await caches.open(k)).keys()).map(r => new URL(r.url).pathname.replace('/childrens-airways/', '')); return { ctrl: !!navigator.serviceWorker.controller, caches: out }; });
  ok(kept.ctrl, 'the offline worker is in charge of the page');
  ok((kept.caches['ca-data'] || []).includes('data/ct/99382942.webp'), 'the child\'s CT slices are kept on the phone (' + (kept.caches['ca-data'] || []).join(', ') + ')');
  await ctx.setOffline(true);
  await boot('#99382942-ct'); await ready(); await H.settle(page, 500);
  const off = await page.evaluate(() => { const c = document.getElementById('gl'); return { ct: JSON.parse(c.getAttribute('data-ct')), id: c.getAttribute('data-id'), msg: document.getElementById('ctm').textContent }; });
  ok(off.ct.on && off.ct.st === 'ready' && off.id === '99382942', 'with no signal the page opens and the CT slices show');
  // a child never opened, with no signal: the page says so and does not break
  await page.evaluate(() => { location.hash = '#3BA68088-ct'; }); await page.waitForTimeout(6000);
  const miss = await page.evaluate(() => { const c = document.getElementById('gl'); return { id: c.getAttribute('data-id'), ct: JSON.parse(c.getAttribute('data-ct') || '{}'), msg: document.getElementById('ctm').textContent, body: document.body.className }; });
  console.log('   a child not kept, no signal:', JSON.stringify(miss));
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await ctx.setOffline(false); await browser.close(); await srv.close();
  console.log(fails.length ? fails.length + ' FAILED' : 'all passed'); process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
