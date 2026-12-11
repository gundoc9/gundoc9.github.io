// After a child is taken out: a link to that child, the child that stays, and the neighbour that shared its chest file.
const H = require('./harness.js');
const fails = []; const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails.push(m); };
(async () => {
  const root = process.argv[2], pagePath = process.argv[3] || '/childrens-airways/', srv = await H.serve(root), browser = await H.launch(), url = 'http://127.0.0.1:' + srv.port + pagePath;
  const st = p => p.evaluate(() => { const c = document.getElementById('gl'); return { id: c.getAttribute('data-id'), ct: JSON.parse(c.getAttribute('data-ct') || '{}'), chest: JSON.parse(c.getAttribute('data-chest') || '{}'), who: document.getElementById('who').textContent, hash: location.hash }; });
  for (const h of ['#176261A0', '#176261A0-ct', '#176261A0-mass-1-60']) {
    const o = await H.open(browser, url + h, 'phone'); await H.settle(o.page, 600); const s = await st(o.page);
    ok(s.id === '769F1A5A' && !o.errs.length, 'a link to the child taken out (' + h + ') opens the first child, no errors: ' + s.who + ' ' + JSON.stringify(o.errs)); await o.ctx.close();
  }
  let o = await H.open(browser, url + '#92891A2F-ct', 'phone');
  await o.page.waitForFunction(() => JSON.parse(document.getElementById('gl').getAttribute('data-ct') || '{}').st === 'ready', null, { timeout: 20000 }); let s = await st(o.page);
  ok(s.id === '92891A2F' && s.ct.on && s.ct.st === 'ready', 'the copy that stays (92891A2F, ' + s.who + ') opens with its CT'); 
  await o.page.click('#ctb'); await H.settle(o.page, 300); await o.page.click('#chb');
  await o.page.waitForFunction(() => { const d = JSON.parse(document.getElementById('gl').getAttribute('data-chest') || '{}'); return d.on && d.st === 'ready' && d.left === 0; }, null, { timeout: 60000 }); s = await st(o.page);
  ok(s.chest.on && s.chest.st === 'ready' && !o.errs.length, 'its whole chest builds, no errors ' + JSON.stringify(o.errs)); await o.ctx.close();
  o = await H.open(browser, url + '#0B387FB5', 'phone'); await H.settle(o.page, 400); await o.page.click('#chb');
  await o.page.waitForFunction(() => { const d = JSON.parse(document.getElementById('gl').getAttribute('data-chest') || '{}'); return d.on && d.st === 'ready' && d.left === 0; }, null, { timeout: 60000 }); s = await st(o.page);
  ok(s.id === '0B387FB5' && s.chest.st === 'ready' && !o.errs.length, 'the neighbour that shared the chest file (0B387FB5, ' + s.who + ') still builds its whole chest, no errors ' + JSON.stringify(o.errs)); await o.ctx.close();
  // the list of children: one entry for each child left
  o = await H.open(browser, url, 'phone'); await o.page.click('#who'); await H.settle(o.page, 400);
  const n = await o.page.evaluate(() => { const l = document.getElementById('list'); const items = l.querySelectorAll('[data-i], button[data-id], a[data-id], li button, .kid'); return { items: items.length, text: l.innerText.length, girls13: (l.innerText.match(/13 years[\s\S]*?14 years/) || [''])[0].replace(/\s+/g, ' ').slice(0, 300) }; });
  console.log('   the list sheet:', JSON.stringify(n)); await o.ctx.close();
  await browser.close(); await srv.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'all passed'); process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
