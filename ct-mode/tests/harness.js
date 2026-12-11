// Test harness for Children's airways in 3D: a static server over a copy of the site, and a Chrome driven at phone and desktop sizes.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.csv': 'text/csv', '.mp4': 'video/mp4', '.css': 'text/css' };
function serve(root) {
  return new Promise(res => {
    const hits = [];
    const s = http.createServer((q, r) => {
      let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
      const f = path.join(root, p); hits.push(p);
      if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end('no'); return; }
      const b = fs.readFileSync(f); r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Content-Length': b.length, 'Cache-Control': 'no-store' }); r.end(b);
    });
    s.listen(0, '127.0.0.1', () => res({ port: s.address().port, close: () => new Promise(z => s.close(z)), hits }));
  });
}
const SIZES = {
  phone: { width: 440, height: 800, deviceScaleFactor: 3, isMobile: true, hasTouch: true },          // iPhone 17 Pro Max, Safari with its bars
  phoneHome: { width: 440, height: 956, deviceScaleFactor: 3, isMobile: true, hasTouch: true },      // the same phone, opened from the Home Screen
  phoneSmall: { width: 390, height: 700, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  phoneTiny: { width: 320, height: 568, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  phoneSide: { width: 932, height: 430, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  ipad: { width: 820, height: 1180, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  ipadSide: { width: 1180, height: 820, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  laptop: { width: 1440, height: 900, deviceScaleFactor: 2, isMobile: false, hasTouch: false },
  mac16: { width: 1728, height: 1000, deviceScaleFactor: 2, isMobile: false, hasTouch: false },
};
const IOS_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
async function launch() {
  return chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--hide-scrollbars', '--disable-background-networking', '--disable-sync', '--no-first-run'] });
}
async function open(browser, url, size, opt) {
  opt = opt || {}; const s = SIZES[size];
  const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: opt.dsf || s.deviceScaleFactor, isMobile: s.isMobile, hasTouch: s.hasTouch, userAgent: s.isMobile ? IOS_UA : undefined, reducedMotion: opt.motion ? 'no-preference' : 'reduce', serviceWorkers: 'block' });
  // the same "random" cases on every run, so two runs can be compared picture for picture
  await ctx.addInitScript(() => { let q = 20261211; Math.random = () => { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; return q / 4294967296; }; });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + String(e.message || e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => document.body.classList.contains('ready') && !document.body.classList.contains('loading'), null, { timeout: 30000 });
  if (!opt.keepOpening) { await page.click('#ostart'); await page.waitForFunction(() => !document.body.classList.contains('opening') && document.getElementById('open').hidden, null, { timeout: 10000 }); }
  await settle(page);
  return { ctx, page, errs };
}
// wait until the drawing has stopped changing: two frames in a row with the same frame count
async function settle(page, ms) {
  await page.waitForTimeout(ms || 120);
  await page.waitForFunction(() => new Promise(r => { const c = document.getElementById('gl'), a = c.getAttribute('data-f'); requestAnimationFrame(() => requestAnimationFrame(() => r(c.getAttribute('data-f') === a))); }), null, { timeout: 15000 }).catch(() => {});
}
module.exports = { serve, launch, open, settle, SIZES };
