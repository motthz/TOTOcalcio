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
        rows: [...t.querySelectorAll('.t-row')].map(row => ({ boxes: [...row.querySelectorAll('.t-b')].map(rect), score: rect(row.querySelector('.t-s')) }))
      };
      // rapporti usati per riconoscere i marcatori nella foto
      layout.span = marks[3].x - marks[2].x;           // da rettangolo a rettangolo
      layout.height = marks[2].y - marks[0].y;         // da rettangolo a quadratino
      layout.rectW = marks[2].w; layout.sq = marks[0].w;
      layouts.set(key, layout);
      return layout;
    } finally { host.remove(); }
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

  /* ---------- 1. Marcatori: macchie nere piene, quadrate o 2:1 ---------- */
  function findBlobs(im) {
    const { w, h, g } = im;
    // soglia locale: piu' scuro della media della zona (ombre e luce non uniforme)
    const R = Math.max(8, Math.round(Math.max(w, h) / 50));
    const sum = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; } }
    const dark = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1);
        const mean = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
        const v = g[y * w + x];
        if (v < mean * 0.62 && v < 150) dark[y * w + x] = 1;
      }
    }
    const blobs = [], stack = new Int32Array(w * h), maxArea = (w * h) / 300;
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
  // Pezzo della foto originale (a piena risoluzione) attorno al QR: i moduli del codice sono minuscoli.
  function qrPatch(im, H, L, pad) {
    const q = L.qrBox, pts = [[q.x - pad, q.y - pad], [q.x + q.w + pad, q.y - pad], [q.x + q.w + pad, q.y + q.h + pad], [q.x - pad, q.y + q.h + pad]].map(([x, y]) => H({ x, y }));
    if (!im.src || im.scale >= 1) return { im, H };
    const xs = pts.map(p => p.x / im.scale), ys = pts.map(p => p.y / im.scale);
    const W0 = im.src.naturalWidth || im.src.width, H0 = im.src.naturalHeight || im.src.height;
    const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 2), y0 = Math.max(0, Math.floor(Math.min(...ys)) - 2);
    const x1 = Math.min(W0, Math.ceil(Math.max(...xs)) + 2), y1 = Math.min(H0, Math.ceil(Math.max(...ys)) + 2);
    if (x1 - x0 < 8 || y1 - y0 < 8 || (x1 - x0) * (y1 - y0) > 4e6) return { im, H };
    const c = document.createElement('canvas'); c.width = x1 - x0; c.height = y1 - y0;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(im.src, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height).data, g = new Uint8ClampedArray(c.width * c.height);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    return { im: { w: c.width, h: c.height, g }, H: p => { const r = H(p); return { x: r.x / im.scale - x0, y: r.y / im.scale - y0 }; } };
  }
  function readQr(im0, H0, L) {
    if (!window.jsQR) return null;
    const q = L.qrBox, pad = q.w * 0.15;
    const sources = [qrPatch(im0, H0, L, pad)];
    if (sources[0].im !== im0) sources.push({ im: im0, H: H0 });
    for (const { im, H } of sources) for (const px of [6, 4, 9]) {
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
  function borderFit(im, H, boxes, dx, dy) {
    let edge = 0, inner = 0, n = 0;
    for (const b0 of boxes) {
      const b = { x: b0.x + dx, y: b0.y + dy, w: b0.w, h: b0.h }, e = 0.12;
      for (let i = 0; i < 6; i++) {
        const t = (i + 0.5) / 6;
        for (const [p, q] of [
          [{ x: b.x + b.w * t, y: b.y + e }, { x: b.x + b.w * t, y: b.y + b.h * 0.22 }],
          [{ x: b.x + b.w * t, y: b.y + b.h - e }, { x: b.x + b.w * t, y: b.y + b.h * 0.78 }],
          [{ x: b.x + e, y: b.y + b.h * t }, { x: b.x + b.w * 0.22, y: b.y + b.h * t }],
          [{ x: b.x + b.w - e, y: b.y + b.h * t }, { x: b.x + b.w * 0.78, y: b.y + b.h * t }]]) {
          const P = H(p), Q = H(q), vp = sample(im.g, im, P.x, P.y), vq = sample(im.g, im, Q.x, Q.y);
          if (vp < 0 || vq < 0) continue;
          edge += vp; inner += vq; n++;
        }
      }
    }
    return n && inner > 0 ? (inner - edge) / inner : 0;
  }
  // Quanto bene combacia un formato: bordi di tre righe (prima, centrale, ultima), ognuna nel suo punto migliore.
  function layoutFit(im, H, L) {
    const n = L.rows.length, reach = Math.max(0.9, L.rows[0].boxes[0].w * 0.35);
    let tot = 0;
    for (const ri of [0, n >> 1, n - 1]) {
      let best = -1;
      for (let dx = -reach; dx <= reach + 1e-9; dx += 0.3) for (let dy = -reach; dy <= reach + 1e-9; dy += 0.3) best = Math.max(best, borderFit(im, H, L.rows[ri].boxes, dx, dy));
      tot += best;
    }
    return tot / 3;
  }
  function alignRows(im, H, L) {
    let prev = { dx: 0, dy: 0 };
    const out = [];
    const reach = Math.max(0.9, L.rows[0].boxes[0].w * 0.35);
    // si parte dal centro verso i bordi, usando lo spostamento della riga vicina come punto di partenza
    const order = L.rows.map((_, i) => i);
    for (const ri of order) {
      const boxes = L.rows[ri].boxes;
      let best = { dx: prev.dx, dy: prev.dy, v: -Infinity };
      const c0 = { ...prev };
      for (let dx = -reach; dx <= reach + 1e-9; dx += 0.3) for (let dy = -reach; dy <= reach + 1e-9; dy += 0.3) {
        const v = borderFit(im, H, boxes, c0.dx + dx, c0.dy + dy);
        if (v > best.v) best = { dx: c0.dx + dx, dy: c0.dy + dy, v };
      }
      const c1 = { dx: best.dx, dy: best.dy };
      for (let dx = -0.2; dx <= 0.2 + 1e-9; dx += 0.1) for (let dy = -0.2; dy <= 0.2 + 1e-9; dy += 0.1) {
        const v = borderFit(im, H, boxes, c1.dx + dx, c1.dy + dy);
        if (v > best.v) best = { dx: c1.dx + dx, dy: c1.dy + dy, v };
      }
      out[ri] = best; prev = { dx: best.dx * 0.7, dy: best.dy * 0.7 };
    }
    return out;
  }

  /* ---------- 4. Penna nelle caselle ---------- */
  // Per ogni casella: quota di punti colorati (penna) e quota di punti scuri.
  function boxInk(im, H, b, paper, inset, nx = 18, ny = 18, darkK = 0.62) {
    const ix = b.w * inset, iy = b.h * inset;
    let col = 0, drk = 0, tot = 0, sum = 0;
    for (let a = 0; a < nx; a++) for (let c = 0; c < ny; c++) {
      const p = H({ x: b.x + ix + (b.w - 2 * ix) * (a + 0.5) / nx, y: b.y + iy + (b.h - 2 * iy) * (c + 0.5) / ny });
      const v = sample(im.g, im, p.x, p.y); if (v < 0) continue;
      const ch = sample(im.chroma, im, p.x, p.y);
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
      const s = mv(row.score), up = ri === 0 ? 0 : 0.35; // sopra la prima riga c'e' la linea nera dell'intestazione
      const sc = boxInk(im, H, { x: s.x + s.w * 0.42, y: s.y - s.h * up, w: s.w * 0.58, h: s.h * (0.65 + up) }, paper, 0.02, 48, 20, 0.78);
      return { ink, score: sc, fit: sh.v, shift: sh, paper };
    });
    if (rows.some(r => r.ink.some(x => !x) || !r.score)) return null;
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
    // Bonus: la riga con molta piu' scrittura delle altre accanto alla stella.
    const sv = rows.map(r => r.score.col * (anyColor ? 1 : 0) + r.score.dark);
    const sb = median(sv), ranked = sv.map((v, i) => [v - sb, i]).sort((a, b) => b[0] - a[0]);
    const bonus = ranked[0][0] > 0.03 && ranked[0][0] > Math.max(ranked[1][0], 0.005) * 2.5 ? ranked[0][1] : -1;
    return { picks, bonus, rows, shifts };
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
      bonus: r ? r.bonus : -1,
      corners: t.marks.map(m => ({ x: m.x / t.scale, y: m.y / t.scale })),
      debug: r && r.picks.map((p, i) => ({ v: p.v.map(x => +x.toFixed(3)), sc: [r.rows[i].score.col, r.rows[i].score.dark, r.rows[i].score.mean].map(x => +x.toFixed(3)).join('/'), ink: r.rows[i].ink.map(x => [x.col, x.dark, x.mean].map(y => +y.toFixed(2)).join(',')).join(' | '), fit: +r.rows[i].fit.toFixed(2) }))
    };
  }

  /* Legge tutte le schedine nella foto.
     Restituisce { tickets:[{ number, code, picks, bonus, unsure, doubles, corners }], preview, ms }. */
  function scan(img, round, opts = {}) {
    const t0 = performance.now();
    const im = loadPixels(img, opts.maxSide || 1600);
    const t1 = performance.now();
    const list = ['portrait', 'landscape'].flatMap(orientation => [1, 2, 4, 8].map(pp => measure(round, pp, orientation))
      .concat([1, 2, 4, 8].map(pp => measure(round, pp, orientation, 1))))
      .filter(L => L.rows.length === round.fixtures.length && L.marks.length === 4);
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

  window.TBOmr = { read, scan, measure, get last() { return last; } };
})();
