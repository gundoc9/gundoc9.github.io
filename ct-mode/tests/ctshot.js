// Development: open the page, switch the CT on, and take pictures at the sizes asked for.
//   node ctshot.js <site root> <out folder> <sizes> [hash] [steps]
const H = require('./harness.js'), fs = require('fs'), path = require('path');
const root = process.argv[2], out = process.argv[3], sizes = (process.argv[4] || 'phone').split(','), hash = process.argv[5] || '', pagePath = process.argv[6] || '/childrens-airways/';
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const srv = await H.serve(root), browser = await H.launch(), url = 'http://127.0.0.1:' + srv.port + pagePath + (hash ? '#' + hash : '');
  for (const size of sizes) {
    const o = await H.open(browser, url, size), page = o.page;
    const info = async tag => console.log(size, tag, JSON.stringify(await page.evaluate(() => { const c = document.getElementById('gl'); return { ct: c.ctInfo ? c.ctInfo() : null, data: c.getAttribute('data-ct'), k: c.getAttribute('data-k') }; })));
    await page.screenshot({ path: path.join(out, size + '-0-before.png') });
    console.log(size, 'ct button visible', await page.isVisible('#ctb'), 'row classes', await page.evaluate(() => document.body.className));
    await page.click('#ctb'); await page.waitForFunction(() => JSON.parse(document.getElementById('gl').getAttribute('data-ct') || '{}').st === 'ready', null, { timeout: 15000 }); await H.settle(page, 300);
    await info('on'); await page.screenshot({ path: path.join(out, size + '-1-ct.png') });
    await page.focus('#gl'); for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowDown'); await H.settle(page, 500); await info('down9'); await page.screenshot({ path: path.join(out, size + '-2-ct-down.png') });
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown'); await H.settle(page, 500); await page.screenshot({ path: path.join(out, size + '-3-ct-carina.png') });
    if (await page.isVisible('#chb')) { await page.click('#chb'); await page.waitForFunction(() => { const d = JSON.parse(document.getElementById('gl').getAttribute('data-chest') || '{}'); return d.on && d.st === 'ready' && d.left === 0; }, null, { timeout: 60000 }); await H.settle(page, 600); await page.screenshot({ path: path.join(out, size + '-4-ct-chest.png') }); await page.click('#chb'); await H.settle(page, 400); }
    await page.click('#ctl'); await H.settle(page, 200); await page.screenshot({ path: path.join(out, size + '-5-ct-nolabels.png') });
    console.log(size, o.errs.length ? 'ERRORS ' + JSON.stringify(o.errs) : 'no page errors'); await o.ctx.close();
  }
  await browser.close(); await srv.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
