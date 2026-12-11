// After the opening screen is dismissed, does the address get the child's id? (the scene test reads it at one moment only)
const H = require('./harness.js');
(async () => {
  const root = process.argv[2], srv = await H.serve(root), browser = await H.launch(), url = 'http://127.0.0.1:' + srv.port + '/childrens-airways/';
  for (const size of ['phoneSide', 'phone']) {
    const o = await H.open(browser, url, size, { keepOpening: true }), page = o.page;
    await page.click('#ostart'); await page.waitForFunction(() => document.getElementById('open').hidden);
    const seen = [];
    for (let i = 0; i < 12; i++) { seen.push(await page.evaluate(() => location.hash)); await page.waitForTimeout(250); }
    console.log(root.split('/').pop(), size, JSON.stringify(seen), o.errs.length ? 'ERRORS ' + JSON.stringify(o.errs) : '');
    await o.ctx.close();
  }
  await browser.close(); await srv.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
