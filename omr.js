/* Toto Bar - lettura delle schedine dalla foto (sul telefono, senza internet).
 *
 * 1. Nella foto si cercano i marcatori neri stampati agli angoli di ogni schedina
 *    (quadratini in alto, rettangoli 2:1 in basso): bastano loro per trovare ogni schedina,
 *    anche se nella foto ce ne sono diverse (un foglio intero).
 * 2. La schedina viene "ridisegnata" in una pagina invisibile per sapere in millimetri dove
 *    stanno marcatori, QR, caselle 1 X 2 e spazio del bonus; i quattro marcatori danno la
 *    prospettiva, e ogni riga viene poi riallineata sui bordi stampati delle sue caselle
 *    (la carta non e' mai perfettamente piatta).
 * 3. Il QR viene "raddrizzato" e ingrandito prima di leggerlo: cosi' si legge anche quando
 *    nella foto e' piccolo.
 * 4. In ogni casella si misura la penna: il colore (penna blu, rossa...) e lo scuro in piu'
 *    rispetto alle caselle vuote della stessa colonna (le lettere 1 X 2 stampate in grigio
 *    sono uguali in tutte le righe e quindi non contano).
 * Quello che non e' sicuro resta vuoto: il giocatore lo completa a mano. */
(function () {
  'use strict';
  const MM = 96 / 25.4;
  const SIGNS = ['1', 'X', '2'];
  const layouts = new Map();
  let last = null;

  /* ---------- Posizioni sulla schedina (mm dal bordo in alto a sinistra) ---------- */
  function measure(round, perPage, orientation = 'portrait', fixedScale) {
    const key = [perPage, round.fixtures.length, orientation, fixedScale || 'auto'].join('|');
    if (layouts.has(key)) return layouts.get(key);
    const sheet = TB.ticketSheetLayout(perPage, orientation, fixedScale);
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    // stesso carattere e interlinea della pagina di stampa, qualunque sia la pagina che misura
    host.style.cssText = 'position:absolute;left:-12000px;top:0;pointer-events:none;font:15px/1.55 var(--sans);letter-spacing:normal';
    host.innerHTML = `<section class="paper" data-per-page="${perPage}" data-orientation="${orientation}" style="${TB.ticketSheetStyle(sheet)}">${TB.ticketHtml(round, 1, perPage, orientation, { scale: fixedScale })}</section>`;
    document.body.appendChild(host);
    try {
      const t = host.querySelector('.t'), o = t.getBoundingClientRect();
      const rect = el => { const r = el.getBoundingClientRect(); return { x: (r.left - o.left) / MM, y: (r.top - o.top) / MM, w: r.width / MM, h: r.height / MM }; };
      const center = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
      const svg = t.querySelector('.t-qr svg'), q = rect(svg);
      const modules = Number((svg.getAttribute('viewBox') || '0 0 29 29').split(/\s+/)[2]) || 29;
      const marks = [...t.querySelectorAll('.t-f')].map(el => { const r = rect(el); return { ...center(r), w: r.w, h: r.h }; });
      const layout = {
        perPage, orientation, scale: sheet.scale, legacy: fixedScale === 1, w: o.width / MM, h: o.height / MM, qrBox: q, qrModules: modules,
        marks, // [alto sx, alto dx, basso sx, basso dx]
        rows: [...t.querySelectorAll('.t-row')].map(row => ({ boxes: [...row.querySelectorAll('.t-b')].map(rect), score: rect(row.querySelector('.t-s')), parts: scoreParts(row.querySelector('.t-s'), rect) }))
      };
      // rapporti usati per riconoscere i marcatori nella foto
      layout.span = marks[3].x - marks[2].x;           // da rettangolo a rettangolo
      layout.height = marks[2].y - marks[0].y;         // da rettangolo a quadratino
      layout.rectW = marks[2].w; layout.sq = marks[0].w;
      layouts.set(key, layout);
      return layout;
    } finally { host.remove(); }
  }

  // Dove stanno nella riga la stella e i due "__" del risultato bonus.
  function scoreParts(el, rect) {
    const tn = el && [...el.childNodes].find(n => n.nodeType === 3 && n.data.includes('__'));
    if (!tn) return null;
    const range = (a, b) => { const r = document.createRange(); r.setStart(tn, a); r.setEnd(tn, b); return rect(r); };
    const i1 = tn.data.indexOf('__'), i2 = tn.data.indexOf('__', i1 + 2), ic = tn.data.indexOf(':');
    if (i1 < 0 || i2 < 0 || ic < 0) return null;
    const star = el.querySelector('span');
    return { star: star ? rect(star) : null, home: range(i1, i1 + 2), colon: range(ic, ic + 1), away: range(i2, i2 + 2) };
  }

  /* ---------- Immagine ---------- */
  function loadPixels(img, maxSide) {
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
    const s = Math.min(1, maxSide / Math.max(w0, h0));
    const c = document.createElement('canvas'); c.width = Math.round(w0 * s); c.height = Math.round(h0 * s);
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height).data, n = c.width * c.height;
    const g = new Uint8ClampedArray(n), chroma = new Uint8ClampedArray(n);
    for (let i = 0, j = 0; j < n; i += 4, j++) {
      const r = d[i], gg = d[i + 1], b = d[i + 2];
      g[j] = (r * 77 + gg * 150 + b * 29) >> 8;
      chroma[j] = Math.max(r, gg, b) - Math.min(r, gg, b);
    }
    return { w: c.width, h: c.height, g, chroma, scale: s, canvas: c, src: img };
  }
  function sample(arr, im, x, y) {
    if (x < 0 || y < 0 || x > im.w - 1.001 || y > im.h - 1.001) return -1;
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * im.w + x0;
    return (arr[i] * (1 - fx) + arr[i + 1] * fx) * (1 - fy) + (arr[i + im.w] * (1 - fx) + arr[i + im.w + 1] * fx) * fy;
  }

  /* ---------- Prospettiva (omografia) ---------- */
  function solve(A, b) {
    const n = b.length;
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return null;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = c + 1; r < n; r++) { const f = A[r][c] / A[c][c]; for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
    }
    const x = new Array(n).fill(0);
    for (let r = n - 1; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k]; x[r] = s / A[r][r]; }
    return x;
  }
  function homography(src, dst) {
    const N = Array.from({ length: 8 }, () => new Array(8).fill(0)), v = new Array(8).fill(0);
    src.forEach((p, i) => {
      const q = dst[i];
      const rows = [[p.x, p.y, 1, 0, 0, 0, -p.x * q.x, -p.y * q.x, q.x], [0, 0, 0, p.x, p.y, 1, -p.x * q.y, -p.y * q.y, q.y]];
      for (const r of rows) for (let a = 0; a < 8; a++) { v[a] += r[a] * r[8]; for (let c = 0; c < 8; c++) N[a][c] += r[a] * r[c]; }
    });
    const h = solve(N, v);
    if (!h || h.some(x => !Number.isFinite(x))) return null;
    return p => { const z = h[6] * p.x + h[7] * p.y + 1; return { x: (h[0] * p.x + h[1] * p.y + h[2]) / z, y: (h[3] * p.x + h[4] * p.y + h[5]) / z }; };
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  // Vicino a un punto la prospettiva e' quasi lineare: x' = X + a*dx + c*dy, y' = Y + b*dx + d*dy (dx, dy in mm).
  function local(H, p) { const C = H(p), X = H({ x: p.x + 1, y: p.y }), Y = H({ x: p.x, y: p.y + 1 }); return { x: p.x, y: p.y, X: C.x, Y: C.y, a: X.x - C.x, b: X.y - C.y, c: Y.x - C.x, d: Y.y - C.y }; }

  /* ---------- 1. Marcatori: macchie nere piene, quadrate o 2:1 ---------- */
  // Buffer riutilizzati tra una foto e l'altra (meno lavoro per il telefono che libera memoria).
  let bufs = null;
  function buffers(n, m) {
    if (!bufs || bufs.n < n || bufs.m < m) bufs = { n, m, sum: new Uint32Array(m), dark: new Uint8Array(n), stack: new Int32Array(n) };
    return bufs;
  }
  function findBlobs(im) {
    const { w, h, g } = im, W1 = w + 1;
    const B = buffers(w * h, W1 * (h + 1)), sum = B.sum, dark = B.dark;
    // soglia locale: piu' scuro della media della zona (ombre e luce non uniforme)
    const R = Math.max(8, Math.round(Math.max(w, h) / 50));
    sum.fill(0, 0, W1);
    for (let y = 0; y < h; y++) { let row = 0; const o = (y + 1) * W1, p = y * W1; sum[o] = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; sum[o + x + 1] = sum[p + x + 1] + row; } }
    const xlo = new Int32Array(w), xhi = new Int32Array(w);
    for (let x = 0; x < w; x++) { xlo[x] = Math.max(0, x - R); xhi[x] = Math.min(w, x + R + 1); }
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1), r0 = y0 * W1, r1 = y1 * W1, dy = y1 - y0, row = y * w;
      for (let x = 0; x < w; x++) {
        const v = g[row + x];
        if (v >= 150) { dark[row + x] = 0; continue; }
        const x0 = xlo[x], x1 = xhi[x];
        const total = sum[r1 + x1] - sum[r0 + x1] - sum[r1 + x0] + sum[r0 + x0];
        // v < media * 0.62, senza divisioni
        dark[row + x] = v * (x1 - x0) * dy < total * 0.62 ? 1 : 0;
      }
    }
    const blobs = [], stack = B.stack, maxArea = (w * h) / 300;
    for (let s = 0; s < w * h; s++) {
      if (dark[s] !== 1) continue;
      let top = 0, area = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, minx = w, maxx = 0, miny = h, maxy = 0;
      stack[top++] = s; dark[s] = 2;
      while (top) {
        const q = stack[--top], x = q % w, y = (q / w) | 0;
        area++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
        if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
        if (x > 0 && dark[q - 1] === 1) { dark[q - 1] = 2; stack[top++] = q - 1; }
        if (x < w - 1 && dark[q + 1] === 1) { dark[q + 1] = 2; stack[top++] = q + 1; }
        if (y > 0 && dark[q - w] === 1) { dark[q - w] = 2; stack[top++] = q - w; }
        if (y < h - 1 && dark[q + w] === 1) { dark[q + w] = 2; stack[top++] = q + w; }
      }
      if (area < 10 || area > maxArea) continue;
      const mx = sx / area, my = sy / area, cxx = sxx / area - mx * mx, cyy = syy / area - my * my, cxy = sxy / area - mx * my;
      const tr = cxx + cyy, det = cxx * cyy - cxy * cxy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
      const l1 = tr / 2 + disc, l2 = Math.max(1e-6, tr / 2 - disc);
      const long = Math.sqrt(12 * l1), short = Math.sqrt(12 * l2), elong = long / short;
      // un rettangolo pieno ha varianza lato^2/12: se l'area e' molto meno di lato x lato, e' vuoto o storto
      const fill = area / (long * short);
      if (fill < 0.72 || fill > 1.25) continue;
      let kind = null;
      if (elong < 1.35) kind = 'sq'; else if (elong > 1.55 && elong < 2.7) kind = 'rect';
      if (!kind) continue;
      const ang = 0.5 * Math.atan2(2 * cxy, cxx - cyy); // direzione del lato lungo
      blobs.push({ x: mx, y: my, area, long, short, kind, dir: { x: Math.cos(ang), y: Math.sin(ang) } });
    }
    return blobs;
  }

  // Trova le schedine: due rettangoli in basso alla distanza giusta + due quadratini sopra.
  function findTickets(im, layoutsList) {
    const blobs = findBlobs(im), rects = blobs.filter(b => b.kind === 'rect'), squares = blobs.filter(b => b.kind === 'sq');
    const found = [];
    for (const L of layoutsList) {
      const ratioSpan = L.span / L.rectW, ratioH = L.height / L.span, ratioSq = L.sq / L.rectW;
      for (let i = 0; i < rects.length; i++) for (let j = 0; j < rects.length; j++) {
        if (i === j) continue;
        const a = rects[i], b = rects[j];
        const sizeRatio = a.long / b.long; if (sizeRatio < 0.7 || sizeRatio > 1.43) continue;
        const d = dist(a, b), rl = (a.long + b.long) / 2, rel = d / rl / ratioSpan;
        if (rel < 0.7 || rel > 1.4) continue;
        const ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
        if (Math.abs(ux * a.dir.x + uy * a.dir.y) < 0.85 || Math.abs(ux * b.dir.x + uy * b.dir.y) < 0.85) continue;
        // a = basso sinistra, b = basso destra: "su" e' la normale verso sinistra
        const up = { x: uy, y: -ux }, hgt = d * ratioH;
        const want = [{ x: a.x + up.x * hgt, y: a.y + up.y * hgt }, { x: b.x + up.x * hgt, y: b.y + up.y * hgt }];
        const sqSize = rl * ratioSq, tol = d * 0.16;
        const pickSq = p => {
          let best = null, bs = Infinity;
          for (const s of squares) {
            const e = dist(s, p); if (e > tol) continue;
            const sr = Math.sqrt(s.area) / sqSize; if (sr < 0.55 || sr > 1.8) continue;
            const sc = e / tol + Math.abs(Math.log(sr));
            if (sc < bs) { bs = sc; best = s; }
          }
          return best && { s: best, sc: bs };
        };
        const tl = pickSq(want[0]), tr = pickSq(want[1]);
        if (!tl || !tr) continue;
        found.push({ layout: L, marks: [tl.s, tr.s, a, b], score: tl.sc + tr.sc + Math.abs(Math.log(rel)) * 2 + Math.abs(Math.log(sizeRatio)) });
      }
    }
    // ogni marcatore appartiene a una sola schedina
    found.sort((p, q) => p.score - q.score);
    const used = new Set(), out = [];
    for (const f of found) {
      if (f.marks.some(m => used.has(m))) continue;
      f.marks.forEach(m => used.add(m)); out.push(f);
    }
    return { tickets: out, blobs: blobs.length };
  }

  /* ---------- 2. QR raddrizzato ---------- */
  // Pezzo della foto originale (a piena risoluzione) attorno a una zona in mm: per i dettagli minuti
  // (moduli del QR, cifre del bonus) la foto ridotta non basta.
  function qrPatch(im, H, L, pad) {
    const q = L.qrBox;
    return fullRes(im, H, { x: q.x - pad, y: q.y - pad, w: q.w + 2 * pad, h: q.h + 2 * pad }, false);
  }
  function fullRes(im, H, z, color) {
    const pts = [[z.x, z.y], [z.x + z.w, z.y], [z.x + z.w, z.y + z.h], [z.x, z.y + z.h]].map(([x, y]) => H({ x, y }));
    if (!im.src || im.scale >= 1) return { im, H };
    const xs = pts.map(p => p.x / im.scale), ys = pts.map(p => p.y / im.scale);
    const W0 = im.src.naturalWidth || im.src.width, H0 = im.src.naturalHeight || im.src.height;
    const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 2), y0 = Math.max(0, Math.floor(Math.min(...ys)) - 2);
    const x1 = Math.min(W0, Math.ceil(Math.max(...xs)) + 2), y1 = Math.min(H0, Math.ceil(Math.max(...ys)) + 2);
    if (x1 - x0 < 8 || y1 - y0 < 8 || (x1 - x0) * (y1 - y0) > 4e6) return { im, H };
    const c = document.createElement('canvas'); c.width = x1 - x0; c.height = y1 - y0;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(im.src, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height).data, g = new Uint8ClampedArray(c.width * c.height);
    const chroma = color ? new Uint8ClampedArray(g.length) : null;
    for (let i = 0, j = 0; j < g.length; i += 4, j++) {
      g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
      if (chroma) chroma[j] = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
    }
    return { im: { w: c.width, h: c.height, g, chroma }, H: p => { const r = H(p); return { x: r.x / im.scale - x0, y: r.y / im.scale - y0 }; } };
  }
  function readQr(im0, H0, L) {
    if (!window.jsQR) return null;
    const q = L.qrBox, pad = q.w * 0.15;
    const sources = [qrPatch(im0, H0, L, pad)];
    if (sources[0].im !== im0) sources.push({ im: im0, H: H0 });
    for (const { im, H } of sources) for (const px of [4, 6, 9]) {
      const n = Math.round(L.qrModules * px * 1.3), out = new Uint8ClampedArray(n * n * 4), mmPer = (q.w + 2 * pad) / n;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const p = H({ x: q.x - pad + (x + 0.5) * mmPer, y: q.y - pad + (y + 0.5) * mmPer });
        let v = sample(im.g, im, p.x, p.y); if (v < 0) v = 255;
        const k = (y * n + x) * 4; out[k] = out[k + 1] = out[k + 2] = v; out[k + 3] = 255;
      }
      const r = jsQR(out, n, n, { inversionAttempts: 'dontInvert' });
      if (r) { const code = TB.readTicketCode(r.data); if (code) return code; }
    }
    return null;
  }

  /* ---------- 3. Righe riallineate sui bordi stampati delle caselle ---------- */
  function paperLevel(im, H, r) {
    const pad = Math.max(r.w, r.h) * 0.45, vals = [];
    for (let a = 0; a < 12; a++) {
      const t = a / 12;
      for (const p of [{ x: r.x - pad + (r.w + 2 * pad) * t, y: r.y - pad }, { x: r.x - pad + (r.w + 2 * pad) * t, y: r.y + r.h + pad }]) {
        const q = H(p), v = sample(im.g, im, q.x, q.y); if (v >= 0) vals.push(v);
      }
    }
    vals.sort((a, b) => a - b);
    return vals.length ? vals[Math.floor(vals.length * 0.8)] : 255;
  }
  // Quanto e' scuro il bordo stampato delle tre caselle spostate di (dx, dy) mm, rispetto all'interno.
  // I punti da controllare si portano nella foto una volta sola; uno spostamento di un millimetro o
  // poco piu' e' quasi uno spostamento rigido, quindi basta sommarlo (molto piu' veloce).
  function rowProbe(im, H, boxes) {
    const ex = [], ey = [], ix = [], iy = [], e = 0.12;
    for (const b of boxes) for (let i = 0; i < 6; i++) {
      const t = (i + 0.5) / 6;
      for (const [p, q] of [
        [{ x: b.x + b.w * t, y: b.y + e }, { x: b.x + b.w * t, y: b.y + b.h * 0.22 }],
        [{ x: b.x + b.w * t, y: b.y + b.h - e }, { x: b.x + b.w * t, y: b.y + b.h * 0.78 }],
        [{ x: b.x + e, y: b.y + b.h * t }, { x: b.x + b.w * 0.22, y: b.y + b.h * t }],
        [{ x: b.x + b.w - e, y: b.y + b.h * t }, { x: b.x + b.w * 0.78, y: b.y + b.h * t }]]) {
        const P = H(p), Q = H(q); ex.push(P.x); ey.push(P.y); ix.push(Q.x); iy.push(Q.y);
      }
    }
    const c = { x: boxes[1].x + boxes[1].w / 2, y: boxes[1].y + boxes[1].h / 2 }, C = H(c), X = H({ x: c.x + 1, y: c.y }), Y = H({ x: c.x, y: c.y + 1 });
    return { ex: Float32Array.from(ex), ey: Float32Array.from(ey), ix: Float32Array.from(ix), iy: Float32Array.from(iy), j: [X.x - C.x, X.y - C.y, Y.x - C.x, Y.y - C.y] };
  }
  function probeFit(im, pr, dx, dy) {
    const ox = pr.j[0] * dx + pr.j[2] * dy, oy = pr.j[1] * dx + pr.j[3] * dy, g = im.g, W = im.w, mx = im.w - 1.001, my = im.h - 1.001;
    let edge = 0, inner = 0;
    for (let k = 0; k < pr.ex.length; k++) {
      const a = pr.ex[k] + ox, b = pr.ey[k] + oy, c = pr.ix[k] + ox, d = pr.iy[k] + oy;
      if (a < 0 || b < 0 || c < 0 || d < 0 || a > mx || b > my || c > mx || d > my) continue;
      let x0 = a | 0, y0 = b | 0, fx = a - x0, fy = b - y0, i = y0 * W + x0;
      edge += (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + W] * (1 - fx) + g[i + W + 1] * fx) * fy;
      x0 = c | 0; y0 = d | 0; fx = c - x0; fy = d - y0; i = y0 * W + x0;
      inner += (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + W] * (1 - fx) + g[i + W + 1] * fx) * fy;
    }
    return inner > 0 ? (inner - edge) / inner : 0;
  }
  function bestShift(im, pr, c0, reach) {
    let best = { dx: c0.dx, dy: c0.dy, v: -Infinity };
    for (let dx = -reach; dx <= reach + 1e-9; dx += 0.3) for (let dy = -reach; dy <= reach + 1e-9; dy += 0.3) {
      const v = probeFit(im, pr, c0.dx + dx, c0.dy + dy);
      if (v > best.v) best = { dx: c0.dx + dx, dy: c0.dy + dy, v };
    }
    const c1 = { dx: best.dx, dy: best.dy };
    for (let dx = -0.2; dx <= 0.2 + 1e-9; dx += 0.1) for (let dy = -0.2; dy <= 0.2 + 1e-9; dy += 0.1) {
      const v = probeFit(im, pr, c1.dx + dx, c1.dy + dy);
      if (v > best.v) best = { dx: c1.dx + dx, dy: c1.dy + dy, v };
    }
    return best;
  }
  // Quanto bene combacia un formato: bordi di tre righe (prima, centrale, ultima), ognuna nel suo punto migliore.
  function layoutFit(im, H, L) {
    const n = L.rows.length, reach = Math.max(0.9, L.rows[0].boxes[0].w * 0.35);
    let tot = 0;
    for (const ri of [0, n >> 1, n - 1]) {
      const pr = rowProbe(im, H, L.rows[ri].boxes);
      let best = -1;
      for (let dx = -reach; dx <= reach + 1e-9; dx += 0.3) for (let dy = -reach; dy <= reach + 1e-9; dy += 0.3) best = Math.max(best, probeFit(im, pr, dx, dy));
      tot += best;
    }
    return tot / 3;
  }
  function alignRows(im, H, L) {
    let prev = { dx: 0, dy: 0 };
    const out = [], reach = Math.max(0.9, L.rows[0].boxes[0].w * 0.35);
    // ogni riga parte dallo spostamento di quella sopra
    L.rows.forEach((row, ri) => {
      const best = bestShift(im, rowProbe(im, H, row.boxes), prev, reach);
      out[ri] = best; prev = { dx: best.dx * 0.7, dy: best.dy * 0.7 };
    });
    return out;
  }

  /* ---------- 4. Penna nelle caselle ---------- */
  // Per ogni casella: quota di punti colorati (penna) e quota di punti scuri.
  function boxInk(im, H, b, paper, inset, nx = 18, ny = 18, darkK = 0.62) {
    const ix = b.w * inset, iy = b.h * inset, M = local(H, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
    let col = 0, drk = 0, tot = 0, sum = 0;
    for (let a = 0; a < nx; a++) for (let c = 0; c < ny; c++) {
      const dx = b.x + ix + (b.w - 2 * ix) * (a + 0.5) / nx - M.x, dy = b.y + iy + (b.h - 2 * iy) * (c + 0.5) / ny - M.y;
      const px = M.X + M.a * dx + M.c * dy, py = M.Y + M.b * dx + M.d * dy;
      const v = sample(im.g, im, px, py); if (v < 0) continue;
      const ch = sample(im.chroma, im, px, py);
      tot++; sum += v;
      if (ch > 30 && v < paper * 0.95) col++;
      if (v < paper * darkK) drk++;
    }
    return tot ? { col: col / tot, dark: drk / tot, mean: sum / tot / paper } : null;
  }
  // valori "vuoti": anche se metà delle righe ha il segno nella stessa colonna
  function low(a) { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length * 0.2)] || 0; }
  function high(a) { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length * 0.8)] || 0; }
  function median(a) { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; }

  function readTicket(im, H, L) {
    const shifts = alignRows(im, H, L);
    const rows = L.rows.map((row, ri) => {
      const sh = shifts[ri], mv = r => ({ x: r.x + sh.dx, y: r.y + sh.dy, w: r.w, h: r.h });
      const boxes = row.boxes.map(mv), paper = paperLevel(im, H, { x: boxes[0].x, y: boxes[0].y, w: boxes[2].x + boxes[2].w - boxes[0].x, h: boxes[0].h });
      const ink = boxes.map(b => boxInk(im, H, b, paper, 0.16));
      return { ink, fit: sh.v, shift: sh, paper, mv };
    });
    if (rows.some(r => r.ink.some(x => !x))) return null;
    // valore "vuoto" di ogni colonna: le lettere stampate sono uguali in tutte le righe
    const base = [0, 1, 2].map(j => ({ dark: low(rows.map(r => r.ink[j].dark)), mean: high(rows.map(r => r.ink[j].mean)) }));
    const anyColor = rows.some(r => r.ink.some(x => x.col > 0.05));
    const picks = rows.map(r => {
      const v = r.ink.map((x, j) => x.col * (anyColor ? 1 : 0) + Math.max(0, x.dark - base[j].dark) + Math.max(0, base[j].mean - x.mean) * 1.5);
      const order = v.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]);
      const [first, second] = order;
      if (first[0] < 0.018) return { pick: null, why: 'vuota', v };
      if (first[0] < second[0] * 2) return { pick: null, why: second[0] >= 0.06 ? 'doppia' : 'incerta', v };
      // segno leggero: lo propongo, ma la riga resta da controllare
      if (first[0] < 0.06) return first[0] > second[0] * 3 ? { pick: SIGNS[first[1]], why: 'debole', v } : { pick: null, why: 'incerta', v };
      return { pick: SIGNS[first[1]], why: 'ok', v };
    });
    // Bonus: la riga con molta piu' scrittura delle altre accanto alla stella, e il risultato scritto.
    let bonus = -1, score = [null, null], scoreConf = [0, 0], bonusSure = false;
    const b = readBonus(im, H, L, shifts);
    if (b) {
      bonus = b.row; bonusSure = b.rowSure;
      const g = guessScore(b.nums, picks[bonus].pick);
      score = g.score; scoreConf = bonusSure ? g.conf : g.conf.map(c => Math.min(c, 0.5));
    }
    else {
      // schedina senza le posizioni dei "__": misura semplice dell'inchiostro accanto alla stella
      const sv = rows.map((r, ri) => {
        const s = r.mv(L.rows[ri].score), up = ri === 0 ? 0 : 0.35; // sopra la prima riga c'e' la linea nera dell'intestazione
        const sc = boxInk(im, H, { x: s.x + s.w * 0.42, y: s.y - s.h * up, w: s.w * 0.58, h: s.h * (0.65 + up) }, r.paper, 0.02, 48, 20, 0.78) || { col: 0, dark: 0 };
        return sc.col * (anyColor ? 1 : 0) + sc.dark;
      });
      const sb = median(sv), ranked = sv.map((v, i) => [v - sb, i]).sort((a, b) => b[0] - a[0]);
      bonus = ranked[0][1]; bonusSure = ranked[0][0] > 0.03 && ranked[0][0] > Math.max(ranked[1][0], 0.005) * 2.5;
      const g = guessScore([null, null], picks[bonus].pick); score = g.score; scoreConf = [0, 0];
    }
    return { picks, bonus, bonusSure, score, scoreConf, rows, shifts };
  }

  /* ---------- 5. Partita bonus e risultato scritto a mano ---------- */
  // Rete per le cifre (pesi in cifre-rete.js): conv 3x3 x12, pool, conv 3x3 x24, pool, 48, 10.
  let net = null;
  function digitNet() {
    if (net || !window.TBDigitWeights) return net;
    const w = window.TBDigitWeights, bin = atob(w.data), out = {};
    let off = 0;
    for (const [name, n, scale] of w.layers) {
      const a = new Float32Array(n);
      for (let i = 0; i < n; i++) { const b = bin.charCodeAt(off + i); a[i] = (b > 127 ? b - 256 : b) * scale; }
      out[name] = a; off += n;
    }
    return (net = out);
  }
  function conv(inp, C, S, wt, bias, O) {
    // ingresso con un bordo di zeri: niente controlli dentro i cicli
    const P = S + 2, pad = new Float32Array(C * P * P), out = new Float32Array(O * S * S);
    for (let c = 0; c < C; c++) for (let y = 0; y < S; y++) pad.set(inp.subarray((c * S + y) * S, (c * S + y + 1) * S), (c * P + y + 1) * P + 1);
    for (let o = 0; o < O; o++) {
      const acc = new Float32Array(S * S).fill(bias[o]);
      for (let c = 0; c < C; c++) {
        const w = (o * C + c) * 9, w0 = wt[w], w1 = wt[w + 1], w2 = wt[w + 2], w3 = wt[w + 3], w4 = wt[w + 4], w5 = wt[w + 5], w6 = wt[w + 6], w7 = wt[w + 7], w8 = wt[w + 8], base = c * P * P;
        for (let y = 0; y < S; y++) {
          let r0 = base + y * P, r1 = r0 + P, r2 = r1 + P, a = y * S;
          for (let x = 0; x < S; x++, r0++, r1++, r2++) {
            acc[a + x] += pad[r0] * w0 + pad[r0 + 1] * w1 + pad[r0 + 2] * w2 + pad[r1] * w3 + pad[r1 + 1] * w4 + pad[r1 + 2] * w5 + pad[r2] * w6 + pad[r2 + 1] * w7 + pad[r2 + 2] * w8;
          }
        }
      }
      for (let i = 0; i < S * S; i++) out[o * S * S + i] = acc[i] > 0 ? acc[i] : 0;
    }
    return out;
  }
  function pool(inp, C, S) {
    const h = S >> 1, out = new Float32Array(C * h * h);
    for (let c = 0; c < C; c++) for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) {
      const i = (c * S + 2 * y) * S + 2 * x;
      out[(c * h + y) * h + x] = Math.max(inp[i], inp[i + 1], inp[i + S], inp[i + S + 1]);
    }
    return out;
  }
  function dense(inp, wt, bias, relu) {
    const O = bias.length, I = inp.length, out = new Float32Array(O);
    for (let o = 0; o < O; o++) { let v = bias[o]; for (let i = 0; i < I; i++) v += inp[i] * wt[o * I + i]; out[o] = relu && v < 0 ? 0 : v; }
    return out;
  }
  // 28x28 (0..1) -> probabilita' delle cifre 0..9
  function classify(img) {
    const n = digitNet(); if (!n) return null;
    let a = pool(conv(img, 1, 28, n['c1.weight'], n['c1.bias'], 12), 12, 28);
    a = pool(conv(a, 12, 14, n['c2.weight'], n['c2.bias'], 24), 24, 14);
    const z = dense(dense(a, n['f1.weight'], n['f1.bias'], true), n['f2.weight'], n['f2.bias'], false);
    const m = Math.max(...z), e = z.map(v => Math.exp(v - m)), s = e.reduce((p, q) => p + q, 0);
    return e.map(v => v / s);
  }

  const ZPX = 10; // punti per mm nelle zone del risultato
  // Le due zone dove si scrivono i gol: sopra ciascun "__", fino a poco piu' di una riga di altezza.
  function scoreZones(L) {
    const rows = L.rows, rowH = rows.length > 1 ? (rows[rows.length - 1].score.y - rows[0].score.y) / (rows.length - 1) : 4;
    const p = rows[0].parts; if (!p) return null;
    const base = p.home.y + p.home.h, top = base - rowH * 1.15, bottom = base + rowH * 0.12;
    const left = Math.max(p.star ? p.star.x + p.star.w + 0.1 : p.home.x - 1.2, p.home.x - 1.2), mid = p.colon.x + p.colon.w / 2;
    const right = Math.min(L.w - 0.5, p.away.x + p.away.w + 1.2);
    const mk = (x0, x1) => ({ x: x0, y: top, w: x1 - x0, h: bottom - top });
    // le zone sono relative alla prima riga: per le altre si sposta di quanto si sposta la riga
    return { rowY: rows.map(r => r.score.y - rows[0].score.y), zones: [mk(left, mid - 0.15), mk(mid + 0.15, right)], rowH };
  }
  function sampleZone(src, z, dy, sh) {
    const W = Math.max(4, Math.round(z.w * ZPX)), Hh = Math.max(4, Math.round(z.h * ZPX));
    const g = new Float32Array(W * Hh), c = new Float32Array(W * Hh), x0 = z.x + sh.dx, y0 = z.y + dy + sh.dy;
    const M = local(src.H, { x: x0 + z.w / 2, y: y0 + z.h / 2 });
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      const ddx = x0 + (x + 0.5) / ZPX - M.x, ddy = y0 + (y + 0.5) / ZPX - M.y;
      const px = M.X + M.a * ddx + M.c * ddy, py = M.Y + M.b * ddx + M.d * ddy;
      const v = sample(src.im.g, src.im, px, py);
      g[y * W + x] = v < 0 ? 255 : v;
      c[y * W + x] = v < 0 || !src.im.chroma ? 0 : sample(src.im.chroma, src.im, px, py);
    }
    return { W, H: Hh, g, c };
  }
  // Inchiostro della penna = piu' scuro del "modello" stampato (mediana di tutte le righe), o colorato.
  function zoneInk(z, tmpl) {
    const ink = new Float32Array(z.g.length);
    for (let i = 0; i < ink.length; i++) {
      const t = Math.max(tmpl[i], 40), dark = (t - z.g[i]) / t;
      const col = z.c[i] > 28 && z.g[i] < t * 0.97 ? Math.min(1, (z.c[i] - 20) / 60) : 0;
      ink[i] = Math.max(0, Math.min(1, Math.max(dark * 1.8, col)));
    }
    return ink;
  }
  // Modello stampato: mediana delle righe, poi "allargato" di un paio di punti (il piu' scuro vicino),
  // cosi' una riga stampata spostata di un soffio non sembra penna.
  function medianRows(list, W, Hh) {
    const n = list[0].length, med = new Float32Array(n), tmp = new Float32Array(list.length);
    for (let i = 0; i < n; i++) { for (let k = 0; k < list.length; k++) tmp[k] = list[k][i]; tmp.sort(); med[i] = tmp[tmp.length >> 1]; }
    const r = 2, out = new Float32Array(n);
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      let m = 255;
      for (let yy = Math.max(0, y - r); yy <= Math.min(Hh - 1, y + r); yy++) for (let xx = Math.max(0, x - r); xx <= Math.min(W - 1, x + r); xx++) if (med[yy * W + xx] < m) m = med[yy * W + xx];
      out[y * W + x] = m;
    }
    return out;
  }
  // Pezzi di inchiostro collegati (8 vicini), uniti in cifre quando si sovrappongono in orizzontale.
  function digitBlobs(ink, W, Hh) {
    const on = new Uint8Array(W * Hh), lab = new Int32Array(W * Hh).fill(-1), comps = [];
    for (let i = 0; i < on.length; i++) on[i] = ink[i] > 0.28 ? 1 : 0;
    const stack = [];
    for (let s = 0; s < on.length; s++) {
      if (!on[s] || lab[s] >= 0) continue;
      const id = comps.length, cp = { x0: W, x1: 0, y0: Hh, y1: 0, area: 0, mass: 0, px: [] };
      lab[s] = id; stack.push(s);
      while (stack.length) {
        const q = stack.pop(), x = q % W, y = (q / W) | 0;
        cp.area++; cp.mass += ink[q]; cp.px.push(q);
        if (x < cp.x0) cp.x0 = x; if (x > cp.x1) cp.x1 = x; if (y < cp.y0) cp.y0 = y; if (y > cp.y1) cp.y1 = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= Hh) continue;
          const r = yy * W + xx; if (on[r] && lab[r] < 0) { lab[r] = id; stack.push(r); }
        }
      }
      comps.push(cp);
    }
    // via puntini e righe orizzontali lunghe e basse (resti della riga stampata)
    let keep = comps.filter(c => {
      const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
      if (c.area < 0.06 * ZPX * ZPX) return false;
      if (w > 2.8 * h || (h < 0.45 * ZPX && w > 2 * h)) return false; // nessuna cifra e' cosi' larga e bassa
      return h >= 0.5 * ZPX || c.area >= 0.25 * ZPX * ZPX;
    });
    keep.sort((a, b) => a.x0 - b.x0);
    const groups = [];
    for (const c of keep) {
      const g = groups.find(g => { const ov = Math.min(g.x1, c.x1) - Math.max(g.x0, c.x0) + 1; return ov > 0.4 * Math.min(g.x1 - g.x0 + 1, c.x1 - c.x0 + 1); });
      if (g) { g.x0 = Math.min(g.x0, c.x0); g.x1 = Math.max(g.x1, c.x1); g.y0 = Math.min(g.y0, c.y0); g.y1 = Math.max(g.y1, c.y1); g.mass += c.mass; g.px.push(...c.px); }
      else groups.push({ ...c, px: c.px.slice() });
    }
    const big = Math.max(0, ...groups.map(g => g.mass));
    return groups.filter(g => g.mass >= big * 0.2).sort((a, b) => a.x0 - b.x0);
  }
  // Cifra -> 28x28 come MNIST: lato lungo 20 punti, centrata sul baricentro.
  function toMnist(ink, W, g, x0, x1) {
    const w = x1 - x0 + 1, h = g.y1 - g.y0 + 1, s = 20 / Math.max(w, h), nw = Math.max(1, Math.round(w * s)), nh = Math.max(1, Math.round(h * s));
    const mask = new Float32Array(w * h);
    for (const q of g.px) { const x = q % W, y = (q / W) | 0; if (x >= x0 && x <= x1) mask[(y - g.y0) * w + x - x0] = ink[q]; }
    const small = new Float32Array(nw * nh);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      // media dei punti coperti (riduzione) o bilineare (ingrandimento)
      const sx0 = x / s, sx1 = (x + 1) / s, sy0 = y / s, sy1 = (y + 1) / s;
      let v = 0, n = 0;
      for (let yy = Math.floor(sy0); yy < Math.max(Math.floor(sy0) + 1, Math.ceil(sy1)); yy++) for (let xx = Math.floor(sx0); xx < Math.max(Math.floor(sx0) + 1, Math.ceil(sx1)); xx++) {
        if (xx < w && yy < h) { v += mask[yy * w + xx]; n++; }
      }
      small[y * nw + x] = n ? v / n : 0;
    }
    let tot = 0, cx = 0, cy = 0, mx = 0;
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) { const v = small[y * nw + x]; tot += v; cx += v * x; cy += v * y; if (v > mx) mx = v; }
    const out = new Float32Array(784); if (!tot) return out;
    const ox = Math.min(28 - nw, Math.max(0, Math.round(14 - cx / tot))), oy = Math.min(28 - nh, Math.max(0, Math.round(14 - cy / tot)));
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) out[(oy + y) * 28 + ox + x] = Math.min(1, small[y * nw + x] / mx);
    return out;
  }
  function readNumber(ink, W, groups) {
    if (!groups.length) return null;
    if (groups.length > 2) groups = groups.sort((a, b) => b.mass - a.mass).slice(0, 2).sort((a, b) => a.x0 - b.x0);
    const parts = [];
    for (const g of groups) {
      const w = g.x1 - g.x0 + 1, h = g.y1 - g.y0 + 1;
      if (groups.length === 1 && w > h * 1.25) {
        // due cifre attaccate (10, 11...): taglio dove c'e' meno inchiostro nella parte centrale
        const col = new Float32Array(w); for (const q of g.px) col[(q % W) - g.x0] += ink[q];
        let cut = -1, best = Infinity;
        for (let x = Math.round(w * 0.3); x <= Math.round(w * 0.7); x++) if (col[x] < best) { best = col[x]; cut = x; }
        parts.push([g, g.x0, g.x0 + cut - 1], [g, g.x0 + cut + 1, g.x1]);
      } else parts.push([g, g.x0, g.x1]);
    }
    const probs = [];
    for (const [g, x0, x1] of parts) { const p = classify(toMnist(ink, W, g, x0, x1)); if (!p) return null; probs.push(p); }
    return { probs };
  }
  // Quanto la scrittura somiglia al numero v (0..MAXG): cifre giuste nel numero giusto di pezzi.
  const MAXG = 15;
  function likelihood(num) {
    const L = new Float64Array(MAXG + 1);
    for (let v = 0; v <= MAXG; v++) {
      if (!num) { L[v] = 1; continue; } // niente di leggibile: decide la plausibilita'
      const ds = String(v).split('').map(Number), P = num.probs;
      if (ds.length === P.length) L[v] = ds.reduce((m, d, k) => m * P[k][d], 1);
      else if (ds.length === 1) L[v] = 0.02 * Math.max(...P.map(p => p[v]));           // un pezzo in piu' (sbavatura?)
      else L[v] = 0.02 * P[0][ds[0]] * 0.1 + 0.002 * P[0][ds[ds.length - 1]];        // due cifre lette come una
      L[v] = Math.max(L[v], 1e-6);
    }
    return L;
  }
  // Risultati piu' comuni nel calcio (Poisson, un po' di vantaggio in casa).
  // Prior morbido: decide solo quando la scrittura e' davvero ambigua (anche 10:0 deve restare possibile).
  function poisson(lambda) { const out = new Float64Array(MAXG + 1); let f = 1; for (let k = 0; k <= MAXG; k++) { if (k) f *= k; out[k] = Math.sqrt(0.85 * Math.exp(-lambda) * Math.pow(lambda, k) / f + 0.15 / (MAXG + 1)); } return out; }
  const PRIOR = [poisson(1.45), poisson(1.15)];
  // Sceglie sempre un risultato: scrittura x plausibilita' x coerenza con il segno messo (1, X, 2).
  function guessScore(nums, pick) {
    const Lh = likelihood(nums[0]), La = likelihood(nums[1]);
    // il segno conta poco: chi gioca di solito scrive un risultato coerente, ma non e' obbligato
    let best = null;
    for (let h = 0; h <= MAXG; h++) for (let a = 0; a <= MAXG; a++) {
      const sign = h > a ? '1' : h === a ? 'X' : '2', agree = !pick || sign === pick ? 1 : 0.35;
      const v = Lh[h] * La[a] * PRIOR[0][h] * PRIOR[1][a] * agree;
      if (!best || v > best.v) best = { h, a, v };
    }
    // sicurezza di ogni numero: solo da quello che e' scritto (cifra illeggibile = da controllare)
    const conf = [[Lh, PRIOR[0], best.h, nums[0]], [La, PRIOR[1], best.a, nums[1]]].map(([L, P, v, n]) => {
      if (!n) return 0.3;
      let tot = 0; for (let k = 0; k <= MAXG; k++) tot += L[k] * P[k];
      return L[v] * P[v] / tot;
    });
    return { score: [best.h, best.a], conf };
  }
  // Riga del bonus (piu' scrittura delle altre accanto alla stella) e risultato scritto.
  function readBonus(im, H, L, shifts) {
    const Z = scoreZones(L); if (!Z) return null;
    const bb = { x: Z.zones[0].x - 0.5, y: Z.zones[0].y - 0.5 + Math.min(...shifts.map(s => s.dy)), w: Z.zones[1].x + Z.zones[1].w - Z.zones[0].x + 1, h: Z.rowY[Z.rowY.length - 1] + Z.zones[0].h + 1 + Math.max(...shifts.map(s => s.dy)) - Math.min(...shifts.map(s => s.dy)) };
    const src = fullRes(im, H, bb, true);
    const samples = Z.zones.map(z => Z.rowY.map((dy, ri) => sampleZone(src, z, dy, shifts[ri])));
    const tmpl = samples.map(side => medianRows(side.map(s => s.g), side[0].W, side[0].H));
    const inks = samples.map((side, k) => side.map(s => zoneInk(s, tmpl[k])));
    // quanto inchiostro c'e' in ogni riga (le due zone insieme), contando solo i punti decisi
    const blobs = inks.map((side, k) => side.map((ink, ri) => digitBlobs(ink, samples[k][ri].W, samples[k][ri].H)));
    const amount = Z.rowY.map((_, ri) => blobs.reduce((sum, side, k) => sum + side[ri].reduce((m, g) => m + g.mass, 0) / inks[k][ri].length, 0));
   
    const ranked = amount.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]);
    // la riga con piu' scrittura: sicura se stacca bene le altre, altrimenti e' la migliore ipotesi
    const row = ranked[0][1], rowSure = ranked[0][0] > 0.01 && ranked[0][0] > Math.max(ranked[1][0], 0.003) * 2.5;
    const nums = [0, 1].map(k => readNumber(inks[k][row], samples[k][row].W, blobs[k][row]));
    return { row, rowSure, nums, amount };
  }

  /* ---------- Foto con i segni letti, per il controllo sul telefono ---------- */
  function annotate(im, list) {
    const c = im.canvas, ctx = c.getContext('2d');
    ctx.lineWidth = Math.max(2, c.width / 500);
    const poly = (H, r, color) => {
      const pts = [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }].map(H);
      ctx.strokeStyle = color; ctx.beginPath(); pts.forEach((q, k) => k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.stroke();
    };
    for (const t of list) {
      if (!t.result) continue;
      t.L.rows.forEach((row, i) => {
        const p = t.result.picks[i], sh = t.result.shifts[i], mv = r => ({ x: r.x + sh.dx, y: r.y + sh.dy, w: r.w, h: r.h });
        row.boxes.forEach((b, j) => {
          const chosen = p.pick === SIGNS[j], unsure = !p.pick;
          if (chosen || unsure) poly(t.H, mv(b), chosen && p.why === 'ok' ? '#1f9d55' : '#d9822b');
        });
        if (t.result.bonus === i) poly(t.H, mv(row.score), '#2b6cb0');
      });
    }
    return c;
  }

  function toResult(t) {
    const r = t.result;
    return {
      code: t.code, number: t.code ? t.code.number : null, perPage: t.L.perPage, orientation: t.L.orientation,
      picks: r ? r.picks.map(p => p.pick) : null,
      unsure: r ? r.picks.map((p, i) => p.pick && p.why === 'ok' ? -1 : i).filter(i => i >= 0) : [],
      doubles: r ? r.picks.map((p, i) => p.why === 'doppia' ? i : -1).filter(i => i >= 0) : [],
      bonus: r ? r.bonus : -1, bonusSure: r ? !!r.bonusSure : false,
      score: r ? r.score : [null, null], scoreConf: r ? r.scoreConf.map(c => +c.toFixed(2)) : [0, 0],
      corners: t.marks.map(m => ({ x: m.x / t.scale, y: m.y / t.scale }))
    };
  }

  function layoutsFor(round) {
    return ['portrait', 'landscape'].flatMap(orientation => [1, 2, 4, 8].map(pp => measure(round, pp, orientation))
      .concat([1, 2, 4, 8].map(pp => measure(round, pp, orientation, 1))))
      .filter(L => L.rows.length === round.fixtures.length && L.marks.length === 4);
  }
  // Prepara in anticipo misure delle schedine e rete delle cifre, cosi' la prima foto e' veloce quanto le altre.
  function warm(round) { try { layoutsFor(round); digitNet(); } catch (e) { console.warn(e); } }

  /* Legge tutte le schedine nella foto.
     Restituisce { tickets:[{ number, code, picks, bonus, unsure, doubles, corners }], preview, ms }. */
  function scan(img, round, opts = {}) {
    const t0 = performance.now();
    const im = loadPixels(img, opts.maxSide || 1600);
    const t1 = performance.now();
    const list = layoutsFor(round);
    const detectionLayouts = [...new Map(list.map(L => [L.scale.toFixed(4), L])).values()];
    const { tickets, blobs } = findTickets(im, detectionLayouts);
    const t2 = performance.now();
    const items = [];
    for (const f of tickets) {
      // Il formato suggerito dalle distanze tra i marcatori, confermato dal QR; se il QR non si legge
      // vince il formato i cui bordi combaciano meglio.
      let L = f.layout, H = homography(L.marks, f.marks);
      let code = H && readQr(im, H, L), best = null;
      if (code && code.perPage) {
        const L2 = list.find(x => x.perPage === code.perPage && (code.orientation ? x.orientation === code.orientation && !x.legacy : x.orientation === 'portrait' && x.legacy)), H2 = L2 && homography(L2.marks, f.marks);
        if (H2) { L = L2; H = H2; }
      }
      if (code) best = { L, H, fit: layoutFit(im, H, L) };
      else for (const L2 of list) {
        const H2 = homography(L2.marks, f.marks); if (!H2) continue;
        const fit = layoutFit(im, H2, L2);
        if (!best || fit > best.fit) best = { L: L2, H: H2, fit };
      }
      if (!best || best.fit < 0.12) continue;
      ({ L, H } = best);
      if (!code && best.fit < 0.22) continue; // senza QR serve un riscontro piu' sicuro
      const result = readTicket(im, H, L);
      items.push({ code, L, H, marks: f.marks, result, scale: im.scale });
    }
    // in ordine di lettura: dall'alto in basso, da sinistra a destra
    items.sort((a, b) => { const ca = a.marks[0], cb = b.marks[0]; return Math.abs(ca.y - cb.y) > im.h * 0.08 ? ca.y - cb.y : ca.x - cb.x; });
    const t3 = performance.now();
    last = { blobs, tickets: tickets.length, ms: { load: Math.round(t1 - t0), find: Math.round(t2 - t1), read: Math.round(t3 - t2) } };
    return { tickets: items.map(toResult), canvas: opts.preview === false ? null : annotate(im, items), ms: Math.round(t3 - t0), image: im };
  }

  /* Compatibilita': legge la schedina con il QR indicato (o la prima trovata). */
  function read(img, round, qr) {
    const res = scan(img, round);
    if (!res.tickets.length) return null;
    const t = (qr && qr.number && res.tickets.find(x => x.number === qr.number)) || res.tickets[0];
    if (!t.picks) return null;
    return { ...t, preview: res.canvas.toDataURL('image/jpeg', 0.72), quality: 'ok' };
  }

  window.TBOmr = { read, scan, measure, warm, get last() { return last; } };
})();
