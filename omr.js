/* Toto Bar - lettura dei segni dalla foto della schedina (sul telefono, senza internet).
 *
 * 1. Il codice QR dice giornata, numero e formato di stampa, e dove si trova la schedina.
 * 2. La schedina viene "ridisegnata" in una pagina invisibile per sapere in millimetri dove
 *    stanno i quattro quadratini neri agli angoli, le caselle 1 X 2 e lo spazio del bonus.
 * 3. Dal QR si stima dove cadono i quadratini nella foto; trovati quelli, una prospettiva
 *    calcolata su tutta la schedina porta ogni casella al suo punto nella foto.
 * 4. In ogni casella si conta l'inchiostro scuro: le scritte stampate nelle caselle sono
 *    grigie chiare e non contano, la penna sì.
 * Quello che non è sicuro resta vuoto: il giocatore lo completa a mano. */
(function () {
  'use strict';
  const MM = 96 / 25.4;
  const layouts = new Map();
  let last = null;

  /* ---------- Posizioni sulla schedina (mm dal bordo in alto a sinistra) ---------- */
  function measure(round, perPage) {
    const key = perPage + '|' + round.fixtures.length;
    if (layouts.has(key)) return layouts.get(key);
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:absolute;left:-12000px;top:0;pointer-events:none';
    host.innerHTML = `<section class="paper" data-per-page="${perPage}">${TB.ticketHtml(round, 1, perPage)}</section>`;
    document.body.appendChild(host);
    try {
      const t = host.querySelector('.t'), o = t.getBoundingClientRect();
      const rect = el => { const r = el.getBoundingClientRect(); return { x: (r.left - o.left) / MM, y: (r.top - o.top) / MM, w: r.width / MM, h: r.height / MM }; };
      const center = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
      const svg = t.querySelector('.t-qr svg'), q = rect(svg);
      const modules = Number((svg.getAttribute('viewBox') || '0 0 29 29').split(/\s+/)[2]) || 29, m = q.w / modules;
      const b = 2 * m;
      const layout = {
        w: o.width / MM, h: o.height / MM,
        qr: [{ x: q.x + b, y: q.y + b }, { x: q.x + q.w - b, y: q.y + b }, { x: q.x + q.w - b, y: q.y + q.h - b }, { x: q.x + b, y: q.y + q.h - b }],
        marks: [...t.querySelectorAll('.t-f')].map(el => { const r = rect(el); return { ...center(r), w: r.w, h: r.h, size: Math.sqrt(r.w * r.h) }; }),
        rows: [...t.querySelectorAll('.t-row')].map(row => ({ boxes: [...row.querySelectorAll('.t-b')].map(rect), score: rect(row.querySelector('.t-s')) }))
      };
      layouts.set(key, layout);
      return layout;
    } finally { host.remove(); }
  }

  /* ---------- Immagine in scala di grigi ---------- */
  function grayImage(img, maxSide) {
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
    const s = Math.min(1, maxSide / Math.max(w0, h0));
    const c = document.createElement('canvas'); c.width = Math.round(w0 * s); c.height = Math.round(h0 * s);
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height).data, g = new Uint8ClampedArray(c.width * c.height);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    return { w: c.width, h: c.height, g, scale: s, canvas: c };
  }
  function sample(im, x, y) {
    if (x < 0 || y < 0 || x > im.w - 1.001 || y > im.h - 1.001) return -1;
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * im.w + x0, g = im.g;
    return (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + im.w] * (1 - fx) + g[i + im.w + 1] * fx) * fy;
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
  // Da punti in mm a punti nella foto; con piu' di 4 coppie usa i minimi quadrati.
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
  // Dal solo QR (piccolo) una prospettiva completa e' instabile lontano dal codice: per la
  // prima stima basta rotazione + scala + inclinazione (trasformazione affine).
  function affine(src, dst) {
    const N = Array.from({ length: 6 }, () => new Array(6).fill(0)), v = new Array(6).fill(0);
    src.forEach((p, i) => {
      for (const [r, t] of [[[p.x, p.y, 1, 0, 0, 0], dst[i].x], [[0, 0, 0, p.x, p.y, 1], dst[i].y]])
        for (let a = 0; a < 6; a++) { v[a] += r[a] * t; for (let c = 0; c < 6; c++) N[a][c] += r[a] * r[c]; }
    });
    const h = solve(N, v);
    return h && (p => ({ x: h[0] * p.x + h[1] * p.y + h[2], y: h[3] * p.x + h[4] * p.y + h[5] }));
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const pxPerMm = (H, p) => (dist(H(p), H({ x: p.x + 1, y: p.y })) + dist(H(p), H({ x: p.x, y: p.y + 1 }))) / 2;

  /* ---------- Quadratini agli angoli ---------- */
  function otsu(values) {
    const hist = new Array(256).fill(0); values.forEach(v => hist[v]++);
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let wB = 0, sumB = 0, best = -1, thr = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue; const wF = values.length - wB; if (!wF) break;
      sumB += t * hist[t]; const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; thr = t; }
    }
    return thr;
  }
  // Cerca nella zona le macchie nere piene della forma attesa (quadrato o rettangolo 2:1).
  function findMarks(im, guess, mark, k, radius) {
    const x0 = Math.max(0, Math.round(guess.x - radius)), y0 = Math.max(0, Math.round(guess.y - radius));
    const x1 = Math.min(im.w - 1, Math.round(guess.x + radius)), y1 = Math.min(im.h - 1, Math.round(guess.y + radius));
    const W = x1 - x0 + 1, Hh = y1 - y0 + 1; if (W < 4 || Hh < 4) return [];
    const vals = new Uint8Array(W * Hh);
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) vals[y * W + x] = im.g[(y0 + y) * im.w + x0 + x];
    const thr = Math.min(otsu(vals), 160), seen = new Uint8Array(W * Hh);
    const expected = mark.w * mark.h * k * k, wantLong = Math.max(mark.w, mark.h) / Math.min(mark.w, mark.h);
    const out = [], stack = [];
    for (let s = 0; s < vals.length; s++) {
      if (seen[s] || vals[s] > thr) continue;
      let area = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, touches = false;
      stack.push(s); seen[s] = 1;
      while (stack.length) {
        const q = stack.pop(), x = q % W, y = (q / W) | 0;
        area++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
        if (x === 0 || y === 0 || x === W - 1 || y === Hh - 1) touches = true;
        if (area > expected * 6) touches = true;
        if (x > 0 && !seen[q - 1] && vals[q - 1] <= thr) { seen[q - 1] = 1; stack.push(q - 1); }
        if (x < W - 1 && !seen[q + 1] && vals[q + 1] <= thr) { seen[q + 1] = 1; stack.push(q + 1); }
        if (y > 0 && !seen[q - W] && vals[q - W] <= thr) { seen[q - W] = 1; stack.push(q - W); }
        if (y < Hh - 1 && !seen[q + W] && vals[q + W] <= thr) { seen[q + W] = 1; stack.push(q + W); }
      }
      if (touches || area < expected * 0.15 || area > expected * 4) continue;
      const mx = sx / area, my = sy / area, cxx = sxx / area - mx * mx, cyy = syy / area - my * my, cxy = sxy / area - mx * my;
      const tr = cxx + cyy, det = cxx * cyy - cxy * cxy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
      const l1 = tr / 2 + disc, l2 = Math.max(1e-6, tr / 2 - disc), long = Math.sqrt(l1 / l2);
      // un rettangolo pieno ha varianza area/12 lungo ogni lato: se e' molto di piu', non e' pieno
      const fill = area / (Math.sqrt(12 * l1) * Math.sqrt(12 * l2));
      if (fill < 0.6 || Math.abs(Math.log(long / wantLong)) > 0.45) continue;
      const c = { x: x0 + mx, y: y0 + my };
      out.push({ ...c, score: dist(c, guess) / radius + Math.abs(Math.log(area / expected)) * 0.5 + Math.abs(Math.log(long / wantLong)) });
    }
    return out.sort((a, b) => a.score - b.score).slice(0, 6);
  }
  function locate(im, layout, qrPts) {
    const H0 = affine(layout.qr, qrPts);
    if (!H0) return null;
    const qrC = { x: (layout.qr[0].x + layout.qr[2].x) / 2, y: (layout.qr[0].y + layout.qr[2].y) / 2 };
    const qrSide = (dist(qrPts[0], qrPts[1]) + dist(qrPts[1], qrPts[2])) / 2;
    const cands = layout.marks.map(m => {
      const k = pxPerMm(H0, m), far = dist(m, qrC);
      return findMarks(im, H0(m), m, k, Math.max(k * (m.size * 1.6 + far * 0.25), 8));
    });
    // Tra i candidati sceglie i quattro che, messi insieme, rimettono il QR al suo posto.
    const options = [];
    const pick = (i, chosen) => {
      if (i === 4) {
        const H = homography(layout.marks, chosen); if (!H) return;
        const err = layout.qr.reduce((s, p, j) => s + dist(H(p), qrPts[j]), 0) / 4 / qrSide;
        if (err < 0.35) options.push({ H, marks: chosen.slice(), quality: 'ok', score: err + chosen.reduce((s, c) => s + c.score, 0) * 0.05 });
        return;
      }
      for (const c of cands[i]) { chosen.push(c); pick(i + 1, chosen); chosen.pop(); }
    };
    pick(0, []);
    options.sort((a, b) => a.score - b.score);
    last = { cands: cands.map(c => c.map(x => [Math.round(x.x), Math.round(x.y), +x.score.toFixed(2)])), guesses: layout.marks.map(m => { const p = H0(m); return [Math.round(p.x), Math.round(p.y)]; }), options: options.length, qrSide, qr: qrPts.map(p => [Math.round(p.x), Math.round(p.y)]), w: im.w, h: im.h };
    // Tre angoli soli: prospettiva approssimata con il QR.
    const found = cands.map(c => c[0] || null);
    if (found.filter(Boolean).length === 3) {
      const src = [...layout.qr], dst = [...qrPts]; found.forEach((f, i) => { if (f) { src.push(layout.marks[i]); dst.push(f); } });
      const H = homography(src, dst);
      if (H) options.push({ H, marks: found, quality: 'parziale' });
    }
    return options.slice(0, 6);
  }

  /* ---------- Inchiostro nelle caselle ---------- */
  function ink(im, H, r, inset, nx = 11, ny = 11) {
    const ix = r.w * inset, iy = r.h * inset, vals = [];
    for (let a = 0; a < nx; a++) for (let b = 0; b < ny; b++) {
      const p = H({ x: r.x + ix + (r.w - 2 * ix) * (a + 0.5) / nx, y: r.y + iy + (r.h - 2 * iy) * (b + 0.5) / ny });
      vals.push(sample(im, p.x, p.y));
    }
    return vals;
  }
  function paperLevel(im, H, r) {
    const pad = Math.max(r.w, r.h) * 0.9, vals = [];
    for (let a = 0; a < 16; a++) {
      const t = a / 16;
      for (const p of [{ x: r.x - pad + (r.w + 2 * pad) * t, y: r.y - pad }, { x: r.x - pad + (r.w + 2 * pad) * t, y: r.y + r.h + pad },
        { x: r.x - pad, y: r.y - pad + (r.h + 2 * pad) * t }, { x: r.x + r.w + pad, y: r.y - pad + (r.h + 2 * pad) * t }]) {
        const q = H(p), v = sample(im, q.x, q.y); if (v >= 0) vals.push(v);
      }
    }
    vals.sort((a, b) => a - b);
    return vals.length ? vals[Math.floor(vals.length * 0.85)] : 255;
  }
  const darkShare = (vals, paper, k) => { const ok = vals.filter(v => v >= 0); if (ok.length < vals.length * 0.8) return -1; return ok.filter(v => v < paper * k).length / ok.length; };

  // Controllo dell'allineamento: il bordo stampato di ogni casella deve cadere sul nero.
  function borderHit(im, H, b, paper) {
    let dark = 0, n = 0;
    for (let i = 0; i < 8; i++) {
      const t = (i + 0.5) / 8;
      for (const p of [{ x: b.x + b.w * t, y: b.y + 0.15 }, { x: b.x + b.w * t, y: b.y + b.h - 0.15 }, { x: b.x + 0.15, y: b.y + b.h * t }, { x: b.x + b.w - 0.15, y: b.y + b.h * t }]) {
        const q = H(p), v = sample(im, q.x, q.y); if (v < 0) continue; n++; if (v < paper * 0.85) dark++;
      }
    }
    return n ? dark / n : 0;
  }
  function readMarks(im, layout, H) {
    const rows = layout.rows.map((row, ri) => {
      const last = ri === layout.rows.length - 1;
      const papers = row.boxes.map(b => paperLevel(im, H, b));
      const shares = row.boxes.map((b, j) => darkShare(ink(im, H, b, 0.17), papers[j], 0.6));
      const aligned = Math.min(...row.boxes.map((b, j) => borderHit(im, H, b, papers[j])));
      const paperS = paperLevel(im, H, row.score);
      // l'ultima riga non scende: sotto c'e' il rettangolo nero di riferimento
      const score = darkShare(ink(im, H, { x: row.score.x, y: row.score.y - row.score.h * 0.1, w: row.score.w, h: row.score.h * (last ? 1.05 : 1.2) }, 0.02, 48, 16), paperS, 0.7);
      return { shares, score, aligned };
    });
    if (rows.some(r => r.shares.some(s => s < 0))) return null;
    // Se i bordi delle caselle non cadono dove dovrebbero, la foto e' stata letta male: meglio non proporre nulla.
    const al = rows.map(r => r.aligned).sort((a, b) => a - b);
    if (al[Math.floor(al.length / 2)] < 0.35) return null;
    const picks = rows.map(r => {
      if (r.aligned < 0.3) return { pick: null, why: 'storta' };
      const order = r.shares.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]);
      const [first, second] = order;
      if (first[0] < 0.1) return { pick: null, why: 'vuota' };
      if (second[0] >= 0.1 && first[0] < second[0] * 2.2) return { pick: null, why: 'doppia' };
      return { pick: ['1', 'X', '2'][first[1]], why: 'ok' };
    });
    // Bonus: la riga con molta piu' scrittura delle altre accanto alla stella (tolto il grigio stampato).
    const sorted = rows.map(r => r.score).sort((a, b) => a - b), base = sorted[Math.floor(sorted.length / 2)];
    const scores = rows.map((r, i) => [r.score - base, i]).sort((a, b) => b[0] - a[0]);
    const bonus = scores[0][0] > 0.02 && scores[0][0] > Math.max(scores[1][0], 0.004) * 3 ? scores[0][1] : -1;
    return { picks, bonus, rows };
  }

  /* ---------- Foto con i segni letti, per il controllo sul telefono ---------- */
  function annotate(im, layout, loc, result) {
    const c = im.canvas, ctx = c.getContext('2d');
    ctx.lineWidth = Math.max(2, c.width / 400);
    loc.marks.forEach(m => { if (m) { ctx.strokeStyle = '#1f7a4d'; ctx.beginPath(); ctx.arc(m.x, m.y, ctx.lineWidth * 4, 0, Math.PI * 2); ctx.stroke(); } });
    layout.rows.forEach((row, i) => {
      const p = result.picks[i];
      row.boxes.forEach((b, j) => {
        const chosen = p.pick === ['1', 'X', '2'][j], unsure = !p.pick;
        if (!chosen && !unsure) return;
        const pts = [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }].map(loc.H);
        ctx.strokeStyle = chosen ? '#1f9d55' : '#d9822b'; ctx.beginPath(); pts.forEach((q, k) => k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.stroke();
      });
      if (result.bonus === i) {
        const s = row.score, pts = [{ x: s.x, y: s.y }, { x: s.x + s.w, y: s.y }, { x: s.x + s.w, y: s.y + s.h }, { x: s.x, y: s.y + s.h }].map(loc.H);
        ctx.strokeStyle = '#2b6cb0'; ctx.beginPath(); pts.forEach((q, k) => k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.stroke();
      }
    });
    return c.toDataURL('image/jpeg', 0.72);
  }

  /* Legge la foto. qr: { perPage, corners:[TL,TR,BR,BL] in pixel della foto originale }.
     Restituisce { picks:[14 x '1'|'X'|'2'|null], bonus, unsure:[indici], preview } oppure null. */
  function read(img, round, qr) {
    if (!qr || !qr.perPage || !qr.corners || qr.corners.length !== 4) return null;
    const layout = measure(round, qr.perPage);
    if (layout.rows.length !== round.fixtures.length || layout.marks.length !== 4) return null;
    const im = grayImage(img, 1800);
    const options = locate(im, layout, qr.corners.map(p => ({ x: p.x * im.scale, y: p.y * im.scale }))) || [];
    let loc = null, result = null;
    for (const o of options) { result = readMarks(im, layout, o.H); if (result) { loc = o; break; } }
    if (!result) return null;
    return {
      picks: result.picks.map(p => p.pick), unsure: result.picks.map((p, i) => p.pick ? -1 : i).filter(i => i >= 0),
      doubles: result.picks.map((p, i) => p.why === 'doppia' ? i : -1).filter(i => i >= 0),
      bonus: result.bonus, quality: loc.quality, preview: annotate(im, layout, loc, result), debug: result.rows
    };
  }

  window.TBOmr = { read, measure, get last() { return last; } };
})();
