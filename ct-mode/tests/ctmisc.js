// Other paths of the CT view: a link that opens it, going from child to child, a child without slices, a sheet that fails to load, simulations and tests, the opening screen, Escape.
//   node ctmisc.js <site root> [page path] [a child with CT] [another child with CT]
const H = require('./harness.js');
const root = process.argv[2], pagePath = process.argv[3] || '/childrens-airways/', A = process.argv[4] || '769F1A5A', B = process.argv[5] || '99382942';
const fails = []; const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails.push(m); };
(async () => {
  const srv = await H.serve(root), browser = await H.launch(), url = 'http://127.0.0.1:' + srv.port + pagePath;
  const ct = page => page.evaluate(() => { const c = document.getElementById('gl'); return Object.assign({ data: JSON.parse(c.getAttribute('data-ct') || '{}'), id: c.getAttribute('data-id'), hash: location.hash, btn: document.getElementById('ctb').hidden ? 'hidden' : document.getElementById('ctb').getAttribute('aria-pressed'), pane: !document.getElementById('ctp').hidden, loupe: getComputedStyle(document.getElementById('loupe')).display !== 'none', msg: document.getElementById('ctm').hidden ? '' : document.getElementById('ctm').textContent, sim: !document.getElementById('bar').hidden }, c.ctInfo()); });
  const ready = page => page.waitForFunction(() => JSON.parse(document.getElementById('gl').getAttribute('data-ct') || '{}').st === 'ready', null, { timeout: 15000 });
  // 1. a link straight into the CT
  let o = await H.open(browser, url + '#' + B + '-ct', 'phone'), page = o.page; await ready(page); await H.settle(page, 500); let s = await ct(page);
  ok(s.on && s.id === B && s.pane && !s.loupe, 'a link ending -ct opens that child with the CT up'); await page.waitForTimeout(700); s = await ct(page); ok(s.hash === '#' + B + '-ct', 'the address keeps -ct (' + s.hash + ')');
  // 2. on to the next child with the CT up: a child without slices sends the CT down; back to one with slices, it stays as the reader left it
  await page.click('#next'); await page.waitForFunction(() => !document.body.classList.contains('loading')); await H.settle(page, 400); s = await ct(page);
  const hasNext = await page.evaluate(() => document.getElementById('gl').ctInfo().on);
  console.log('   next child', s.id, 'ct', s.on, 'button', s.btn);
  ok(s.on ? (s.data.id === s.id) : (s.btn !== 'true' && !s.pane && s.loupe), 'the next child: its own slices, or the CT down where it has none');
  await o.ctx.close();
  // 3. chest and CT together from a link, then Escape takes the CT down first
  o = await H.open(browser, url + '#' + A + '-c-ct', 'phone'); page = o.page; await ready(page); await page.waitForFunction(() => { const d = JSON.parse(document.getElementById('gl').getAttribute('data-chest') || '{}'); return d.on && d.st === 'ready' && d.left === 0; }, null, { timeout: 60000 }); await H.settle(page, 500); s = await ct(page);
  ok(s.on && JSON.parse(await page.getAttribute('#gl', 'data-chest')).on, 'a link ending -c-ct opens the chest and the CT');
  await page.focus('#gl'); await page.keyboard.press('Escape'); await H.settle(page, 300); s = await ct(page); ok(!s.on && JSON.parse(await page.getAttribute('#gl', 'data-chest')).on, 'Escape takes the CT down and leaves the chest'); await o.ctx.close();
  // 4. Simulate and Test yourself take the CT down, and the button goes while they are up
  o = await H.open(browser, url + '#' + A, 'phone'); page = o.page; await page.click('#ctb'); await ready(page); await page.click('#simb'); await H.settle(page, 400); s = await ct(page);
  ok(!s.on && s.sim && s.btn === 'hidden' && !s.pane && s.loupe, 'Simulate takes the CT down and hides its button'); await page.click('#bx'); await H.settle(page, 300); s = await ct(page); ok(s.btn === 'false' && !s.pane, 'after the simulation the button is back, the CT still down');
  await page.click('#ctb'); await ready(page); await page.click('#tstb'); await H.settle(page, 500); s = await ct(page); ok(!s.on && s.btn === 'hidden', 'Test yourself takes the CT down'); await page.click('#bx'); await H.settle(page, 300);
  // a test moves to a child of its own choosing: back to the first one
  await page.evaluate(id => { location.hash = '#' + id; }, A); await page.waitForFunction(id => document.getElementById('gl').getAttribute('data-id') === id && !document.body.classList.contains('loading'), A); await H.settle(page, 400);
  // 5. the opening screen takes it down too
  await page.click('#ctb'); await ready(page); await page.click('#info'); await page.click('#oagain'); await H.settle(page, 600); s = await ct(page); ok(!s.on && !(await page.isVisible('#ctp')), 'the opening screen takes the CT down'); await page.click('#ostart'); await H.settle(page, 600);
  // 6. the names can be switched off and on
  await page.click('#ctb'); await ready(page); await H.settle(page, 300); const withN = await page.locator('#ctv').screenshot(); await page.click('#ctl'); await H.settle(page, 200); const noN = await page.locator('#ctv').screenshot(); s = await ct(page);
  ok(!s.data.lab && Buffer.compare(withN, noN) !== 0, 'Labels switches the names off'); await page.click('#ctl'); await H.settle(page, 200); ok(Buffer.compare(withN, await page.locator('#ctv').screenshot()) === 0, 'and on again, the same picture');
  ok(o.errs.length === 0, 'no page errors so far ' + JSON.stringify(o.errs)); await o.ctx.close();
  // 7. the sheet of slices fails to load: words say so, and a tap on CT tries again
  o = await H.open(browser, url + '#' + A, 'phone'); page = o.page; let block = true;
  await page.route('**/data/ct/*.webp', r => block ? r.abort() : r.continue());
  await page.click('#ctb'); await page.waitForFunction(() => JSON.parse(document.getElementById('gl').getAttribute('data-ct') || '{}').st === 'failed', null, { timeout: 15000 }); s = await ct(page);
  ok(/Tap CT to try again/.test(s.msg), 'a failed load says so: "' + s.msg + '"'); block = false; await page.click('#ctb'); await ready(page); s = await ct(page); ok(s.on && !s.msg, 'a tap on CT fetches it again'); await o.ctx.close();
  console.log(fails.length ? fails.length + ' FAILED' : 'all passed'); await browser.close(); await srv.close(); process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
