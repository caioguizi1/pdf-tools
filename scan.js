'use strict';
/* Scan: detecção do papel na foto, correção de perspectiva e realce.
   Tudo em JavaScript puro, sem bibliotecas e sem rede. Cantos sempre em [TL, TR, BR, BL], normalizados (0..1). */
window.Scan = (() => {

  const FULL = () => [[0, 0], [1, 0], [1, 1], [0, 1]];

  /* ---------- detecção ---------- */
  function detect(src){ // src: canvas ou ImageBitmap
    const S = 320, k = S / Math.max(src.width, src.height);
    const w = Math.max(8, Math.round(src.width * k)), h = Math.max(8, Math.round(src.height * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(src, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data; c.width = c.height = 0;

    // papel = claro e pouco saturado
    let sc = new Float32Array(w * h);
    for (let i = 0, p = 0; i < sc.length; i++, p += 4){
      const r = d[p], g = d[p + 1], b = d[p + 2];
      sc[i] = 0.299 * r + 0.587 * g + 0.114 * b - 0.6 * (Math.max(r, g, b) - Math.min(r, g, b));
    }
    sc = blur(blur(sc, w, h), w, h);

    // limiar de Otsu
    let lo = Infinity, hi = -Infinity; for (const v of sc){ if (v < lo) lo = v; if (v > hi) hi = v; }
    if (hi - lo < 25) return null;
    const bins = new Float64Array(256), span = (hi - lo) / 255;
    for (const v of sc) bins[Math.min(255, ((v - lo) / span) | 0)]++;
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * bins[i];
    let sB = 0, wB = 0, best = 0, th = 128;
    for (let i = 0; i < 256; i++){
      wB += bins[i]; if (!wB) continue; const wF = sc.length - wB; if (!wF) break;
      sB += i * bins[i]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2;
      if (v > best){ best = v; th = i; }
    }
    const T = lo + th * span;

    // maior região clara (preferindo a do centro)
    const lab = new Int32Array(w * h), stack = new Int32Array(w * h);
    let comp = 0, bestComp = -1, bestScore = 0, bestArea = 0;
    for (let s = 0; s < w * h; s++){
      if (lab[s] || sc[s] <= T) continue;
      comp++; let n = 0, sp = 0, sx = 0, sy = 0; stack[sp++] = s; lab[s] = comp;
      while (sp){
        const q = stack[--sp], x = q % w, y = (q / w) | 0; n++; sx += x; sy += y;
        if (x > 0 && !lab[q - 1] && sc[q - 1] > T){ lab[q - 1] = comp; stack[sp++] = q - 1; }
        if (x < w - 1 && !lab[q + 1] && sc[q + 1] > T){ lab[q + 1] = comp; stack[sp++] = q + 1; }
        if (y > 0 && !lab[q - w] && sc[q - w] > T){ lab[q - w] = comp; stack[sp++] = q - w; }
        if (y < h - 1 && !lab[q + w] && sc[q + w] > T){ lab[q + w] = comp; stack[sp++] = q + w; }
      }
      const dc = Math.hypot(sx / n / w - 0.5, sy / n / h - 0.5);
      const score = n * (1 - dc);
      if (score > bestScore){ bestScore = score; bestComp = comp; bestArea = n; }
    }
    if (bestComp < 0 || bestArea < w * h * 0.08) return null;

    // contorno: extremos de cada linha e coluna
    const pts = [];
    for (let y = 0; y < h; y++){ let a = -1, b = -1; for (let x = 0; x < w; x++) if (lab[y * w + x] === bestComp){ if (a < 0) a = x; b = x; } if (a >= 0){ pts.push([a, y], [b + 1, y]); } }
    for (let x = 0; x < w; x++){ let a = -1, b = -1; for (let y = 0; y < h; y++) if (lab[y * w + x] === bestComp){ if (a < 0) a = y; b = y; } if (a >= 0){ pts.push([x, a], [x, b + 1]); } }
    const hull = convexHull(pts); if (hull.length < 4) return null;

    // quadrilátero: diagonal mais longa + os dois pontos mais distantes dela
    let A = 0, B = 0, md = 0;
    for (let i = 0; i < hull.length; i++) for (let j = i + 1; j < hull.length; j++){ const dd = dist2(hull[i], hull[j]); if (dd > md){ md = dd; A = i; B = j; } }
    const pa = hull[A], pb = hull[B]; let C = null, D = null, dcMax = 0, ddMax = 0;
    for (const p of hull){ const s = cross(pa, pb, p); if (s > dcMax){ dcMax = s; C = p; } if (-s > ddMax){ ddMax = -s; D = p; } }
    if (!C || !D) return null;
    let quad = order([pa, C, pb, D]).map(([x, y]) => [Math.min(1, Math.max(0, x / w)), Math.min(1, Math.max(0, y / h))]);

    // validações: tamanho razoável e forma de folha
    const qa = area(quad);
    if (qa < 0.12 || qa > 0.985) return null;
    if (bestArea / (w * h) < qa * 0.82) return null;
    // entra 0,6% para dentro, para não pegar a borda da mesa
    const mx = quad.reduce((s, p) => s + p[0], 0) / 4, my = quad.reduce((s, p) => s + p[1], 0) / 4;
    return quad.map(([x, y]) => [x + (mx - x) * 0.012, y + (my - y) * 0.012]);
  }

  function blur(a, w, h){
    const o = new Float32Array(a.length), t = new Float32Array(a.length), R = 2, n = 2 * R + 1;
    for (let y = 0; y < h; y++){ let s = 0; for (let x = -R; x <= R; x++) s += a[y * w + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++){ t[y * w + x] = s / n; s += a[y * w + Math.min(w - 1, x + R + 1)] - a[y * w + Math.max(0, x - R)]; } }
    for (let x = 0; x < w; x++){ let s = 0; for (let y = -R; y <= R; y++) s += t[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++){ o[y * w + x] = s / n; s += t[Math.min(h - 1, y + R + 1) * w + x] - t[Math.max(0, y - R) * w + x]; } }
    return o;
  }
  const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  function convexHull(p){
    p = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const lo = [], up = [];
    for (const q of p){ while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (let i = p.length - 1; i >= 0; i--){ const q = p[i]; while (up.length > 1 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  function order(q){ // TL, TR, BR, BL
    const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
    const s = q.slice().sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
    let k = 0, m = Infinity; s.forEach((p, i) => { if (p[0] + p[1] < m){ m = p[0] + p[1]; k = i; } });
    return s.slice(k).concat(s.slice(0, k));
  }
  function area(q){ let a = 0; for (let i = 0; i < 4; i++){ const p = q[i], n = q[(i + 1) % 4]; a += p[0] * n[1] - n[0] * p[1]; } return Math.abs(a) / 2; }
  const isFull = q => q.every((p, i) => Math.abs(p[0] - FULL()[i][0]) < 1e-6 && Math.abs(p[1] - FULL()[i][1]) < 1e-6);

  /* ---------- correção de perspectiva ---------- */
  function outSize(quad, W, H, cap){
    const P = quad.map(([x, y]) => [x * W, y * H]), L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    let w = Math.max(L(P[0], P[1]), L(P[3], P[2])), h = Math.max(L(P[0], P[3]), L(P[1], P[2]));
    const k = Math.min(1, cap / Math.max(w, h)); return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
  }
  function homography(P){ // quadrado unitário -> quadrilátero
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = P;
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    let g = 0, hh = 0;
    if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9){ const det = dx1 * dy2 - dx2 * dy1 || 1e-9; g = (dx3 * dy2 - dx2 * dy3) / det; hh = (dx1 * dy3 - dx3 * dy1) / det; }
    return [x1 - x0 + g * x1, x3 - x0 + hh * x3, x0, y1 - y0 + g * y1, y3 - y0 + hh * y3, y0, g, hh];
  }
  /* src: canvas; devolve canvas novo com a folha "endireitada" */
  function warp(src, quad, cap, filter){
    const W = src.width, H = src.height;
    const sctx = src.getContext('2d', { willReadFrequently: true });
    const sd = sctx.getImageData(0, 0, W, H).data;
    const [ow, oh] = outSize(quad, W, H, cap);
    const out = document.createElement('canvas'); out.width = ow; out.height = oh;
    const octx = out.getContext('2d'); const od = octx.createImageData(ow, oh), o = od.data;
    const [a, b, c, d, e, f, g, h] = homography(quad.map(([x, y]) => [x * (W - 1), y * (H - 1)]));
    let p = 0;
    for (let y = 0; y < oh; y++){
      const v = (y + 0.5) / oh;
      for (let x = 0; x < ow; x++, p += 4){
        const u = (x + 0.5) / ow, z = g * u + h * v + 1;
        let sx = (a * u + b * v + c) / z, sy = (d * u + e * v + f) / z;
        if (sx < 0) sx = 0; else if (sx > W - 1.001) sx = W - 1.001;
        if (sy < 0) sy = 0; else if (sy > H - 1.001) sy = H - 1.001;
        const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, i0 = (iy * W + ix) * 4, i1 = i0 + W * 4;
        const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
        o[p] = sd[i0] * w00 + sd[i0 + 4] * w10 + sd[i1] * w01 + sd[i1 + 4] * w11;
        o[p + 1] = sd[i0 + 1] * w00 + sd[i0 + 5] * w10 + sd[i1 + 1] * w01 + sd[i1 + 5] * w11;
        o[p + 2] = sd[i0 + 2] * w00 + sd[i0 + 6] * w10 + sd[i1 + 2] * w01 + sd[i1 + 6] * w11;
        o[p + 3] = 255;
      }
    }
    if (filter && filter !== 'original') enhance(o, ow, oh, filter);
    octx.putImageData(od, 0, 0); return out;
  }

  /* ---------- realce tipo scanner ----------
     1) estima a cor do papel em cada região (grade de máximos suavizada) e divide por ela: some a sombra;
     2) estica o contraste: fundo vira branco, texto fica escuro. */
  function enhance(o, w, h, mode){
    const n = w * h, L = new Float32Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) L[i] = 0.299 * o[p] + 0.587 * o[p + 1] + 0.114 * o[p + 2];
    const cell = Math.max(8, Math.round(Math.max(w, h) / 64)), gw = Math.ceil(w / cell), gh = Math.ceil(h / cell);
    let g = new Float32Array(gw * gh);
    for (let y = 0; y < h; y++){ const gy = (y / cell) | 0; for (let x = 0; x < w; x++){ const k = gy * gw + ((x / cell) | 0), v = L[y * w + x]; if (v > g[k]) g[k] = v; } }
    const pass = (src, f) => { const d = new Float32Array(src.length);
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++){ let acc = f === 'max' ? 0 : 0, c = 0;
        for (let yy = Math.max(0, y - 1); yy <= Math.min(gh - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(gw - 1, x + 1); xx++){ const v = src[yy * gw + xx]; if (f === 'max'){ if (v > acc) acc = v; } else { acc += v; c++; } }
        d[y * gw + x] = f === 'max' ? acc : acc / c; } return d; };
    g = pass(pass(pass(g, 'max'), 'avg'), 'avg');
    const bgAt = (x, y) => { let fx = x / cell - 0.5, fy = y / cell - 0.5; if (fx < 0) fx = 0; if (fy < 0) fy = 0; if (fx > gw - 1) fx = gw - 1; if (fy > gh - 1) fy = gh - 1;
      const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
      return (g[y0 * gw + x0] * (1 - ax) + g[y0 * gw + x1] * ax) * (1 - ay) + (g[y1 * gw + x0] * (1 - ax) + g[y1 * gw + x1] * ax) * ay; };
    // normaliza pela iluminação
    const R = new Float32Array(n), hist = new Uint32Array(256);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++){ const r = 255 / Math.max(48, bgAt(x, y)); R[i] = r; const v = Math.min(255, L[i] * r) | 0; hist[v]++; }
    let acc = 0, black = 0; for (let i = 0; i < 256; i++){ acc += hist[i]; if (acc >= n * 0.015){ black = i; break; } }
    black = Math.min(black, 150); const white = 238, sc = 255 / (white - black);
    for (let i = 0, p = 0; i < n; i++, p += 4){
      if (mode === 'pb'){
        let v = (L[i] * R[i] - black) * sc; v = v < 0 ? 0 : v > 255 ? 255 : v; v = 255 * Math.pow(v / 255, 1.5); o[p] = o[p + 1] = o[p + 2] = v;
      } else {
        for (let k = 0; k < 3; k++){ let v = (o[p + k] * R[i] - black) * sc; v = v < 0 ? 0 : v > 255 ? 255 : v; o[p + k] = 255 * Math.pow(v / 255, 1.2); }
      }
    }
  }

  const rotCW = q => { const r = q.map(([x, y]) => [1 - y, x]); return [r[3], r[0], r[1], r[2]]; };
  return { detect, warp, outSize, FULL, isFull, rotCW, order };
})();
