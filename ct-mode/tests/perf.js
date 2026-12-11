// How long the slice takes to draw, and how long a whole frame takes while the level glides.  node perf.js <site root> <size> <id>
const H = require('./harness.js');
(async () => {
  const srv = await H.serve(process.argv[2]), browser = await H.launch(), size = process.argv[3] || 'phone', id = process.argv[4] || '3BA68088';
  const o = await H.open(browser, 'http://127.0.0.1:' + srv.port + '/childrens-airways/#' + id + '-ct', size, { motion: true }), page = o.page;
  const t0 = Date.now(); await page.waitForFunction(() => JSON.parse(document.getElementById('gl').getAttribute('data-ct') || '{}').st === 'ready', null, { timeout: 20000 }); await H.settle(page, 500);
  const r = await page.evaluate(async () => {
    const c = document.getElementById('gl'), v = document.getElementById('ctv'), x = v.getContext('2d'), img = performance.getEntriesByType('resource').filter(e => /data\/ct\//.test(e.name)).map(e => ({ name: e.name.split('/').pop(), kb: Math.round(e.transferSize / 1024), ms: Math.round(e.duration) }));
    // the slice alone: read a pixel after each paint so that the drawing is really done
    const paint = () => { window.dispatchEvent(new Event('ct-test')); };
    const f0 = c.ctInfo().f; let n = 0, t = performance.now();
    for (let i = 0; i < 40; i++) { c.dispatchEvent(new WheelEvent('wheel', { deltaY: i % 2 ? 120 : -120, bubbles: true, cancelable: true })); x.getImageData(5, 5, 1, 1); n++; }
    const wheelMs = (performance.now() - t) / n;
    // frames while a glide runs
    const frames = []; let last = performance.now(); let go = true; const tick = now => { frames.push(now - last); last = now; if (go) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    for (let i = 0; i < 12; i++) { c.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); await new Promise(z => setTimeout(z, 120)); }
    await new Promise(z => setTimeout(z, 800)); go = false; frames.sort((a, b) => a - b);
    return { canvas: [v.width, v.height], dpr: devicePixelRatio, img, wheelMs: +wheelMs.toFixed(2), frames: frames.length, frameMed: +frames[frames.length >> 1].toFixed(1), frameP90: +frames[Math.floor(frames.length * 0.9)].toFixed(1) };
  });
  console.log(size, id, 'ready after', Date.now() - t0, 'ms', JSON.stringify(r)); console.log(o.errs.length ? 'ERRORS ' + JSON.stringify(o.errs) : 'no page errors');
  await browser.close(); await srv.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
