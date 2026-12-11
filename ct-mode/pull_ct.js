// pull_ct.js: fetches each child's chest CT from The Cancer Imaging Archive and cuts out the slices the app needs.
//
// It runs in a browser tab that is on services.cancerimagingarchive.net (the archive's own public interface, no sign-in),
// because the scans are served from there. Nothing in the app runs this: it is the first half of the offline preparation.
// The second half, pack_ct.py, checks every child and writes the small pictures the app loads.
//
// For one child it:
//   1. downloads the CT series as the archive's zip and reads the DICOM slices (plain little-endian only);
//   2. reads the app's own data file and picture for that child from the live site;
//   3. finds where the app's small CT cut-outs lie in the scan (the match gives the carina's height and the app's origin in the scan);
//   4. makes one axial slice for each of the app's levels, in the app's own frame, cropped to the trunk, at the scan's own detail (512 pixels wide at most);
//   5. keeps them as one WebP sheet with a JSON record.
// All the sheets go into one file, saved at the end.
//
// Scans: Jordan P et al. Pediatric Chest/Abdomen/Pelvic CT Exams with Expert Organ Contours (Pediatric-CT-SEG), version 2.
// The Cancer Imaging Archive, 2021. https://doi.org/10.7937/TCIA.X0H0-1706. Licence CC BY 4.0.
(function () {
  'use strict';
  const API = '/nbia-api/services/v1/';
  const APPDATA = 'https://ganeshsivasankara.com/childrens-airways/data/';
  const MAXPX = 512, QUAL = 0.93, GCOLS = 6, MARGIN_MM = 5;
  const prev = window.__run;
  if (prev && prev.state === 'running') { window.__installed = 'still running, nothing changed'; return; }
  const R = window.__run = { v: 9, state: 'idle', i: 0, order: [], done: [], log: [], pieces: [], pieceBytes: 0, nOk: 0, nErr: 0, live: 0, t0: 0, cur: {}, stop: false, keep: {}, keepIds: null, part: null, recs: [] };
  const say = s => { R.log.push(Math.round((Date.now() - (R.t0 || Date.now())) / 1000) + 's ' + s); if (R.log.length > 600) R.log.shift(); };
  const u16 = (b, p) => b[p] | (b[p + 1] << 8);
  const u32 = (b, p) => (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0;
  const wait = ms => new Promise(z => setTimeout(z, ms));
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  /* ---------- the archive's zip ---------- */
  async function fetchZip(uid, slot) {
    let err;
    for (let a = 0; a < 4; a++) {
      const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 900000);
      try {
        const r = await fetch(API + 'getImage?SeriesInstanceUID=' + uid, { signal: ac.signal });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const rd = r.body.getReader(); const chunks = []; let n = 0;
        for (;;) { const x = await rd.read(); if (x.done) break; chunks.push(x.value); n += x.value.length; R.live += x.value.length; if (slot) slot.mb = Math.round(n / 1e6); }
        clearTimeout(tm);
        const u = new Uint8Array(n); let o = 0; for (const c of chunks) { u.set(c, o); o += c.length; }
        return u;
      } catch (e) { clearTimeout(tm); err = e; say('fetch failed (' + (a + 1) + '): ' + String(e).slice(0, 80)); await wait([5000, 20000, 60000, 120000][a]); }
    }
    throw err;
  }
  function zipEntries(z) {
    let p = z.length - 22; const lim = Math.max(0, z.length - 22 - 65535);
    while (p >= lim && u32(z, p) !== 0x06054b50) p--;
    if (p < lim) throw new Error('not a zip');
    let cnt = u16(z, p + 10), cdOff = u32(z, p + 16);
    if (cdOff === 0xFFFFFFFF || cnt === 0xFFFF) {
      const q = p - 20; if (u32(z, q) !== 0x07064b50) throw new Error('zip64 locator missing');
      const e64 = Number(new DataView(z.buffer, z.byteOffset + q + 8, 8).getBigUint64(0, true));
      const dv = new DataView(z.buffer, z.byteOffset + e64, 56);
      cnt = Number(dv.getBigUint64(32, true)); cdOff = Number(dv.getBigUint64(48, true));
    }
    const out = []; let c = cdOff;
    for (let i = 0; i < cnt; i++) {
      if (u32(z, c) !== 0x02014b50) throw new Error('bad central directory');
      const method = u16(z, c + 10); let cs = u32(z, c + 20), us = u32(z, c + 24); const nl = u16(z, c + 28), xl = u16(z, c + 30), kl = u16(z, c + 32); let lho = u32(z, c + 42);
      let name = ''; for (let k = 0; k < nl; k++) name += String.fromCharCode(z[c + 46 + k]);
      if (cs === 0xFFFFFFFF || us === 0xFFFFFFFF || lho === 0xFFFFFFFF) {
        let x = c + 46 + nl; const xe = x + xl;
        while (x + 4 <= xe) {
          const id = u16(z, x), sz = u16(z, x + 2);
          if (id === 1) { const dv = new DataView(z.buffer, z.byteOffset + x + 4, sz); let o = 0; if (us === 0xFFFFFFFF) { us = Number(dv.getBigUint64(o, true)); o += 8; } if (cs === 0xFFFFFFFF) { cs = Number(dv.getBigUint64(o, true)); o += 8; } if (lho === 0xFFFFFFFF) { lho = Number(dv.getBigUint64(o, true)); } break; }
          x += 4 + sz;
        }
      }
      out.push({ name, method, cs, us, lho }); c += 46 + nl + xl + kl;
    }
    return out;
  }
  async function inflate(z, e) {
    const d0 = e.lho + 30 + u16(z, e.lho + 26) + u16(z, e.lho + 28); const raw = z.subarray(d0, d0 + e.cs);
    if (e.method === 0) return raw;
    if (e.method !== 8) throw new Error('zip method ' + e.method);
    const ds = new DecompressionStream('deflate-raw'); const w = ds.writable.getWriter(); w.write(raw).catch(() => {}); w.close().catch(() => {});
    return new Uint8Array(await new Response(ds.readable).arrayBuffer());
  }

  /* ---------- DICOM, as far as these scans need ---------- */
  const LONGVR = { OB: 1, OW: 1, OF: 1, SQ: 1, UT: 1, UN: 1, OD: 1, OL: 1, UC: 1, UR: 1 };
  function dicom(b) {
    const n = b.length; let p = 0; const m = { ts: '' };
    const s = (o, l) => { let t = ''; for (let i = 0; i < l; i++) { const c = b[o + i]; if (c > 0) t += String.fromCharCode(c); } return t.trim(); };
    if (n > 132 && b[128] === 68 && b[129] === 73 && b[130] === 67 && b[131] === 77) {
      p = 132;
      while (p + 8 <= n && u16(b, p) === 2) {
        const e = u16(b, p + 2), vr = String.fromCharCode(b[p + 4], b[p + 5]); let len, hd;
        if (LONGVR[vr]) { len = u32(b, p + 8); hd = 12; } else { len = u16(b, p + 6); hd = 8; }
        if (e === 0x10) m.ts = s(p + hd, len);
        p += hd + len;
      }
    }
    if (!m.ts) m.ts = '1.2.840.10008.1.2';
    const ex = m.ts !== '1.2.840.10008.1.2';
    if (m.ts !== '1.2.840.10008.1.2' && m.ts !== '1.2.840.10008.1.2.1') { m.bad = 'transfer syntax ' + m.ts; return m; }
    const walk = (q, stop) => {
      while (q + 8 <= n) {
        const g = u16(b, q), e = u16(b, q + 2);
        if (g === 0xFFFE) { const l = u32(b, q + 4); q += 8; if (e === stop) return q; if (e === 0xE000) { q = l === 0xFFFFFFFF ? walk(q, 0xE00D) : q + l; continue; } return q; }
        let len, hd;
        if (ex) { const vr = String.fromCharCode(b[q + 4], b[q + 5]); if (LONGVR[vr]) { len = u32(b, q + 8); hd = 12; } else { len = u16(b, q + 6); hd = 8; } } else { len = u32(b, q + 4); hd = 8; }
        q = len === 0xFFFFFFFF ? walk(q + hd, 0xE0DD) : q + hd + len;
      }
      return q;
    };
    while (p + 8 <= n) {
      const g = u16(b, p), e = u16(b, p + 2); let len, hd;
      if (ex) { const vr = String.fromCharCode(b[p + 4], b[p + 5]); if (LONGVR[vr]) { len = u32(b, p + 8); hd = 12; } else { len = u16(b, p + 6); hd = 8; } } else { len = u32(b, p + 4); hd = 8; }
      const t = g * 65536 + e, v = p + hd;
      if (t === 0x7FE00010) { m.pix = v; m.pixLen = len; break; }
      if (len === 0xFFFFFFFF) { p = walk(v, 0xE0DD); continue; }
      switch (t) {
        case 0x00080070: m.maker = s(v, len); break;
        case 0x00100020: m.patient = s(v, len); break;
        case 0x00101010: m.age = s(v, len); break;
        case 0x00100040: m.sex = s(v, len); break;
        case 0x00101030: m.weight = s(v, len); break;
        case 0x00180010: m.contrast = s(v, len); break;
        case 0x00180050: m.thick = s(v, len); break;
        case 0x00181210: m.kernel = s(v, len); break;
        case 0x00185100: m.pos = s(v, len); break;
        case 0x00200032: m.ipp = s(v, len).split('\\').map(Number); break;
        case 0x00200037: m.iop = s(v, len).split('\\').map(Number); break;
        case 0x00280010: m.rows = u16(b, v); break;
        case 0x00280011: m.cols = u16(b, v); break;
        case 0x00280030: m.ps = s(v, len).split('\\').map(Number); break;
        case 0x00280100: m.bits = u16(b, v); break;
        case 0x00280103: m.signed = u16(b, v); break;
        case 0x00281052: m.icpt = Number(s(v, len)); break;
        case 0x00281053: m.slope = Number(s(v, len)); break;
      }
      p = v + len;
    }
    return m;
  }
  const pixels = (b, m) => {
    const o = b.byteOffset + m.pix, n = m.rows * m.cols;
    if (o % 2 === 0) return m.signed ? new Int16Array(b.buffer, o, n) : new Uint16Array(b.buffer, o, n);
    const c = b.slice(m.pix, m.pix + n * 2); return m.signed ? new Int16Array(c.buffer) : new Uint16Array(c.buffer);
  };

  /* ---------- tone curves ---------- */
  // the app's own grey scale for its CT pictures, measured from them: one straight ramp from -1000 HU (black) to +500 HU (white)
  const lin = (v, xs, ys) => { if (v <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (v <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (v - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[ys.length - 1]; };
  const appTone = hu => lin(hu, [-1000, 500], [0, 255]);
  // the grey scale the slices travel in: finer steps than the app's in the lung and soft-tissue ranges, so the final one can still be chosen afterwards
  const TX = [-1024, -200, 300, 1200], TY = [0, 110, 240, 255];
  const travelTone = hu => lin(hu, TX, TY);
  const LUT_A = new Float32Array(4200), LUT_T = new Float32Array(4200);   // index = HU + 1100, for HU from -1100 to 3099
  for (let i = 0; i < 4200; i++) { LUT_A[i] = appTone(i - 1100); LUT_T[i] = travelTone(i - 1100); }
  const toneA = hu => LUT_A[clamp(Math.round(hu) + 1100, 0, 4199)];

  /* ---------- one slice at a quarter of its detail: how much of the body is lung, and where the trunk is ---------- */
  function look(px, rows, cols, slope, icpt) {
    const h = rows >> 2, w = cols >> 2, N = h * w, air = new Uint8Array(N), lung = new Uint8Array(N);
    for (let y = 0; y < h; y++) { const ro = (y << 2) * cols; for (let x = 0; x < w; x++) { const v = px[ro + (x << 2)] * slope + icpt, k = y * w + x; if (v < -350) { air[k] = 1; if (v >= -950) lung[k] = 1; } } }
    const out = new Uint8Array(N), st = new Int32Array(N); let sp = 0;
    const push = k => { if (air[k] && !out[k]) { out[k] = 1; st[sp++] = k; } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (sp) { const k = st[--sp], x = k % w, y = (k - x) / w; if (x > 0) push(k - 1); if (x < w - 1) push(k + 1); if (y > 0) push(k - w); if (y < h - 1) push(k + w); }
    let body = 0, lg = 0;
    for (let k = 0; k < N; k++) if (!out[k]) { body++; if (lung[k]) lg++; }
    // the trunk: the largest connected piece of tissue (the table and anything lying apart from the child are other pieces)
    const lab = new Int32Array(N); let best = null, nl = 0;
    for (let k0 = 0; k0 < N; k0++) {
      if (air[k0] || lab[k0]) continue;
      nl++; let cnt = 0, x0 = w, x1 = -1, y0 = h, y1 = -1, sx = 0; sp = 0; st[sp++] = k0; lab[k0] = nl;
      while (sp) {
        const k = st[--sp], x = k % w, y = (k - x) / w; cnt++; sx += x; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && !air[k - 1] && !lab[k - 1]) { lab[k - 1] = nl; st[sp++] = k - 1; }
        if (x < w - 1 && !air[k + 1] && !lab[k + 1]) { lab[k + 1] = nl; st[sp++] = k + 1; }
        if (y > 0 && !air[k - w] && !lab[k - w]) { lab[k - w] = nl; st[sp++] = k - w; }
        if (y < h - 1 && !air[k + w] && !lab[k + w]) { lab[k + w] = nl; st[sp++] = k + w; }
      }
      if (!best || cnt > best.cnt) best = { cnt, x0, x1, y0, y1, cx: sx / cnt };
    }
    if (!best) best = { cnt: 0, x0: 0, x1: w - 1, y0: 0, y1: h - 1, cx: w / 2 };
    return { share: body ? lg / body : 0, cnt: best.cnt, cx: best.cx * 4 + 2, x0: best.x0 * 4, x1: best.x1 * 4 + 3, y0: best.y0 * 4, y1: best.y1 * 4 + 3 };
  }

  /* ---------- the app's own data for a child ---------- */
  async function appData(id) {
    const [t, bm] = await Promise.all([
      fetch(APPDATA + id + '.js').then(r => { if (!r.ok) throw new Error('app data ' + r.status); return r.text(); }),
      fetch(APPDATA + id + '.webp').then(r => { if (!r.ok) throw new Error('app picture ' + r.status); return r.blob(); }).then(b => createImageBitmap(b))]);
    const a = t.indexOf('=', t.indexOf('window.AIRWAY["')) + 1; let e = t.length; while (e > a && t[e - 1] !== '}') e--;
    const d = JSON.parse(t.slice(a, e)), sp = d.sp, n = d.sl.Y.length;
    const rows = Math.ceil(n / sp.cols), cn = new OffscreenCanvas(sp.cols * sp.cut, rows * sp.cut), x = cn.getContext('2d', { willReadFrequently: true });
    x.drawImage(bm, 0, sp.hc, sp.cols * sp.cut, rows * sp.cut, 0, 0, sp.cols * sp.cut, rows * sp.cut);
    const im = x.getImageData(0, 0, cn.width, cn.height).data, tiles = [];
    for (let k = 0; k < n; k++) {
      const t8 = new Uint8Array(sp.cut * sp.cut), c0 = (k % sp.cols) * sp.cut, r0 = Math.floor(k / sp.cols) * sp.cut;
      for (let y = 0; y < sp.cut; y++) for (let xx = 0; xx < sp.cut; xx++) t8[y * sp.cut + xx] = im[((r0 + y) * cn.width + c0 + xx) * 4];
      tiles.push(t8);
    }
    bm.close();
    return { d, tiles, n, cut: sp.cut, F: sp.F };
  }
  // a cut-out at n by n: the mean of each block of its pixels
  function tileAt(t8, cut, n) {
    const f = cut / n, o = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (let v = 0; v < f; v++) for (let u = 0; u < f; u++) s += t8[(y * f + v) * cut + x * f + u]; o[y * n + x] = s / (f * f); }
    return o;
  }

  /* ---------- reading the scan at a point ---------- */
  function Vol(sl, first) {
    // slices sorted from the head down; pixel (0,0) of the standard frame is the child's right front corner
    const rows = first.rows, cols = first.cols, psr = first.ps[0], psc = first.ps[1], iop = first.iop || [1, 0, 0, 0, 1, 0];
    const fx = iop[0] < 0, fy = iop[4] < 0;
    const V = { sl, rows, cols, psr, psc, fx, fy, n: sl.length };
    V.xs0 = fx ? first.ipp[0] - (cols - 1) * psc : first.ipp[0];
    V.ys0 = fy ? first.ipp[1] - (rows - 1) * psr : first.ipp[1];
    V.zs = sl.map(s => s.z);
    // the two slices round a height, and the share of the lower one
    V.at = z => { let a = 0, b = V.n - 1; if (z >= V.zs[0]) return [0, 0, 0]; if (z <= V.zs[b]) return [b, b, 0]; while (b - a > 1) { const m = (a + b) >> 1; if (V.zs[m] >= z) a = m; else b = m; } return [a, b, (V.zs[a] - z) / (V.zs[a] - V.zs[b])]; };
    V.px = (i, r, c) => { const S = sl[i]; return S.px[(fy ? rows - 1 - r : r) * cols + (fx ? cols - 1 - c : c)] * S.slope + S.icpt; };
    // HU at a point in millimetres, straight-line between the neighbours in all three directions
    V.hu = (x, y, ia, ib, wz) => {
      let c = (x - V.xs0) / psc, r = (y - V.ys0) / psr;
      if (c < 0) c = 0; else if (c > cols - 1.001) c = cols - 1.001; if (r < 0) r = 0; else if (r > rows - 1.001) r = rows - 1.001;
      const c0 = c | 0, r0 = r | 0, dc = c - c0, dr = r - r0;
      const g = i => { const S = sl[i], p = S.px, ra = (fy ? rows - 1 - r0 : r0) * cols, rb = (fy ? rows - 2 - r0 : r0 + 1) * cols, ca = fx ? cols - 1 - c0 : c0, cb = fx ? cols - 2 - c0 : c0 + 1;
        return ((p[ra + ca] * (1 - dc) + p[ra + cb] * dc) * (1 - dr) + (p[rb + ca] * (1 - dc) + p[rb + cb] * dc) * dr) * S.slope + S.icpt; };
      return wz > 0 && ib !== ia ? g(ia) * (1 - wz) + g(ib) * wz : g(ia);
    };
    return V;
  }
  // a square patch in the app's grey scale, n by n, mm millimetres to a pixel, centred at (xc, yc), at height z; each pixel is the mean of four points
  function patch(V, xc, yc, z, n, mm, out) {
    const [ia, ib, wz] = V.at(z), q = mm / 4;
    for (let v = 0; v < n; v++) { const y = yc + (v - (n - 1) / 2) * mm; for (let u = 0; u < n; u++) { const x = xc + (u - (n - 1) / 2) * mm;
      out[v * n + u] = (toneA(V.hu(x - q, y - q, ia, ib, wz)) + toneA(V.hu(x + q, y - q, ia, ib, wz)) + toneA(V.hu(x - q, y + q, ia, ib, wz)) + toneA(V.hu(x + q, y + q, ia, ib, wz))) / 4; } }
    return out;
  }
  // how alike a cut-out and a patch are, at each shift of the cut-out inside the (larger) patch: 1 is identical but for brightness and contrast
  function nccMap(t, n, p, N, out) {
    let st = 0, stt = 0; for (let i = 0; i < n * n; i++) { st += t[i]; stt += t[i] * t[i]; }
    const m = n * n, vt = stt - st * st / m, S = N - n + 1;
    for (let dy = 0; dy < S; dy++) for (let dx = 0; dx < S; dx++) {
      let sp = 0, spp = 0, spt = 0;
      for (let y = 0; y < n; y++) { const po = (dy + y) * N + dx, to = y * n; for (let x = 0; x < n; x++) { const a = p[po + x]; sp += a; spp += a * a; spt += a * t[to + x]; } }
      const vp = spp - sp * sp / m, cv = spt - sp * st / m;
      out[dy * S + dx] = vp > 1e-6 && vt > 1e-6 ? cv / Math.sqrt(vp * vt) : 0;
    }
    return S;
  }

  /* ---------- where the app's cut-outs lie in the scan ---------- */
  function coarse(V, A, i0, i1) {
    const d = A.d, sl = d.sl, n = A.n, F = A.F, Y = sl.Y;
    let kA = 0; for (let k = 1; k < n; k++) if (Math.abs(Y[k]) < Math.abs(Y[kA])) kA = k;
    const hasC = k => sl.c[k] && sl.c[k].length > 0;
    let ka = 0, kb = n - 1; while (ka < kA && !hasC(ka)) ka++; while (kb > kA && !hasC(kb)) kb--;
    const anchors = Array.from(new Set([kA, ka, Math.round((ka + kA) / 2), Math.round((3 * ka + kA) / 4), Math.round((ka + 3 * kA) / 4), kb])).sort((a, b) => a - b);
    // coarse: the carina cut-out against every slice of the upper chest, at about 2 mm to a pixel
    let nc = 16; for (const c of [24, 32, 48]) if (Math.abs(F / c - 2) < Math.abs(F / nc - 2)) nc = c;
    const cs = F / nc, tA = tileAt(A.tiles[kA], A.cut, nc);
    const mid = []; for (let i = i0; i < i1; i++) mid.push(V.sl[i].L.cx); mid.sort((a, b) => a - b);
    const cxm = V.xs0 + (V.fx ? V.cols - 1 - mid[mid.length >> 1] : mid[mid.length >> 1]) * V.psc;
    const gx0 = cxm - 75, gw = Math.round(150 / cs), gy0 = V.ys0, gh = Math.floor((V.rows - 1) * V.psr / cs);
    const g = new Float32Array(gw * gh), cnt = new Uint16Array(gw * gh), map = new Float32Array((gw - nc + 1) * (gh - nc + 1)), cands = [];
    const c0 = clamp(Math.floor((gx0 - V.xs0) / V.psc), 0, V.cols - 1), c1 = clamp(Math.ceil((gx0 + gw * cs - V.xs0) / V.psc), 0, V.cols - 1);
    const dzq = []; for (let i = 1; i < V.n; i++) dzq.push(V.zs[i - 1] - V.zs[i]); dzq.sort((a, b) => a - b);
    const stepC = Math.max(1, Math.round(1.5 / (dzq[dzq.length >> 1] || 2)));
    for (let i = i0; i < i1; i += stepC) {
      g.fill(0); cnt.fill(0);
      for (let r = 0; r < V.rows; r++) { const gy = Math.floor((V.ys0 + r * V.psr - gy0) / cs); if (gy < 0 || gy >= gh) continue;
        for (let c = c0; c <= c1; c++) { const gx = Math.floor((V.xs0 + c * V.psc - gx0) / cs); if (gx < 0 || gx >= gw) continue; g[gy * gw + gx] += toneA(V.px(i, r, c)); cnt[gy * gw + gx]++; } }
      for (let q = 0; q < g.length; q++) if (cnt[q]) g[q] /= cnt[q];
      // nccMap wants a square patch: run it over the rows in bands of the patch's width
      let best = -2, bx = 0, by = 0;
      const S = gw - nc + 1, T = gh - nc + 1;
      let st = 0, stt = 0; for (let q = 0; q < nc * nc; q++) { st += tA[q]; stt += tA[q] * tA[q]; }
      const m = nc * nc, vt = stt - st * st / m;
      for (let dy = 0; dy < T; dy++) for (let dx = 0; dx < S; dx++) {
        let sp = 0, spp = 0, spt = 0;
        for (let y = 0; y < nc; y++) { const po = (dy + y) * gw + dx, to = y * nc; for (let x = 0; x < nc; x++) { const a = g[po + x]; sp += a; spp += a * a; spt += a * tA[to + x]; } }
        const vp = spp - sp * sp / m, cv = spt - sp * st / m, v = vp > 1e-6 && vt > 1e-6 ? cv / Math.sqrt(vp * vt) : 0;
        if (v > best) { best = v; bx = dx; by = dy; }
      }
      cands.push({ i, ncc: best, x: gx0 + (bx + nc / 2) * cs, y: gy0 + (by + nc / 2) * cs });
    }
    cands.sort((a, b) => b.ncc - a.ncc);
    const top = []; for (const c of cands) { if (top.every(t => Math.abs(t.i - c.i) > 2 * stepC)) top.push(c); if (top.length === 3) break; }
    return { kA, anchors, cs, top };
  }
  // fine: several cut-outs together, the height in steps down to a sixteenth of a millimetre, the place to a fraction of a pixel
  function fine(V, A, C) {
    const d = A.d, sl = d.sl, n = A.n, F = A.F, Y = sl.Y, kA = C.kA, anchors = C.anchors, top = C.top, cs = C.cs;
    const fit = (t0) => {
      let zc = V.zs[t0.i] - Y[kA], x0 = t0.x - sl.X[kA], y0 = t0.y + sl.Z[kA], score = -2;
      const pass = (nres, mrg, dzs) => {
        const mm = F / nres, N = nres + 2 * mrg, S = 2 * mrg + 1, P = new Float32Array(N * N), M = new Float32Array(S * S), tl = anchors.map(k => tileAt(A.tiles[k], A.cut, nres));
        let bestZ = 0, bestS = -2, bestMap = null;
        for (const dz of dzs) {
          const acc = new Float32Array(S * S);
          anchors.forEach((k, j) => { patch(V, x0 + sl.X[k], y0 - sl.Z[k], zc + dz + Y[k], N, mm, P); nccMap(tl[j], nres, P, N, M); for (let q = 0; q < S * S; q++) acc[q] += M[q] / anchors.length; });
          let mx = -2; for (let q = 0; q < S * S; q++) if (acc[q] > mx) mx = acc[q];
          if (mx > bestS) { bestS = mx; bestZ = dz; bestMap = acc; }
        }
        let q = 0; for (let j = 1; j < S * S; j++) if (bestMap[j] > bestMap[q]) q = j;
        const qx = q % S, qy = (q - qx) / S; let sx = qx - mrg, sy = qy - mrg;
        const par = (a, b, c) => { const dd = a - 2 * b + c; return Math.abs(dd) > 1e-9 ? clamp(0.5 * (a - c) / dd, -0.5, 0.5) : 0; };
        if (qx > 0 && qx < S - 1) sx += par(bestMap[q - 1], bestMap[q], bestMap[q + 1]);
        if (qy > 0 && qy < S - 1) sy += par(bestMap[q - S], bestMap[q], bestMap[q + S]);
        zc += bestZ; x0 += sx * mm; y0 += sy * mm; score = bestS;
      };
      const dzSrc = Math.abs(V.zs[Math.min(t0.i + 1, V.n - 1)] - V.zs[Math.max(t0.i - 1, 0)]) / 2 || 2;
      const r1 = []; for (let z = -1.5 * dzSrc; z <= 1.5 * dzSrc + 1e-6; z += 0.5) r1.push(z);
      pass(48, 6, r1);
      const r2 = []; for (let z = -0.75; z <= 0.751; z += 0.125) r2.push(z);
      pass(64, 4, r2);
      const r3 = []; for (let z = -0.25; z <= 0.251; z += 0.0625) r3.push(z);
      pass(96, 3, r3);
      return { zc, x0, y0, score, from: t0.i, coarse: +t0.ncc.toFixed(3) };
    };
    let best = null; const tried = [];
    for (const t of top) { const f = fit(t); tried.push({ i: f.from, coarse: f.coarse, score: +f.score.toFixed(4) }); if (!best || f.score > best.score) best = f; }
    // every level against its cut-out, with no shift allowed
    const P = new Float32Array(96 * 96), M = new Float32Array(1), ncc = [];
    for (let k = 0; k < n; k++) { patch(V, best.x0 + sl.X[k], best.y0 - sl.Z[k], best.zc + Y[k], 96, F / 96, P); nccMap(tileAt(A.tiles[k], A.cut, 96), 96, P, 96, M); ncc.push(Math.round(M[0] * 1000)); }
    best.kA = kA; best.anchors = anchors; best.ncc = ncc; best.tried = tried; best.cs = +cs.toFixed(3);
    return best;
  }

  /* ---------- the slices the app needs ---------- */
  // area weights for one direction: output pixel u takes source pixels from a to b with weights w
  function areaW(src0, step, nOut, nSrc) {
    const st = new Int32Array(nOut), ws = [];
    for (let u = 0; u < nOut; u++) {
      const a = src0 + u * step, b = a + step; let i0 = Math.floor(a + 0.5), i1 = Math.floor(b + 0.5 - 1e-9); const w = [];
      for (let i = i0; i <= i1; i++) { const lo = Math.max(a, i - 0.5), hi = Math.min(b, i + 0.5); w.push(Math.max(0, hi - lo) / step); }
      st[u] = i0; ws.push(Float32Array.from(w));
    }
    return { st, ws, nSrc };
  }
  function slices(V, A, reg, i0, i1) {
    const d = A.d, sl = d.sl, n = A.n, Y = sl.Y, zTop = reg.zc + Y[0], zBot = reg.zc + Y[n - 1];
    // the trunk's box over the slices that take part
    let bx0 = 1e9, bx1 = -1, by0 = 1e9, by1 = -1;
    for (let i = 0; i < V.n; i++) { const S = V.sl[i]; if (S.z > zTop + 3 || S.z < zBot - 3) continue; const L = S.L;
      const a = V.fx ? V.cols - 1 - L.x1 : L.x0, b = V.fx ? V.cols - 1 - L.x0 : L.x1, c = V.fy ? V.rows - 1 - L.y1 : L.y0, e = V.fy ? V.rows - 1 - L.y0 : L.y1;
      if (a < bx0) bx0 = a; if (b > bx1) bx1 = b; if (c < by0) by0 = c; if (e > by1) by1 = e; }
    if (bx1 < 0) { bx0 = 0; bx1 = V.cols - 1; by0 = 0; by1 = V.rows - 1; }
    // in millimetres, with a margin, kept inside the picture
    let xL = V.xs0 + (bx0 - 0.5) * V.psc - MARGIN_MM, xR = V.xs0 + (bx1 + 0.5) * V.psc + MARGIN_MM, yT = V.ys0 + (by0 - 0.5) * V.psr - MARGIN_MM, yB = V.ys0 + (by1 + 0.5) * V.psr + MARGIN_MM;
    xL = Math.max(xL, V.xs0 - 0.5 * V.psc); xR = Math.min(xR, V.xs0 + (V.cols - 0.5) * V.psc); yT = Math.max(yT, V.ys0 - 0.5 * V.psr); yB = Math.min(yB, V.ys0 + (V.rows - 0.5) * V.psr);
    const mm = Math.max(V.psc, V.psr, (xR - xL) / MAXPX, (yB - yT) / MAXPX), W = Math.max(8, Math.floor((xR - xL) / mm)), H = Math.max(8, Math.floor((yB - yT) / mm));
    const xc = (xL + xR) / 2, yc = (yT + yB) / 2; xL = xc - W * mm / 2; yT = yc - H * mm / 2;
    const wx = areaW((xL - V.xs0) / V.psc, mm / V.psc, W, V.cols), wy = areaW((yT - V.ys0) / V.psr, mm / V.psr, H, V.rows);
    const cA = clamp(wx.st[0], 0, V.cols - 1), cB = clamp(wx.st[W - 1] + wx.ws[W - 1].length - 1, 0, V.cols - 1), rA = clamp(wy.st[0], 0, V.rows - 1), rB = clamp(wy.st[H - 1] + wy.ws[H - 1].length - 1, 0, V.rows - 1);
    const sw = cB - cA + 1, sh = rB - rA + 1, acc = new Float32Array(sw * sh), tmp = new Float32Array(sh * W);
    const gr = Math.ceil(n / GCOLS), cn = new OffscreenCanvas(GCOLS * W, gr * H), cx = cn.getContext('2d'), im = cx.createImageData(GCOLS * W, gr * H), D = im.data;
    for (let q = 3; q < D.length; q += 4) D[q] = 255;
    // each level: a blend of the slices within reach of its height (straight-line between neighbours; a little wider where the slices are under 1 mm apart)
    const dzs = []; for (let i = 1; i < V.n; i++) dzs.push(V.zs[i - 1] - V.zs[i]); dzs.sort((a, b) => a - b); const dzSrc = dzs[dzs.length >> 1], reach = Math.max(dzSrc, 1.0);
    const cover = [];
    for (let k = 0; k < n; k++) {
      const z = reg.zc + Y[k], use = []; let tot = 0;
      for (let i = 0; i < V.n; i++) { const w = 1 - Math.abs(V.zs[i] - z) / reach; if (w > 0.001) { use.push([i, w]); tot += w; } }
      if (!use.length) { const [ia] = V.at(z); use.push([ia, 1]); tot = 1; }
      cover.push(z <= V.zs[0] + 0.01 && z >= V.zs[V.n - 1] - 0.01 ? 1 : 0);
      acc.fill(0);
      for (const [i, w0] of use) { const S = V.sl[i], p = S.px, w = w0 / tot * S.slope, off = w0 / tot * S.icpt;
        for (let r = 0; r < sh; r++) { const ro = (V.fy ? V.rows - 1 - (rA + r) : rA + r) * V.cols, ao = r * sw;
          if (V.fx) for (let c = 0; c < sw; c++) acc[ao + c] += p[ro + V.cols - 1 - (cA + c)] * w + off; else for (let c = 0; c < sw; c++) acc[ao + c] += p[ro + cA + c] * w + off; } }
      // across, then down
      for (let r = 0; r < sh; r++) for (let u = 0; u < W; u++) { const s0 = wx.st[u], w = wx.ws[u]; let s = 0; for (let j = 0; j < w.length; j++) s += acc[r * sw + clamp(s0 + j, cA, cB) - cA] * w[j]; tmp[r * W + u] = s; }
      const gx = (k % GCOLS) * W, gy = Math.floor(k / GCOLS) * H;
      for (let v = 0; v < H; v++) { const s0 = wy.st[v], w = wy.ws[v]; for (let u = 0; u < W; u++) { let s = 0; for (let j = 0; j < w.length; j++) s += tmp[(clamp(s0 + j, rA, rB) - rA) * W + u] * w[j];
        const t = Math.round(LUT_T[clamp(Math.round(s) + 1100, 0, 4199)]), o = ((gy + v) * im.width + gx + u) * 4; D[o] = D[o + 1] = D[o + 2] = t; } }
    }
    cx.putImageData(im, 0, 0);
    // the box in the app's frame: X to the child's left, Z to the front
    return { cn, W, H, mm, X0: xL - reg.x0, Z0: -(yT - reg.y0), cols: GCOLS, rows: gr, cover, dzSrc, reach, torso: [bx0, bx1, by0, by1] };
  }

  /* ---------- one child ---------- */
  async function one(s, slot) {
    const t1 = Date.now(), id = String(s.pid).split('-').pop();
    slot.id = id; slot.mb = 0; slot.step = 'download';
    const [z, A] = await Promise.all([fetchZip(s.uid, slot), appData(id)]);
    const tFetch = Date.now() - t1; slot.step = 'read';
    const ents = zipEntries(z).filter(e => e.us > 2000 && !/\.(txt|csv|xml|json|html?)$/i.test(e.name) && !/LICENSE/i.test(e.name));
    const tot = ents.reduce((a, e) => a + e.us, 0), cache = tot < 260e6;
    const sl = []; let first = null;
    for (const e of ents) {
      const b = await inflate(z, e), m = dicom(b);
      if (m.bad) throw new Error(m.bad);
      if (!m.pix || !m.rows || !m.cols || !m.ipp || !m.ps || m.bits !== 16) continue;
      if (m.iop && (Math.abs(m.iop[0]) < 0.9 || Math.abs(m.iop[4]) < 0.9)) continue;
      if (m.pixLen < m.rows * m.cols * 2) continue;
      if (!first) first = m;
      if (m.rows !== first.rows || m.cols !== first.cols) continue;
      const px = pixels(b, m), slope = m.slope || 1, icpt = m.icpt || 0;
      sl.push({ e, z: m.ipp[2], L: look(px, m.rows, m.cols, slope, icpt), px: cache ? px : null, slope, icpt });
    }
    if (sl.length < 20) throw new Error('only ' + sl.length + ' usable slices of ' + ents.length);
    sl.sort((a, c) => c.z - a.z);
    const dzs = []; for (let i = 1; i < sl.length; i++) dzs.push(Math.abs(sl[i - 1].z - sl[i].z)); dzs.sort((a, c) => a - c); const dz = dzs[dzs.length >> 1] || 1;
    const n = sl.length, kk = Math.max(1, Math.round(3 / dz)), sm = new Float64Array(n);
    for (let i = 0; i < n; i++) { let a = 0, c = 0; for (let j = Math.max(0, i - kk); j <= Math.min(n - 1, i + kk); j++) { a += sl[j].L.share; c++; } sm[i] = a / c; }
    let pk = 0; for (let i = 1; i < n; i++) if (sm[i] > sm[pk]) pk = i;
    const peak = sm[pk], thr = Math.max(0.06, 0.25 * peak); let f = pk, l = pk;
    while (f > 0 && sm[f - 1] > thr) f--; while (l < n - 1 && sm[l + 1] > thr) l++;
    const lungMM = (l - f + 1) * dz;
    const rec = { id, pid: s.pid, uid: s.uid, v: R.v, zipMB: +(z.length / 1e6).toFixed(1), patient: first.patient || '', age: first.age || '', sex: first.sex || '', weight: first.weight || '', ps: first.ps, iop: first.iop || [1, 0, 0, 0, 1, 0], ipp0: first.ipp,
      thick: first.thick || '', pos: first.pos || '', kernel: first.kernel || '', contrast: first.contrast || '', maker: first.maker || '', ts: first.ts, total: n, dzScan: +dz.toFixed(4), zTopScan: sl[0].z, zBotScan: sl[n - 1].z,
      firstLung: f, lastLung: l, lungMM: Math.round(lungMM), peak: +peak.toFixed(2), rows: first.rows, cols: first.cols, tFetch: Math.round(tFetch / 1000), who: A.d.who, levels: A.n, appDz: A.d.dz };
    if (lungMM < 40 || peak < 0.15) { rec.status = 'no chest'; return rec; }
    // the part of the scan the search looks in: from a little above the lungs to six tenths of the way down them
    const i0 = Math.max(0, f - Math.round(60 / dz)), i1 = Math.min(n, f + Math.round(0.6 * (l - f + 1)) + Math.round(10 / dz));
    slot.step = 'match';
    for (let i = 0; i < n; i++) { const S = sl[i]; if (i >= i0 && i < i1) { if (!S.px) { const b = await inflate(z, S.e); S.px = pixels(b, dicom(b)); } } else S.px = null; }
    const V = Vol(sl, first), C = coarse(V, A, i0, i1), YY = A.d.sl.Y, pad = 3 * Math.max(dz, 1) + 4;
    // the fine fit reads every level of each candidate: bring in the slices they reach
    for (let i = 0; i < n; i++) { const S = sl[i]; if (S.px) continue; if (C.top.some(t => { const zc = sl[t.i].z - YY[C.kA]; return S.z <= zc + YY[0] + pad && S.z >= zc + YY[A.n - 1] - pad; })) { const b = await inflate(z, S.e); S.px = pixels(b, dicom(b)); } }
    const reg = fine(V, A, C);
    // the levels may reach above the search's part: bring in every slice they need
    const zHi = reg.zc + A.d.sl.Y[0] + 2 * Math.max(dz, 1), zLo = reg.zc + A.d.sl.Y[A.n - 1] - 2 * Math.max(dz, 1);
    for (let i = 0; i < n; i++) { const S = sl[i]; if (S.z <= zHi && S.z >= zLo) { if (!S.px) { const b = await inflate(z, S.e); S.px = pixels(b, dicom(b)); } } else S.px = null; }
    slot.step = 'slices';
    const G = slices(V, A, reg, i0, i1);
    const blob = await G.cn.convertToBlob({ type: 'image/webp', quality: QUAL });
    const srt = reg.ncc.slice().sort((a, b) => a - b);
    Object.assign(rec, { status: 'ok', zc: +reg.zc.toFixed(3), x0: +reg.x0.toFixed(3), y0: +reg.y0.toFixed(3), score: +reg.score.toFixed(4), ncc: reg.ncc, nccMin: srt[0], nccMed: srt[srt.length >> 1], kA: reg.kA, anchors: reg.anchors, tried: reg.tried,
      tone: [TX, TY], qual: QUAL, W: G.W, H: G.H, mm: +G.mm.toFixed(5), X0: +G.X0.toFixed(3), Z0: +G.Z0.toFixed(3), gcols: G.cols, grows: G.rows, cover: G.cover, reach: +G.reach.toFixed(3), torso: G.torso, fx: V.fx ? 1 : 0, fy: V.fy ? 1 : 0, kb: Math.round(blob.size / 1024), tAll: Math.round((Date.now() - t1) / 1000) });
    rec.blob = blob;
    if (R.keepIds && R.keepIds.indexOf(id) >= 0) R.keep[id] = { rec, cn: G.cn, A };
    return rec;
  }

  /* ---------- packing and saving ---------- */
  async function add(rec) {
    const blob = rec.blob; delete rec.blob;
    const hj = new TextEncoder().encode(JSON.stringify(rec)), hl = new Uint8Array(4), bl = new Uint8Array(4);
    new DataView(hl.buffer).setUint32(0, hj.length, true); new DataView(bl.buffer).setUint32(0, blob ? blob.size : 0, true);
    R.pieces.push(new Blob(blob ? [hl, hj, bl, blob] : [hl, hj, bl])); R.pieceBytes += 8 + hj.length + (blob ? blob.size : 0); R.recs.push(rec);
  }
  R.finish = name => {
    if (R.part && R.part.url) URL.revokeObjectURL(R.part.url);
    const blob = new Blob([new TextEncoder().encode('KIDSCT06'), ...R.pieces], { type: 'application/octet-stream' });
    R.part = { name, size: blob.size, blob, url: URL.createObjectURL(blob), n: R.pieces.length };
    let a = document.getElementById('__save');
    if (!a) { a = document.createElement('a'); a.id = '__save'; a.style.cssText = 'position:fixed;left:8px;top:8px;width:460px;height:48px;background:#1b7f3b;color:#fff;font:16px/48px sans-serif;text-align:center;text-decoration:none;z-index:99999'; document.body.appendChild(a); }
    a.href = R.part.url; a.download = name; a.textContent = 'Save ' + name + ' (' + (blob.size / 1e6).toFixed(0) + ' MB)';
    return { name, mb: +(blob.size / 1e6).toFixed(1), n: R.pieces.length };
  };
  R.unbutton = () => { const a = document.getElementById('__save'); if (a) a.remove(); };
  R.start = async (list, workers) => {
    if (R.state === 'running') return 'already running';
    if (list) { R.order = list.slice(); R.i = 0; }
    R.state = 'running'; R.t0 = R.t0 || Date.now(); R.stop = false;
    const work = async w => {
      const slot = R.cur[w] = {};
      for (;;) {
        if (R.stop) return;
        const k = R.i++; if (k >= R.order.length) { R.cur[w] = null; return; }
        const s = R.order[k]; let rec;
        try { rec = await one(s, slot); } catch (e) { rec = { id: String(s.pid).split('-').pop(), pid: s.pid, uid: s.uid, status: 'error', reason: String((e && e.message) || e).slice(0, 200) }; }
        if (rec.status === 'ok') R.nOk++; else R.nErr++;
        const line = rec.id + ' ' + rec.status + (rec.status === 'ok' ? ' ' + rec.who + ' | scan ' + rec.sex + ' ' + rec.age + ' | ncc med ' + rec.nccMed + ' min ' + rec.nccMin + ' | ' + rec.levels + ' levels ' + rec.W + 'x' + rec.H + ' ' + rec.kb + ' KB | dz ' + rec.dzScan + ' | ' + rec.zipMB + ' MB in ' + rec.tFetch + 's, all ' + rec.tAll + 's' : ' ' + (rec.reason || ''));
        try { await add(rec); } catch (e) { say('pack failed ' + rec.id + ': ' + String(e).slice(0, 80)); }
        R.done.push(rec.id); say(line);
      }
    };
    await Promise.all(Array.from({ length: workers || 1 }, (_, w) => work(w)));
    if (R.stop) { R.state = 'paused'; say('paused'); return 'paused'; }
    R.state = 'done'; say('all done: ' + R.nOk + ' ok, ' + R.nErr + ' not'); return 'done';
  };
  R.status = () => ({ state: R.state, done: R.done.length, of: R.order.length, ok: R.nOk, bad: R.nErr, gotGB: +(R.live / 1e9).toFixed(2), min: +((Date.now() - (R.t0 || Date.now())) / 60000).toFixed(1), packedMB: +(R.pieceBytes / 1e6).toFixed(1),
    cur: Object.values(R.cur).filter(Boolean).map(c => c.id + ':' + c.step + ':' + c.mb), last: R.log.slice(-3) });

  /* ---------- looking at a kept child on the page (for checking before the full run) ---------- */
  R.show = (id, mode, page, opt) => {
    const K = R.keep[id]; if (!K) return 'not kept: ' + id;
    const rec = K.rec, A = K.A, sl = A.d.sl, n = A.n, VW = 1024, VH = 768; opt = opt || {};
    let c = document.getElementById('__view');
    if (!c) { document.body.innerHTML = ''; document.body.style.cssText = 'margin:0;background:#000;overflow:hidden'; c = document.createElement('canvas'); c.id = '__view'; c.width = VW; c.height = VH; c.style.cssText = 'position:fixed;left:0;top:0;width:' + VW + 'px;height:' + VH + 'px;image-rendering:pixelated'; document.body.appendChild(c); }
    const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, VW, VH); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    const src = k => [(k % rec.gcols) * rec.W, Math.floor(k / rec.gcols) * rec.H, rec.W, rec.H];
    const outline = (k, ox, oy, s) => { // the app's own outline for this level, drawn where it falls on the slice
      x.strokeStyle = '#6CCFF6'; x.lineWidth = 1.2;
      (sl.c[k] || []).forEach(p => { x.beginPath(); for (let j = 0; j < p.length; j += 2) { const X = sl.X[k] + p[j] / 10, Z = sl.Z[k] - p[j + 1] / 10, u = (X - rec.X0) / rec.mm, v = (rec.Z0 - Z) / rec.mm; if (j) x.lineTo(ox + u * s, oy + v * s); else x.moveTo(ox + u * s, oy + v * s); } x.closePath(); x.stroke(); });
    };
    if (mode === 'raw') { // the slices as they travel, at their own size, as many as fit
      const tw = opt.tw || rec.W, th = Math.round(rec.H * tw / rec.W), cols = Math.floor(VW / tw), rows = Math.floor(VH / th), per = cols * rows, k0 = (page || 0) * per; x.imageSmoothingEnabled = tw !== rec.W;
      for (let j = 0; j < per && k0 + j < n; j++) { const s = src(k0 + j); x.drawImage(K.cn, s[0], s[1], s[2], s[3], (j % cols) * tw, Math.floor(j / cols) * th, tw, th); }
      return { per, pages: Math.ceil(n / per), cols, rows, tw, th, k0 };
    }
    if (mode === 'one') { // one level as large as fits, with the outline
      const k = page || 0, s = Math.min(VW / rec.W, VH / rec.H), a = src(k); x.drawImage(K.cn, a[0], a[1], a[2], a[3], 0, 0, rec.W * s, rec.H * s); if (!opt.bare) outline(k, 0, 0, s);
      x.fillStyle = '#fff'; x.font = '15px sans-serif'; x.fillText(id + '  level ' + k + '  Y ' + sl.Y[k] + ' mm  ncc ' + rec.ncc[k] / 1000, 8, VH - 10); return { k, s };
    }
    // all levels on one screen, each with its outline and its likeness score
    const cols = Math.ceil(Math.sqrt(n * (VW / VH) * (rec.H / rec.W))), rows = Math.ceil(n / cols), s = Math.min(VW / (cols * rec.W), VH / (rows * rec.H));
    for (let k = 0; k < n; k++) { const a = src(k), ox = (k % cols) * rec.W * s, oy = Math.floor(k / cols) * rec.H * s; x.drawImage(K.cn, a[0], a[1], a[2], a[3], ox, oy, rec.W * s, rec.H * s); if (!opt.bare) outline(k, ox, oy, s);
      x.fillStyle = rec.ncc[k] < 900 ? '#ff6a55' : '#fff'; x.font = '11px sans-serif'; x.fillText(k + ': ' + sl.Y[k] + '  ' + rec.ncc[k], ox + 3, oy + 12); }
    return { cols, rows, s: +s.toFixed(3) };
  };
  // the app's own cut-outs beside the same squares cut from the scan, six levels
  R.pairs = id => {
    const K = R.keep[id]; if (!K) return 'not kept: ' + id;
    R.show(id, 'raw', 9999); const c = document.getElementById('__view'), x = c.getContext('2d'), A = K.A, rec = K.rec, sl = A.d.sl, n = A.n, T = 160;
    x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 768); x.imageSmoothingEnabled = true;
    const ks = [0, Math.round(n * 0.2), Math.round(n * 0.4), Math.round(n * 0.6), rec.kA, n - 1], tc = new OffscreenCanvas(A.cut, A.cut), tx = tc.getContext('2d');
    ks.forEach((k, j) => {
      const im = tx.createImageData(A.cut, A.cut), t = A.tiles[k]; for (let q = 0; q < t.length; q++) { im.data[q * 4] = im.data[q * 4 + 1] = im.data[q * 4 + 2] = t[q]; im.data[q * 4 + 3] = 255; } tx.putImageData(im, 0, 0);
      x.drawImage(tc, 0, 0, A.cut, A.cut, j * (T + 8), 20, T, T);
      // the same square from the travelling slice: centred on the airway's centre at this level, F millimetres across
      const u = (sl.X[k] - rec.X0) / rec.mm, v = (rec.Z0 - sl.Z[k]) / rec.mm, h = A.F / rec.mm / 2, sx = (k % rec.gcols) * rec.W, sy = Math.floor(k / rec.gcols) * rec.H;
      x.save(); x.beginPath(); x.rect(j * (T + 8), 20 + T + 30, T, T); x.clip();
      const sc = T / (2 * h); x.drawImage(K.cn, sx, sy, rec.W, rec.H, j * (T + 8) - (u - h) * sc, 20 + T + 30 - (v - h) * sc, rec.W * sc, rec.H * sc); x.restore();
      x.fillStyle = '#fff'; x.font = '12px sans-serif'; x.fillText('level ' + k + '  Y ' + sl.Y[k] + '  ncc ' + rec.ncc[k], j * (T + 8), 14);
    });
    x.fillStyle = '#fff'; x.font = '13px sans-serif'; x.fillText('top row: the app\'s own cut-outs; bottom row: the same squares from the downloaded scan (' + id + ')', 0, 20 + 2 * T + 60);
    return ks;
  };
  window.__installed = 'installed v' + R.v;
})();
