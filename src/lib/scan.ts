/**
 * Scan: detecção do papel na foto, correção de perspectiva e realce.
 * Puro (sem tela e sem bibliotecas): roda igual na tela, no Web Worker e nos testes (scan.test.ts).
 * Cantos sempre em [TL, TR, BR, BL], normalizados (0..1).
 */
export type Pt = [number, number];
export type Quad = Pt[];
export type Filtro = 'original' | 'cor' | 'cinza' | 'pb';
type Px = Uint8ClampedArray | Uint8Array;

export const FULL = (): Quad => [[0, 0], [1, 0], [1, 1], [0, 1]];
export const DETECT_SIZE = 400;

/* ---------- detecção: candidato pela região clara (cor) ---------- */
/** Região clara e pouco saturada (o papel) → quadrilátero em pixels da imagem pequena, ou null. */
function porRegiao(d: Px, w: number, h: number): Quad | null {
  // papel = claro e pouco saturado
  let sc = new Float32Array(w * h);
  for (let i = 0, p = 0; i < sc.length; i++, p += 4) {
    const r = d[p], g = d[p + 1], b = d[p + 2];
    sc[i] = 0.299 * r + 0.587 * g + 0.114 * b - 0.6 * (Math.max(r, g, b) - Math.min(r, g, b));
  }
  sc = blur(blur(sc, w, h), w, h);

  // limiar de Otsu
  let lo = Infinity, hi = -Infinity;
  for (const v of sc) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (hi - lo < 25) return null;
  const bins = new Float64Array(256), span = (hi - lo) / 255;
  for (const v of sc) bins[Math.min(255, ((v - lo) / span) | 0)]++;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * bins[i];
  let sB = 0, wB = 0, best = 0, th = 128;
  for (let i = 0; i < 256; i++) {
    wB += bins[i]; if (!wB) continue;
    const wF = sc.length - wB; if (!wF) break;
    sB += i * bins[i];
    const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2;
    if (v > best) { best = v; th = i; }
  }
  const T = lo + th * span;

  // maior região clara (preferindo a do centro)
  const lab = new Int32Array(w * h), stack = new Int32Array(w * h);
  let comp = 0, bestComp = -1, bestScore = 0, bestArea = 0;
  for (let s = 0; s < w * h; s++) {
    if (lab[s] || sc[s] <= T) continue;
    comp++;
    let n = 0, sp = 0, sx = 0, sy = 0;
    stack[sp++] = s; lab[s] = comp;
    while (sp) {
      const q = stack[--sp], x = q % w, y = (q / w) | 0;
      n++; sx += x; sy += y;
      if (x > 0 && !lab[q - 1] && sc[q - 1] > T) { lab[q - 1] = comp; stack[sp++] = q - 1; }
      if (x < w - 1 && !lab[q + 1] && sc[q + 1] > T) { lab[q + 1] = comp; stack[sp++] = q + 1; }
      if (y > 0 && !lab[q - w] && sc[q - w] > T) { lab[q - w] = comp; stack[sp++] = q - w; }
      if (y < h - 1 && !lab[q + w] && sc[q + w] > T) { lab[q + w] = comp; stack[sp++] = q + w; }
    }
    const dc = Math.hypot(sx / n / w - 0.5, sy / n / h - 0.5);
    const score = n * (1 - dc);
    if (score > bestScore) { bestScore = score; bestComp = comp; bestArea = n; }
  }
  if (bestComp < 0 || bestArea < w * h * 0.03) return null;

  // contorno: extremos de cada linha e coluna
  const pts: Pt[] = [];
  let filled = 0; // área da folha contando o que está dentro dela (letras, fotos)
  for (let y = 0; y < h; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) if (lab[y * w + x] === bestComp) { if (a < 0) a = x; b = x; }
    if (a >= 0) { pts.push([a, y], [b + 1, y]); filled += b - a + 1; }
  }
  for (let x = 0; x < w; x++) {
    let a = -1, b = -1;
    for (let y = 0; y < h; y++) if (lab[y * w + x] === bestComp) { if (a < 0) a = y; b = y; }
    if (a >= 0) pts.push([x, a], [x, b + 1]);
  }
  const hull = convexHull(pts);
  if (hull.length < 4) return null;

  // quadrilátero: diagonal mais longa + os dois pontos mais distantes dela
  let A = 0, B = 0, md = 0;
  for (let i = 0; i < hull.length; i++) for (let j = i + 1; j < hull.length; j++) { const dd = dist2(hull[i], hull[j]); if (dd > md) { md = dd; A = i; B = j; } }
  const pa = hull[A], pb = hull[B];
  let C: Pt | null = null, D: Pt | null = null, dcMax = 0, ddMax = 0;
  for (const p of hull) { const s = cross(pa, pb, p); if (s > dcMax) { dcMax = s; C = p; } if (-s > ddMax) { ddMax = -s; D = p; } }
  if (!C || !D) return null;
  const quad = order([pa, C, pb, D]);
  if (filled / (w * h) < (area(quad) / (w * h)) * 0.85) return null; // a região não tem forma de folha
  return quad;
}

function blur(a: Float32Array, w: number, h: number) {
  const o = new Float32Array(a.length), t = new Float32Array(a.length), R = 2, n = 2 * R + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = -R; x <= R; x++) s += a[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) { t[y * w + x] = s / n; s += a[y * w + Math.min(w - 1, x + R + 1)] - a[y * w + Math.max(0, x - R)]; }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -R; y <= R; y++) s += t[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) { o[y * w + x] = s / n; s += t[Math.min(h - 1, y + R + 1) * w + x] - t[Math.max(0, y - R) * w + x]; }
  }
  return o;
}
const dist2 = (a: Pt, b: Pt) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
function convexHull(p0: Pt[]): Pt[] {
  const p = p0.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lo: Pt[] = [], up: Pt[] = [];
  for (const q of p) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length > 1 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
/** Ordena os cantos: TL, TR, BR, BL. */
export function order(q: Quad): Quad {
  const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
  const s = q.slice().sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  let k = 0, m = Infinity;
  s.forEach((p, i) => { if (p[0] + p[1] < m) { m = p[0] + p[1]; k = i; } });
  return s.slice(k).concat(s.slice(0, k));
}
export function area(q: Quad) {
  let a = 0;
  for (let i = 0; i < 4; i++) { const p = q[i], n = q[(i + 1) % 4]; a += p[0] * n[1] - n[0] * p[1]; }
  return Math.abs(a) / 2;
}
export const isFull = (q: Quad) => q.every((p, i) => Math.abs(p[0] - FULL()[i][0]) < 1e-6 && Math.abs(p[1] - FULL()[i][1]) < 1e-6);

/* ---------- detecção: escolha pela borda ---------- */
/**
 * Onde está o papel numa imagem pequena (~400 px no lado maior): RGBA → cantos normalizados ou null.
 * Como os scanners de celular: junta candidatos de dois jeitos — a região clara (cor) e as retas fortes
 * da foto (transformada de Hough) — e fica com o quadrilátero cujos 4 lados têm a borda mais clara e
 * mais contínua. Depois ajusta cada canto alguns pixels até a borda encaixar.
 */
export function detectRGBA(d: Px, w: number, h: number, dica?: Quad | null): Quad | null {
  const r = detectarDetalhe(d, w, h, dica);
  return r ? acabarCantos(d, w, h, r.q) : null;
}
/** Depois de saber onde está a folha: encaixa os lados nas bordas da foto (alta resolução) e entra um fio para dentro. */
export function acabarCantos(d: Px, w: number, h: number, q: Quad): Quad {
  return recolher(ajustarLados(d, w, h, q), w, h);
}
/** Entra ~0,3% da diagonal para dentro: a borda da mesa nunca aparece como risco na página. */
export function recolher(q: Quad, w: number, h: number, frac = 0.003): Quad {
  const P = q.map(([x, y]) => [x * w, y * h] as Pt), cx = P.reduce((a, p) => a + p[0], 0) / 4, cy = P.reduce((a, p) => a + p[1], 0) / 4;
  const m = Math.hypot(w, h) * frac;
  return order(P.map(([x, y]) => { const dd = Math.hypot(cx - x, cy - y) || 1, k = Math.min(0.03, m / dd); return [Math.min(1, Math.max(0, (x + (cx - x) * k) / w)), Math.min(1, Math.max(0, (y + (cy - y) * k) / h))] as Pt; }));
}

/**
 * Ajuste fino dos 4 lados (como os scanners de verdade): ao longo de cada lado, procura perto dele (±1,2% da
 * diagonal) onde a luz muda de verdade — papel claro para o fundo —, com precisão de fração de pixel; depois
 * passa uma reta robusta por esses pontos (ignora dedo, sombra e canto dobrado) e cruza as retas vizinhas.
 * Lado sem borda nítida (papel branco na mesa branca) fica onde estava.
 */
export function ajustarLados(d: Px, w: number, h: number, q0: Quad): Quad {
  const L = new Float32Array(w * h);
  for (let i = 0, p = 0; i < L.length; i++, p += 4) L[i] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
  const Ls = blur(L, w, h);
  const at = (x: number, y: number) => {
    if (x < 0 || y < 0 || x > w - 1.001 || y > h - 1.001) return NaN;
    const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, i = iy * w + ix;
    return Ls[i] * (1 - fx) * (1 - fy) + Ls[i + 1] * fx * (1 - fy) + Ls[i + w] * (1 - fx) * fy + Ls[i + w + 1] * fx * fy;
  };
  const P = q0.map(([x, y]) => [x * w, y * h] as Pt), cx = P.reduce((a, p) => a + p[0], 0) / 4, cy = P.reduce((a, p) => a + p[1], 0) / 4;
  const R = Math.max(4, Math.hypot(w, h) * 0.012);
  type Reta = { px: number; py: number; dx: number; dy: number } | null; // ponto + direção
  const retasIni: Reta[] = [], retasFim: Reta[] = [];
  for (let k = 0; k < 4; k++) {
    const a = P[k], b = P[(k + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len;
    let nx = -dy, ny = dx;
    if ((cx - (a[0] + b[0]) / 2) * nx + (cy - (a[1] + b[1]) / 2) * ny > 0) { nx = -nx; ny = -ny; } // normal para FORA
    const N = Math.max(24, Math.min(90, Math.round(len / 6))), perfis: number[][] = [], ts: number[] = [];
    for (let i = 1; i < N; i++) {
      const t = 0.07 + (0.86 * i) / N, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
      const perfil: number[] = [];
      for (let s = -R; s <= R; s += 0.5) {
        // degrau de verdade (a borda do papel): a diferença continua mais longe da linha; um risco fino
        // (pauta de caderno, rejunte) não. Positivo: papel mais claro por dentro.
        const v1 = at(x + nx * (s - 1.5), y + ny * (s - 1.5)) - at(x + nx * (s + 1.5), y + ny * (s + 1.5));
        const v2 = at(x + nx * (s - 4.5), y + ny * (s - 4.5)) - at(x + nx * (s + 4.5), y + ny * (s + 4.5));
        perfil.push(Number.isNaN(v1) || Number.isNaN(v2) || Math.sign(v1) !== Math.sign(v2) ? 0 : Math.sign(v1) * Math.min(Math.abs(v1), Math.abs(v2)));
      }
      perfis.push(perfil); ts.push(t);
    }
    // o sentido da borda é o do lado inteiro: papel mais claro que a mesa (comum) ou mais escuro (folha sobre caderno branco)
    // decide pelo que se vê dos dois lados da linha que já se tem (uma faixa por dentro e outra por fora)
    let dif = 0;
    for (const t of ts) {
      const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
      for (const o of [6, 9, 12]) { const di = at(x - nx * o, y - ny * o), fo = at(x + nx * o, y + ny * o); if (!Number.isNaN(di) && !Number.isNaN(fo)) dif += di - fo; }
    }
    const sinal = dif < 0 ? -1 : 1;
    // em cada ponto do lado, os picos de borda (até 3: a borda do papel pode não ser o maior, se houver uma pauta ou um risco perto)
    const cand: { i: number; t: number; s: number; f: number }[] = [];
    perfis.forEach((pf, idx) => {
      const picos: { s: number; f: number }[] = [];
      for (let j = 1; j < pf.length - 1; j++) {
        const v = pf[j] * sinal; if (v < 7 || v < pf[j - 1] * sinal || v < pf[j + 1] * sinal) continue;
        let sj = -R + j * 0.5; const y0 = pf[j - 1] * sinal, y2 = pf[j + 1] * sinal, den = y0 - 2 * v + y2;
        if (den < 0) sj += 0.5 * 0.5 * (y0 - y2) / den; // sub-pixel: parábola nos vizinhos do pico
        picos.push({ s: sj, f: v });
      }
      picos.sort((p, q) => q.f - p.f).slice(0, 3).forEach((p) => cand.push({ i: idx, t: ts[idx], ...p }));
    });
    // Papel nem sempre está plano (curva um pouco): cada canto usa a reta do pedaço do lado perto dele.
    // Em cada metade, a reta que passa pelo maior número de pontos (RANSAC com todos os pares), com leve
    // preferência pela linha que já se tinha; depois, mínimos quadrados nos pontos que concordam.
    const ajustar = (t0: number, t1: number): Reta => {
      const cs = cand.filter((c) => c.t >= t0 && c.t <= t1), Nm = ts.filter((t) => t >= t0 && t <= t1).length;
      let A = 0, B = 0, melhorNota = 0;
      const nota = (a0: number, b0: number) => {
        const porPonto = new Map<number, number>();
        for (const c of cs) if (Math.abs(c.s - (a0 + b0 * c.t)) < 1.5) porPonto.set(c.i, Math.max(porPonto.get(c.i) ?? 0, c.f));
        let soma = 0; for (const v of porPonto.values()) soma += v;
        const sm = a0 + b0 * (t0 + t1) / 2; // distância da linha antiga no meio do trecho
        return soma * Math.exp(-Math.abs(sm) / R);
      };
      for (let u = 0; u < cs.length; u++) for (let v = u + 1; v < cs.length; v++) {
        const c1 = cs[u], c2 = cs[v]; if (Math.abs(c2.t - c1.t) < (t1 - t0) * 0.35) continue;
        const b0 = (c2.s - c1.s) / (c2.t - c1.t), a0 = c1.s - b0 * c1.t;
        if (Math.abs(b0) > R * 2.5) continue; // nada de reta muito torta em relação à antiga
        const r = nota(a0, b0); if (r > melhorNota) { melhorNota = r; A = a0; B = b0; }
      }
      const porT = new Map<number, (typeof cs)[number]>();
      for (const c of cs) if (Math.abs(c.s - (A + B * c.t)) < 1.5) { const o = porT.get(c.i); if (!o || o.f < c.f) porT.set(c.i, c); }
      const pts = [...porT.values()];
      if (pts.length < Math.max(5, Nm * 0.35)) return null;
      let sw = 0, st = 0, ss = 0, stt = 0, sts = 0;
      for (const p of pts) { sw += p.f; st += p.f * p.t; ss += p.f * p.s; stt += p.f * p.t * p.t; sts += p.f * p.t * p.s; }
      const det = sw * stt - st * st;
      if (Math.abs(det) > 1e-9) { B = (sw * sts - st * ss) / det; A = (ss - B * st) / sw; }
      // pontos da nova reta em t=0 e t=1
      const p0x = a[0] + nx * A, p0y = a[1] + ny * A, p1x = b[0] + nx * (A + B), p1y = b[1] + ny * (A + B);
      return { px: p0x, py: p0y, dx: p1x - p0x, dy: p1y - p0y };
    };
    const inteira = ajustar(0, 1);
    retasIni.push(ajustar(0, 0.6) ?? inteira); retasFim.push(ajustar(0.4, 1) ?? inteira);
  }
  const antiga = (k: number): NonNullable<Reta> => ({ px: P[k][0], py: P[k][1], dx: P[(k + 1) % 4][0] - P[k][0], dy: P[(k + 1) % 4][1] - P[k][1] });
  const out: Pt[] = [];
  for (let k = 0; k < 4; k++) {
    const r1 = retasFim[(k + 3) % 4] ?? antiga((k + 3) % 4), r2 = retasIni[k] ?? antiga(k); // o canto k é o fim do lado k-1 e o começo do lado k
    const det = r1.dx * r2.dy - r1.dy * r2.dx;
    if (Math.abs(det) < 1e-6) { out.push(P[k]); continue; }
    const u = ((r2.px - r1.px) * r2.dy - (r2.py - r1.py) * r2.dx) / det;
    const x = r1.px + r1.dx * u, y = r1.py + r1.dy * u;
    out.push(Math.hypot(x - P[k][0], y - P[k][1]) < R * 1.6 ? [x, y] : P[k]); // nunca longe do que já se sabia
  }
  if (!convexo(out as Quad)) return q0;
  return out.map(([x, y]) => [Math.min(1, Math.max(0, x / w)), Math.min(1, Math.max(0, y / h))] as Pt) as Quad;
}
export interface Deteccao {
  q: Quad; fonte: 'ml' | 'bordas'; nota: number; notaMl?: number; notaBordas?: number;
  /** a rede e as bordas apontaram lugares diferentes: vale confirmar com a rede olhando só onde as bordas acharam */
  divergiu?: boolean; bordas?: Quad;
}
/**
 * dica: cantos da rede neural (ml.ts), normalizados. confirmada: a rede, olhando só em volta do que as bordas
 * acharam, viu uma folha ali também (então, se as bordas forem mais nítidas, ficam elas).
 */
export function detectarDetalhe(d: Px, w: number, h: number, dica?: Quad | null, confirmada = false, retangular = false): Deteccao | null {
  const L = luminancia(d, w, h);
  const G = gradiente(L, w, h);
  const cands: Quad[] = [];
  const reg = porRegiao(d, w, h);
  if (reg) cands.push(reg);
  cands.push(...porRetas(G, L, w, h));
  const min = w * h * 0.05, max = w * h * 0.995;
  type Av = { q: Quad; s: number };
  let av: Av[] = [];
  // muitas combinações de retas: uma nota rápida (poucos pontos por lado) separa as 80 melhores
  if (cands.length > 80) {
    const rapidos: Av[] = [];
    for (const q of cands) {
      if (!convexo(q) || alongado(q)) continue;
      const a = area(q); if (a < min || a > max) continue;
      rapidos.push({ q, s: pontuar(L, w, h, q, 10) });
    }
    rapidos.sort((a, b) => b.s - a.s);
    cands.length = 0; cands.push(...(reg ? [reg] : []), ...rapidos.slice(0, 80).map((x) => x.q));
  }
  for (const q of cands) {
    if (!convexo(q) || alongado(q)) continue;
    const a = area(q); if (a < min || a > max) continue;
    av.push({ q, s: pontuar(L, w, h, q) * (0.85 + 0.15 * uniforme(L, w, h, q)) });
  }
  const nota = (q: Quad) => pontuar(L, w, h, q) * (0.85 + 0.15 * uniforme(L, w, h, q));
  av.sort((a, b) => b.s - a.s);
  if (retangular) return escolherRetangulo(av, nota, L, w, h, dica ?? null);
  av = av.slice(0, 6).map(({ q }) => { const r = refinar(L, w, h, q); return { q: r, s: nota(r) } });
  av.sort((a, b) => b.s - a.s);
  let cl: Av | null = av[0] ?? null;
  if (cl && (cl.s < 0.18 || area(cl.q) > w * h * 0.9)) cl = null; // sem borda convincente, ou já é a foto inteira
  let best: Av, fonte: Deteccao['fonte'] = 'bordas', notaMl: number | undefined, divergiu = false;
  if (dica) {
    // o modelo (rede treinada com fotos reais) diz onde está a folha; as bordas da foto dão a precisão
    const bruto = order(dica.map(([x, y]) => [x * w, y * h] as Pt));
    const qm = bruto; // a rede já é mais precisa que estes 400 px; o ajuste fino vem depois (ajustarLados)
    notaMl = nota(qm);
    const igual = !!cl && Math.max(...cl.q.map((p, i) => Math.hypot(p[0] - qm[i][0], p[1] - qm[i][1]))) < Math.hypot(w, h) * 0.03;
    divergiu = !!cl && !igual;
    if (!cl) { best = { q: qm, s: notaMl }; fonte = 'ml'; }
    else if (igual) {
      // concordam: a rede já é precisa; o refino pelas bordas só entra se encaixar claramente melhor
      best = { q: qm, s: notaMl }; fonte = 'ml';
    } else if ((confirmada && cl.s > notaMl) || (notaMl < 0.12 && cl.s > 0.6)) best = cl;
    else { best = { q: qm, s: notaMl }; fonte = 'ml'; }
  } else if (cl) best = cl;
  else return null; // nenhuma borda convincente: melhor pedir para marcar à mão
  const norm = (qq: Quad) => order(qq.map(([x, y]) => [Math.min(1, Math.max(0, x / w)), Math.min(1, Math.max(0, y / h))] as Pt));
  return { q: norm(best.q), fonte, nota: best.s, notaMl, notaBordas: cl?.s, divergiu, bordas: cl ? norm(cl.q) : undefined };
}

/**
 * Na foto já aplanada pela UVDoc, a folha é um retângulo quase alinhado com a foto. Entre contornos diferentes
 * (não 8 cópias do mesmo) e o que a rede viu, ganha o de borda mais nítida que também seja retângulo e
 * alinhado; numa pilha de papéis, o contorno torto que mistura a folha da frente com a de trás perde.
 */
function escolherRetangulo(av: { q: Quad; s: number }[], nota: (q: Quad) => number, L: Float32Array, w: number, h: number, dica: Quad | null): Deteccao | null {
  const D = Math.hypot(w, h), dq = (a: Quad, b: Quad) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1]))) / D;
  const qd = dica ? order(dica.map(([x, y]) => [x * w, y * h] as Pt)) : null;
  const lista: Quad[] = [];
  for (const c of av) { if (lista.length >= 12) break; if (area(c.q) <= w * h * 0.97 && lista.every((e) => dq(e, c.q) > 0.025)) lista.push(c.q); }
  if (qd) for (const c of av) if (dq(c.q, qd) < 0.1 && lista.every((e) => dq(e, c.q) > 0.012)) { lista.push(c.q); if (lista.length > 20) break; }
  const cands = lista.map((q) => refinar(L, w, h, q));
  if (qd) { cands.push(qd); if (convexo(qd)) cands.push(refinar(L, w, h, qd)); }
  const ret = (q: Quad) => {
    let pior = 0;
    for (let i = 0; i < 4; i++) {
      const a = q[(i + 3) % 4], b = q[i], c = q[(i + 1) % 4];
      const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
      const ang = Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(v1[0], v1[1]) * Math.hypot(v2[0], v2[1]))))) * 180 / Math.PI;
      pior = Math.max(pior, Math.abs(ang - 90));
      const dx = c[0] - b[0], dy = c[1] - b[1], incl = Math.abs(Math.atan2(dy, dx) * 180 / Math.PI) % 90;
      pior = Math.max(pior, Math.min(incl, 90 - incl));
    }
    return Math.exp(-pior / 6);
  };
  let best: { q: Quad; s: number; f: number; ml: boolean } | null = null;
  for (const q of cands) {
    const s = nota(q), f = s * ret(q) * (qd ? 0.6 + 0.4 * Math.exp(-dq(q, qd) / 0.05) : 1);
    if (typeof process !== 'undefined' && process.env?.RET_DEBUG) console.log('cand f', f.toFixed(3), 's', s.toFixed(3), 'ret', ret(q).toFixed(2), JSON.stringify(q.map(([x, y]) => [+(x / w).toFixed(3), +(y / h).toFixed(3)])));
    if (!best || f > best.f) best = { q, s, f, ml: !!qd && dq(q, qd) < 0.02 };
  }
  if (!best || best.f < 0.05) return qd ? { q: order(qd.map(([x, y]) => [x / w, y / h] as Pt)), fonte: 'ml', nota: 0 } : null;
  const norm = (qq: Quad) => order(qq.map(([x, y]) => [Math.min(1, Math.max(0, x / w)), Math.min(1, Math.max(0, y / h))] as Pt));
  return { q: norm(best.q), fonte: best.ml ? 'ml' : 'bordas', nota: best.s };
}

/** Luminância suavizada (tira ruído e textura fina). */
function luminancia(d: Px, w: number, h: number) {
  const L = new Float32Array(w * h);
  for (let i = 0, p = 0; i < L.length; i++, p += 4) L[i] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
  return blur(L, w, h);
}
interface Grad { mag: Float32Array; gx: Float32Array; gy: Float32Array }
function gradiente(L: Float32Array, w: number, h: number): Grad {
  const n = w * h, mag = new Float32Array(n), gx = new Float32Array(n), gy = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const a = L[i - w - 1], b = L[i - w], c = L[i - w + 1], e = L[i - 1], f = L[i + 1], g = L[i + w - 1], k = L[i + w], m = L[i + w + 1];
    const sx = c + 2 * f + m - a - 2 * e - g, sy = g + 2 * k + m - a - 2 * b - c;
    gx[i] = sx; gy[i] = sy; mag[i] = Math.hypot(sx, sy);
  }
  return { mag, gx, gy };
}

/** Candidatos pelas retas mais fortes (Hough) combinadas duas a duas em lados "opostos". */
function porRetas(G: Grad, L: Float32Array, w: number, h: number): Quad[] {
  const n = w * h, { mag, gx, gy } = G;
  // pixels de borda: os 8% mais fortes, com supressão simples de não-máximos na direção do gradiente
  const hist = new Uint32Array(512);
  for (let i = 0; i < n; i++) hist[Math.min(511, mag[i] | 0)]++;
  let acc = 0, lim = 511;
  for (let v = 511; v > 0; v--) { acc += hist[v]; if (acc > n * 0.08) { lim = v; break; } }
  lim = Math.max(lim, 24);
  const NT = 180, diag = Math.ceil(Math.hypot(w, h)), NR = 2 * diag + 1, H = new Float32Array(NT * NR);
  const cs = new Float32Array(NT), sn = new Float32Array(NT);
  for (let t = 0; t < NT; t++) { cs[t] = Math.cos((t * Math.PI) / NT); sn[t] = Math.sin((t * Math.PI) / NT); }
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, m = mag[i]; if (m < lim) continue;
    const ux = gx[i] / m, uy = gy[i] / m;
    const fx = Math.round(ux), fy = Math.round(uy);
    if (mag[i + fy * w + fx] > m || mag[i - fy * w - fx] > m) continue; // não é o topo da borda
    // vota só nos ângulos perto da normal da borda (±6°): rápido e com menos ruído
    const t0 = Math.round(((Math.atan2(uy, ux) + Math.PI) % Math.PI) / Math.PI * NT);
    for (let dt = -6; dt <= 6; dt++) {
      const t = (t0 + dt + NT) % NT, r = Math.round(x * cs[t] + y * sn[t]) + diag;
      H[t * NR + r] += m;
    }
  }
  // picos com supressão de vizinhos (±5°, ±6 px)
  type Reta = { t: number; r: number; v: number };
  const retas: Reta[] = [];
  const copia = H.slice();
  for (let k = 0; k < 140; k++) {
    let bi = -1, bv = 0;
    for (let i = 0; i < copia.length; i++) if (copia[i] > bv) { bv = copia[i]; bi = i; }
    if (bi < 0 || bv <= 0) break;
    const t = Math.floor(bi / NR), r = (bi % NR) - diag;
    retas.push({ t, r, v: bv });
    for (let dt = -3; dt <= 3; dt++) for (let dr = -3; dr <= 3; dr++) {
      let tt = t + dt, rr = r + diag + dr;
      if (tt < 0) { tt += NT; rr = 2 * diag - rr; } else if (tt >= NT) { tt -= NT; rr = 2 * diag - rr; }
      if (rr >= 0 && rr < NR) copia[tt * NR + rr] = 0;
    }
  }
  // reta de verdade (borda do papel) tem o mesmo lado mais claro ao longo dela; a grade de piso/xadrez alterna
  const coerente = (rt: Reta) => {
    const c = cs[rt.t], sn_ = sn[rt.t], px = -sn_, py = c; // direção da reta
    const x0 = c * rt.r, y0 = sn_ * rt.r;
    let pos = 0, neg = 0;
    for (let u = -Math.hypot(w, h); u < Math.hypot(w, h); u += 2) {
      const x = x0 + px * u, y = y0 + py * u;
      if (x < 4 || y < 4 || x > w - 5 || y > h - 5) continue;
      const a = L[Math.round(y + sn_ * 2.5) * w + Math.round(x + c * 2.5)], b = L[Math.round(y - sn_ * 2.5) * w + Math.round(x - c * 2.5)];
      const a2 = L[Math.round(y + sn_ * 6) * w + Math.round(x + c * 6)], b2 = L[Math.round(y - sn_ * 6) * w + Math.round(x - c * 6)];
      if (a === undefined || b === undefined || a2 === undefined || b2 === undefined) continue;
      const d1 = a - b, d2 = a2 - b2;
      if (Math.abs(d1) > 7 && Math.abs(d2) > 7 && Math.sign(d1) === Math.sign(d2)) { if (d1 > 0) pos++; else neg++; }
    }
    const n = pos + neg;
    return n >= 10 && Math.max(pos, neg) / n > 0.7;
  };
  const boas = retas.filter(coerente).slice(0, 30);
  retas.length = 0; retas.push(...boas);
  if (retas.length < 4) return [];
  const angDif = (a: number, b: number) => { const d = Math.abs(a - b) % NT; return Math.min(d, NT - d); };
  const inter = (a: Reta, b: Reta): Pt | null => {
    const det = cs[a.t] * sn[b.t] - sn[a.t] * cs[b.t];
    if (Math.abs(det) < 1e-3) return null;
    return [(a.r * sn[b.t] - b.r * sn[a.t]) / det, (cs[a.t] * b.r - cs[b.t] * a.r) / det];
  };
  // pares quase paralelos e afastados (lados opostos)
  const pares: [Reta, Reta][] = [];
  for (let i = 0; i < retas.length; i++) for (let j = i + 1; j < retas.length; j++) {
    const a = retas[i], b = retas[j];
    if (angDif(a.t, b.t) > 30) continue;
    const sep = Math.abs(a.r - (angDif(a.t, b.t) === Math.abs(a.t - b.t) % NT ? b.r : -b.r));
    if (sep < Math.min(w, h) * 0.12) continue;
    pares.push([a, b]);
  }
  const out: Quad[] = [], fora = 0.04 * Math.max(w, h);
  for (let i = 0; i < pares.length; i++) for (let j = i + 1; j < pares.length; j++) {
    const [a, b] = pares[i], [c, e] = pares[j];
    if (angDif(a.t, c.t) < 45) continue; // os dois pares têm de se cruzar (lados vizinhos)
    const p = [inter(a, c), inter(c, b), inter(b, e), inter(e, a)];
    if (p.some((q) => !q || q[0] < -fora || q[1] < -fora || q[0] > w + fora || q[1] > h + fora)) continue;
    out.push(order(p as Quad));
  }
  return out;
}

/** Lados opostos muito desproporcionais ou folha mais fina que 1:4 (recibo comprido ainda passa). */
const alongado = (q: Quad) => {
  const l = [0, 1, 2, 3].map((k) => Math.hypot(q[(k + 1) % 4][0] - q[k][0], q[(k + 1) % 4][1] - q[k][1]));
  const a = (l[0] + l[2]) / 2, b = (l[1] + l[3]) / 2;
  return Math.max(a, b) / Math.min(a, b) > 4.2 || Math.max(l[0], l[2]) / Math.min(l[0], l[2]) > 2.2 || Math.max(l[1], l[3]) / Math.min(l[1], l[3]) > 2.2;
};
/**
 * Quanto o miolo parece papel (0..1): a maior parte dos pontos tem o tom do fundo da folha
 * (com texto por cima). Uma região de toalha xadrez ou de piso mistura dois tons e perde.
 */
function uniforme(L: Float32Array, w: number, h: number, q: Quad) {
  const vals: number[] = [];
  for (let i = 1; i <= 9; i++) for (let j = 1; j <= 9; j++) {
    const u = i / 10, v = j / 10;
    const x = (q[0][0] * (1 - u) + q[1][0] * u) * (1 - v) + (q[3][0] * (1 - u) + q[2][0] * u) * v;
    const y = (q[0][1] * (1 - u) + q[1][1] * u) * (1 - v) + (q[3][1] * (1 - u) + q[2][1] * u) * v;
    const ix = Math.min(w - 1, Math.max(0, Math.round(x))), iy = Math.min(h - 1, Math.max(0, Math.round(y)));
    vals.push(L[iy * w + ix]);
  }
  vals.sort((a, b) => a - b);
  const ref = vals[Math.floor(vals.length * 0.8)];
  return vals.filter((v) => Math.abs(v - ref) < 26).length / vals.length;
}

const convexo = (q: Quad) => {
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4], z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(z) < 1e-6) return false;
    if (s === 0) s = Math.sign(z); else if (Math.sign(z) !== s) return false;
  }
  // ângulos internos razoáveis (folha fotografada: nem agulha, nem raso)
  for (let i = 0; i < 4; i++) {
    const a = q[(i + 3) % 4], b = q[i], c = q[(i + 1) % 4];
    const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
    const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(v1[0], v1[1]) * Math.hypot(v2[0], v2[1]));
    if (Math.abs(cos) > 0.72) return false; // fora de ~44°..136°
  }
  return true;
};

/**
 * Nota do quadrilátero (0..1): em cada lado, amostra pontos e mede a diferença de luz entre dentro e fora.
 * O lado conta pela fração de pontos com borda nítida e no mesmo sentido (dentro mais claro, ou mais escuro,
 * em quase todo o lado — o xadrez da toalha alterna e perde). A nota é a do lado mais fraco: os 4 têm de existir.
 */
function pontuar(L: Float32Array, w: number, h: number, q: Quad, pontos = 60) {
  const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
  const amostra = (x: number, y: number) => {
    if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return NaN;
    const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, i = iy * w + ix;
    const x1 = Math.min(w - 1, ix + 1) - ix, y1 = (Math.min(h - 1, iy + 1) - iy) * w;
    return L[i] * (1 - fx) * (1 - fy) + L[i + x1] * fx * (1 - fy) + L[i + y1] * (1 - fx) * fy + L[i + x1 + y1] * fx * fy;
  };
  let pior = Infinity, soma = 0;
  for (let k = 0; k < 4; k++) {
    const a = q[k], b = q[(k + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    if ((cx - mx) * nx + (cy - my) * ny < 0) { nx = -nx; ny = -ny; } // normal apontando para dentro
    const N = Math.max(Math.min(12, pontos), Math.min(pontos, Math.round(len / 3)));
    let pos = 0, neg = 0, forte = 0, validos = 0;
    for (let s = 1; s < N; s++) {
      const t = 0.06 + (0.88 * s) / N, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
      const dentro = amostra(x + nx * 2.5, y + ny * 2.5), fora = amostra(x - nx * 2.5, y - ny * 2.5);
      if (Number.isNaN(fora)) { validos++; forte += 0.3; pos += 0.3; continue; } // lado colado na borda da foto: conta pouco
      if (Number.isNaN(dentro)) continue;
      validos++;
      // degrau de verdade (borda do papel): a diferença continua mais longe da linha; um rejunte ou risco fino, não
      const dif = dentro - fora, d2 = amostra(x + nx * 6, y + ny * 6) - amostra(x - nx * 6, y - ny * 6);
      if (Math.abs(dif) > 7 && (Number.isNaN(d2) || (Math.sign(d2) === Math.sign(dif) && Math.abs(d2) > 5))) { forte++; if (dif > 0) pos++; else neg++; }
    }
    if (!validos) return 0;
    const cont = forte / validos, coer = Math.max(pos, neg) / Math.max(1, forte);
    const nota = cont * coer * coer * (pos >= neg ? 1 : 0.5); // papel é mais claro que o fundo (um bloco de texto por dentro da folha é o contrário)
    pior = Math.min(pior, nota); soma += nota;
  }
  const tam = Math.min(1, area(q) / (w * h) / 0.25); // folhas maiores pesam um pouco mais (o assunto da foto)
  return pior * 0.75 + (soma / 4) * 0.25 - (1 - tam) * 0.06;
}

/** Ajusta cada canto alguns pixels (descida coordenada) até a borda encaixar melhor. */
function refinar(L: Float32Array, w: number, h: number, q0: Quad): Quad {
  let q = q0.map((p) => p.slice() as Pt) as Quad, s = pontuarFino(L, w, h, q);
  for (const passo of [4, 2, 1, 0.5]) {
    let melhorou = true, voltas = 0;
    while (melhorou && voltas++ < 6) {
      melhorou = false;
      for (let k = 0; k < 4; k++) for (const [dx, dy] of [[passo, 0], [-passo, 0], [0, passo], [0, -passo]]) {
        const t = q.map((p) => p.slice() as Pt) as Quad;
        t[k] = [t[k][0] + dx, t[k][1] + dy];
        if (!convexo(t)) continue;
        const v = pontuarFino(L, w, h, t);
        if (v > s + 1e-6) { s = v; q = t; melhorou = true; }
      }
    }
  }
  return q;
}
/** Nota contínua para o refino: força média da borda bem em cima de cada lado (mais fina que pontuar). */
function pontuarFino(L: Float32Array, w: number, h: number, q: Quad) {
  const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
  const at = (x: number, y: number) => {
    x = Math.min(w - 1.001, Math.max(0, x)); y = Math.min(h - 1.001, Math.max(0, y));
    const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, i = iy * w + ix;
    return L[i] * (1 - fx) * (1 - fy) + L[i + 1] * fx * (1 - fy) + L[i + w] * (1 - fx) * fy + L[i + w + 1] * fx * fy;
  };
  let tot = 0;
  for (let k = 0; k < 4; k++) {
    const a = q[k], b = q[(k + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
    if ((cx - (a[0] + b[0]) / 2) * nx + (cy - (a[1] + b[1]) / 2) * ny < 0) { nx = -nx; ny = -ny; }
    const N = Math.max(16, Math.round(len / 2));
    let sm = 0, sinal = 0;
    for (let s = 1; s < N; s++) {
      const t = 0.04 + (0.92 * s) / N, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
      const dif = at(x + nx * 1.5, y + ny * 1.5) - at(x - nx * 1.5, y - ny * 1.5);
      sm += dif; sinal += Math.abs(dif);
    }
    tot += Math.abs(sm) / N * 0.7 + (sinal / N) * 0.3;
  }
  return tot;
}

/* ---------- correção de perspectiva ---------- */
/**
 * Proporção real da folha (largura ÷ altura) a partir dos 4 cantos numa foto W×H.
 * Método de Zhang & He (2004, "Whiteboard scanning and image enhancement"): a perspectiva dos cantos
 * dá a distância focal da câmera (centro óptico no meio da foto) e, com ela, a proporção verdadeira.
 * Quando um par de lados sai paralelo na foto, a focal não aparece nos cantos: usa a de uma câmera de
 * celular típica (~0,8 × o lado maior da foto, lente de ~26 mm).
 */
const FOCAL_PADRAO = 0.8;
export function aspect(quad: Quad, W: number, H: number) {
  const P = quad.map(([x, y]) => [x * W, y * H] as Pt), L = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const media = (L(P[0], P[1]) + L(P[3], P[2])) / (L(P[0], P[3]) + L(P[1], P[2]));
  const u0 = W / 2, v0 = H / 2;
  type V3 = [number, number, number];
  const m1: V3 = [P[0][0], P[0][1], 1], m2: V3 = [P[1][0], P[1][1], 1], m3: V3 = [P[3][0], P[3][1], 1], m4: V3 = [P[2][0], P[2][1], 1];
  const X = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const D = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const m14 = X(m1, m4), k2 = D(m14, m3) / D(X(m2, m4), m3), k3 = D(m14, m2) / D(X(m3, m4), m2);
  if (!isFinite(k2) || !isFinite(k3)) return media;
  const n2: V3 = [k2 * m2[0] - m1[0], k2 * m2[1] - m1[1], k2 - 1], n3: V3 = [k3 * m3[0] - m1[0], k3 * m3[1] - m1[1], k3 - 1];
  let f = FOCAL_PADRAO * Math.max(W, H);
  if (Math.abs(n2[2]) > 1e-3 && Math.abs(n3[2]) > 1e-3) {
    const f2 = -((n2[0] * n3[0] - (n2[0] * n3[2] + n2[2] * n3[0]) * u0 + n2[2] * n3[2] * u0 * u0) + (n2[1] * n3[1] - (n2[1] * n3[2] + n2[2] * n3[1]) * v0 + n2[2] * n3[2] * v0 * v0)) / (n2[2] * n3[2]);
    const fc = Math.sqrt(f2), M = Math.max(W, H);
    if (fc > 0.55 * M && fc < 1.6 * M) f = fc; // focal de celular de verdade; fora disso fica a padrão
  }
  const q = (n: V3) => { const a = (n[0] - u0 * n[2]) / f, b = (n[1] - v0 * n[2]) / f; return a * a + b * b + n[2] * n[2]; };
  const r = Math.sqrt(q(n2) / q(n3));
  if (!(isFinite(r) && r > 0.2 && r < 5)) return media;
  return Math.min(media * 1.4, Math.max(media / 1.4, r)); // nunca muito longe do que se vê na foto
}
/**
 * Folha de tamanho padrão sai com a proporção exata (como o scanner, que sabe que é A4): se a medida da foto
 * fica perto de A4 (±6%) ou de Carta (±3%), usa a proporção do papel. Recibo, cartão e afins ficam como são.
 */
export function formatoPadrao(r: number) {
  const deitada = r > 1, v = deitada ? 1 / r : r, A4 = 210 / 297, CARTA = 8.5 / 11;
  const f = Math.abs(v / CARTA - 1) < 0.03 ? CARTA : Math.abs(v / A4 - 1) < 0.06 ? A4 : v;
  return deitada ? 1 / f : f;
}
/** A proporção acompanha o giro da página (de lado, largura e altura trocam). */
export const propGirada = (prop: number | null | undefined, giro: number) => (prop ? (Math.round(giro / 90) % 2 ? 1 / prop : prop) : null);
/** prop: proporção da folha já sabida (largura ÷ altura, na ordem dos cantos); senão, medida pela perspectiva. */
export function outSize(quad: Quad, W: number, H: number, cap: number, prop?: number | null): [number, number] {
  const P = quad.map(([x, y]) => [x * W, y * H] as Pt), L = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const r = prop ? formatoPadrao(prop) : isFull(quad) ? aspect(quad, W, H) : formatoPadrao(aspect(quad, W, H)); // foto inteira fica como é
  let h = Math.max(L(P[0], P[3]), L(P[1], P[2])), w = h * r; // mantém a resolução do lado maior
  const wMax = Math.max(L(P[0], P[1]), L(P[3], P[2]));
  if (w < wMax * 0.98) { w = wMax; h = w / r; }
  const k = Math.min(1, cap / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}
/** Quadrado unitário → quadrilátero. */
export function homography(P: Quad) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = P;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  let g = 0, hh = 0;
  if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) { const det = dx1 * dy2 - dx2 * dy1 || 1e-9; g = (dx3 * dy2 - dx2 * dy3) / det; hh = (dx1 * dy3 - dx3 * dy1) / det; }
  return [x1 - x0 + g * x1, x3 - x0 + hh * x3, x0, y1 - y0 + g * y1, y3 - y0 + hh * y3, y0, g, hh];
}
/** Núcleo do warp: sd (W×H) → o (ow×oh), com realce opcional. */
export function warpRGBA(sd: Px, W: number, H: number, quad: Quad, o: Px, ow: number, oh: number, filter?: Filtro) {
  const [a, b, c, d, e, f, g, h] = homography(quad.map(([x, y]) => [x * (W - 1), y * (H - 1)] as Pt));
  let p = 0;
  for (let y = 0; y < oh; y++) {
    const v = (y + 0.5) / oh;
    for (let x = 0; x < ow; x++, p += 4) {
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
  return o;
}

/**
 * Realce "saído da impressora" (o que fazem Adobe Scan, Microsoft Lens e o scanner do iPhone):
 * 1) fundo do papel por canal: em cada região, o tom mais claro (grade de máximos suavizada) — é a cor da luz
 *    e da sombra naquele ponto; dividir cada canal por ele tira a sombra E a cor da luz (luz amarela vira branco);
 * 2) nitidez leve no texto (máscara de desfoque);
 * 3) curva de scanner: o que é papel vira branco puro, a tinta escurece e ganha um pouco de cor.
 *    Escaneado (cor): mantém carimbos, assinaturas e fotos coloridos. Cinza: o mesmo em tons de cinza.
 *    P&B: preto e branco de verdade (limiar sobre o papel já sem sombra), com borda suave nas letras.
 */
export function enhance(o: Px, w: number, h: number, mode: Filtro) {
  const n = w * h;
  // foto com pouca luz tem granulado; ao clarear o papel ele vira chuvisco (e engana a medida do papel).
  // Mede o granulado no papel e, se houver, alisa só o que é granulado (diferença pequena para os vizinhos):
  // letras e bordas ficam nítidas.
  const ruido = desgranular(o, w, h);
  const cell = Math.max(8, Math.round(Math.max(w, h) / 48)), gw = Math.ceil(w / cell), gh = Math.ceil(h / cell);
  // máximo de cada célula, por canal: onde a célula tem papel, é a cor do papel sob a luz daquele ponto
  const brutos = [0, 1, 2].map((c) => {
    const g = new Float32Array(gw * gh);
    for (let y = 0; y < h; y++) { const gy = (y / cell) | 0; for (let x = 0; x < w; x++) { const k = gy * gw + ((x / cell) | 0), v = o[(y * w + x) * 4 + c]; if (v > g[k]) g[k] = v; } }
    return g;
  });
  // células sem papel (foto, logo, faixa colorida): o máximo cai de repente em relação à vizinhança.
  // Sombra muda devagar e não é marcada. Vai marcando de fora para dentro até a área inteira da foto.
  const lum = new Float32Array(gw * gh);
  for (let k = 0; k < lum.length; k++) lum[k] = 0.299 * brutos[0][k] + 0.587 * brutos[1][k] + 0.114 * brutos[2][k];
  const fora = new Uint8Array(gw * gh), R = 8, viz: number[] = [];
  for (let volta = 0; volta < 24; volta++) {
    let novos = 0;
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const k = y * gw + x; if (fora[k]) continue;
      viz.length = 0;
      for (let yy = Math.max(0, y - R); yy <= Math.min(gh - 1, y + R); yy++) for (let xx = Math.max(0, x - R); xx <= Math.min(gw - 1, x + R); xx++) {
        const j = yy * gw + xx; if (!fora[j]) viz.push(lum[j]);
      }
      if (viz.length < 6) continue;
      viz.sort((a, b) => a - b);
      const ref = viz[Math.floor(viz.length * 0.92)];
      const mx = Math.max(brutos[0][k], brutos[1][k], brutos[2][k]), mn = Math.min(brutos[0][k], brutos[1][k], brutos[2][k]);
      if (lum[k] < ref * 0.72 || (mx - mn > 70 && lum[k] < ref * 0.9)) { fora[k] = 1; novos++; }
    }
    if (!novos) break;
  }
  // preenche as células sem papel com a média das vizinhas com papel (difusão), depois suaviza
  const fundo = brutos.map((g0) => {
    let g = g0.slice(), falta = fora.slice();
    for (let volta = 0; volta < 200 && falta.some(Boolean); volta++) {
      const ng = g.slice(), nf = falta.slice();
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const k = y * gw + x; if (!falta[k]) continue;
        let soma = 0, q = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
          const j = yy * gw + xx; if (!falta[j]) { soma += g[j]; q++; }
        }
        if (q) { ng[k] = soma / q; nf[k] = 0; }
      }
      g = ng; falta = nf;
    }
    const pass = (src: Float32Array, f: 'max' | 'avg') => {
      const d = new Float32Array(src.length);
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        let acc = 0, k = 0;
        for (let yy = Math.max(0, y - 1); yy <= Math.min(gh - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(gw - 1, x + 1); xx++) {
          const v = src[yy * gw + xx]; if (f === 'max') { if (v > acc) acc = v; } else { acc += v; k++; }
        }
        d[y * gw + x] = f === 'max' ? acc : acc / k;
      }
      return d;
    };
    return pass(pass(pass(g, 'max'), 'avg'), 'avg');
  });
  const bgAt = (g: Float32Array, x: number, y: number) => {
    let fx = x / cell - 0.5, fy = y / cell - 0.5;
    if (fx < 0) fx = 0; if (fy < 0) fy = 0; if (fx > gw - 1) fx = gw - 1; if (fy > gh - 1) fy = gh - 1;
    const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
    return (g[y0 * gw + x0] * (1 - ax) + g[y0 * gw + x1] * ax) * (1 - ay) + (g[y1 * gw + x0] * (1 - ax) + g[y1 * gw + x1] * ax) * ay;
  };
  // 1) papel sem sombra e sem cor da luz (cada canal dividido pelo seu fundo)
  const N = new Float32Array(n * 3);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const p = i * 4;
    for (let c = 0; c < 3; c++) N[i * 3 + c] = Math.min(1.15, o[p + c] / Math.max(40, bgAt(fundo[c], x, y)));
  }
  // luminância normalizada (0 = tinta, ~1 = papel) e nitidez (máscara de desfoque 3×3)
  const Y = new Float32Array(n);
  const calcY = () => { for (let i = 0; i < n; i++) Y[i] = 0.299 * N[i * 3] + 0.587 * N[i * 3 + 1] + 0.114 * N[i * 3 + 2]; };
  calcY();

  const S = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { S[i] = Y[i]; continue; }
    const m = (Y[i - w - 1] + Y[i - w] + Y[i - w + 1] + Y[i - 1] + Y[i] + Y[i + 1] + Y[i + w - 1] + Y[i + w] + Y[i + w + 1]) / 9;
    S[i] = Y[i] + (Y[i] - m) * 0.8;
  }
  // ponto preto: a tinta mais escura (1,5% dos pixels), sem passar de 0,55 (página quase sem texto não vira cinza)
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[Math.max(0, Math.min(255, (S[i] * 255) | 0))]++;
  let acc = 0, preto = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * 0.015) { preto = v / 255; break; } }
  preto = Math.min(preto, 0.3); // tinta de verdade; uma foto grande na página não escurece tudo
  // daqui pra cima é papel: branco puro (some a textura e o ruído do papel). Com granulado, o papel se
  // espalha mais para baixo: o branco desce até onde fica a maior parte dele (80% do papel vira branco)
  let ac2 = 0, papelTot = 0, p20 = 0.86;
  for (let v = 153; v < 256; v++) papelTot += hist[v];
  for (let v = 153; v < 256; v++) { ac2 += hist[v]; if (ac2 >= papelTot * 0.2) { p20 = v / 255; break; } }
  const branco = Math.max(0.7, Math.min(0.86, p20));
  const curva = (v: number) => { let t = (v - preto) / (branco - preto); t = t < 0 ? 0 : t > 1 ? 1 : t; return Math.pow(t, 1.15); };
  // quanto cada ponto é colorido, suavizado (sem isso o ruído da foto vira manchas)
  let C = new Float32Array(n);
  if (mode === 'cor') {
    for (let i = 0; i < n; i++) { const r = N[i * 3], g = N[i * 3 + 1], b = N[i * 3 + 2]; C[i] = Math.max(r, g, b) - Math.min(r, g, b); }
    C = blur(blur(C, w, h), w, h);
  }
  const semCor = 0.07 + Math.max(0, ruido - 0.012) * 6; // com granulado, o "colorido" precisa ser mais forte
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const yv = curva(S[i]);
    if (mode === 'pb') {
      // limiar suave: letras pretas com borda lisa, fundo branco
      const t = (yv - 0.55) / 0.18, v = 255 * (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));
      o[p] = o[p + 1] = o[p + 2] = v;
    } else if (mode === 'cinza') {
      o[p] = o[p + 1] = o[p + 2] = 255 * yv;
    } else {
      // cor: a mesma curva em cada canal (papel branco, tinta escura) e um pouco mais de saturação:
      // carimbo azul, assinatura e fotos continuam coloridos
      const r = N[i * 3], g = N[i * 3 + 1], b = N[i * 3 + 2], m = (r + g + b) / 3, nit = S[i] - Y[i];
      const croma = C[i];
      if (yv > 0.985 && croma < 0.12 + ruido * 4) { o[p] = o[p + 1] = o[p + 2] = 255; continue; } // papel
      if (croma < semCor) { o[p] = o[p + 1] = o[p + 2] = 255 * yv; continue; } // tinta preta/cinza: sem franja colorida
      // cor de verdade (carimbo, assinatura azul, foto): curva mais leve, para não virar mancha escura
      const p0 = preto * 0.5, k = Math.min(1, (croma - semCor) / 0.08);
      for (let c = 0; c < 3; c++) {
        const ch = [r, g, b][c], sat = m + (ch - m) * 1.2 + nit;
        let t = (sat - p0) / (branco - p0); t = t < 0 ? 0 : t > 1 ? 1 : t;
        o[p + c] = 255 * (yv * (1 - k) + t * k);
      }
    }
  }
  if (mode !== 'original') limparBordas(o, w, h);
}

/**
 * Granulado da foto (desvio típico no papel, em fração do tom do papel) e, se passar de ~2%, alisa a imagem
 * (filtro sigma 3×3, uma ou duas vezes): só junta vizinhos parecidos, então a tinta não borra.
 */
function desgranular(o: Px, w: number, h: number) {
  const n = w * h, Y = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) Y[i] = 0.299 * o[p] + 0.587 * o[p + 1] + 0.114 * o[p + 2];
  const medir = () => {
    const ms: number[] = [], ds: number[] = [];
    for (let y = 2; y < h - 2; y += 4) for (let x = 2; x < w - 2; x += 4) {
      const i = y * w + x;
      const m = (Y[i - w - 1] + Y[i - w] + Y[i - w + 1] + Y[i - 1] + Y[i + 1] + Y[i + w - 1] + Y[i + w] + Y[i + w + 1]) / 8;
      ms.push(m); ds.push(Math.abs(Y[i] - m));
    }
    if (ms.length < 50) return { r: 0, abs: 0 };
    const ref = [...ms].sort((a, b) => a - b)[Math.floor(ms.length * 0.6)];
    const papel = ds.filter((_, k) => ms[k] > ref * 0.85).sort((a, b) => a - b);
    const abs = papel.length ? papel[papel.length >> 1] * 1.48 : 0;
    return { r: ref > 0 ? abs / ref : 0, abs };
  };
  const m0 = medir();
  if (m0.r < 0.02) return m0.r;
  const passes = m0.r > 0.05 ? 2 : 1, lim = m0.abs * 2.5, t = new Float32Array(n * 3);
  for (let k = 0; k < passes; k++) {
    for (let i = 0; i < n; i++) { t[i * 3] = o[i * 4]; t[i * 3 + 1] = o[i * 4 + 1]; t[i * 3 + 2] = o[i * 4 + 2]; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      for (let c = 0; c < 3; c++) {
        const v = t[i * 3 + c]; let s = 0, q = 0;
        for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
          const u = t[(yy * w + xx) * 3 + c]; if (Math.abs(u - v) < lim) { s += u; q++; }
        }
        o[i * 4 + c] = s / q;
      }
    }
  }
  return m0.r;
}

/**
 * Tira o que sobrou de fora da folha colado na borda da página (fio de mesa, sombra da borda, um canto da pasta
 * ou da folha de trás), como o "remover bordas" dos scanners: a partir da beira, segue por tudo o que não é
 * papel (escuro ou bem colorido) dentro de uma faixa de 4% e pinta de branco. Só o que encosta na beira e é
 * contínuo com ela; texto e conteúdo da folha, que ficam mais para dentro, não são tocados.
 */
function limparBordas(o: Px, w: number, h: number) {
  const mx = Math.max(3, Math.round(w * 0.04)), my = Math.max(3, Math.round(h * 0.04));
  const naFaixa = (x: number, y: number) => x < mx || y < my || x >= w - mx || y >= h - my;
  // depois do realce o papel é branco puro; perto da beira, cinza claro também é resto de fundo (folha de trás na sombra)
  const naoPapel = (i: number) => { const p = i * 4, r = o[p], g = o[p + 1], b = o[p + 2], mxc = Math.max(r, g, b), mnc = Math.min(r, g, b); return r + g + b < 3 * 232 || mxc - mnc > 40; };
  const colorido = (i: number) => { const p = i * 4; return Math.max(o[p], o[p + 1], o[p + 2]) - Math.min(o[p], o[p + 1], o[p + 2]) > 60; };
  const visto = new Uint8Array(w * h), fila: number[] = [];
  const entrar = (x: number, y: number) => { const i = y * w + x; if (!visto[i] && naoPapel(i)) { visto[i] = 1; fila.push(i); } };
  for (let x = 0; x < w; x++) { entrar(x, 0); entrar(x, h - 1); }
  for (let y = 0; y < h; y++) { entrar(0, y); entrar(w - 1, y); }
  // faixa bem colorida na beira (pasta, capa) mesmo sem encostar nela: um fio de papel branco pode separar
  const fx = mx, fy = my;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x < fx || y < fy || x >= w - fx || y >= h - fy) && colorido(y * w + x)) entrar(x, y);
  while (fila.length) {
    const i = fila.pop()!, x = i % w, y = (i / w) | 0, p = i * 4;
    o[p] = o[p + 1] = o[p + 2] = 255;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && naFaixa(xx, yy)) entrar(xx, yy); }
  }
}

/** Gira os cantos 90° no sentido horário (a foto girou junto). */
export const rotCW = (q: Quad): Quad => { const r = q.map(([x, y]) => [1 - y, x] as Pt); return [r[3], r[0], r[1], r[2]]; };

/* ---------- orientação do texto (folha fotografada de lado ou de cabeça para baixo) ---------- */
/** Gira a saída em passos de 90° (sentido horário) trocando qual canto vira o "de cima à esquerda". */
export const girarCantos = (q: Quad, giro: number): Quad => { const k = (((Math.round(giro / 90) % 4) + 4) % 4); return [0, 1, 2, 3].map((i) => q[(i + 4 - k) % 4]) as Quad; };
/**
 * Em que sentido está o texto numa página já endireitada (RGBA pequeno): quantos graus girar no sentido
 * horário para ficar em pé (0, 90, 180, 270). Linhas de texto deixam faixas claras/escuras alternadas na
 * direção delas; e o texto em português alinha à esquerda (o fim das linhas é que é irregular).
 * Na dúvida, 0: nunca gira à toa.
 */
export function orientarTexto(d: Px, w: number, h: number): 0 | 90 | 180 | 270 {
  const n = w * h, g = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) g[i] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
  const fundo = [...g].sort((a, b) => a - b)[Math.floor(n * 0.7)];
  const tinta = new Uint8Array(n); let total = 0;
  const mx = Math.round(w * 0.04), my = Math.round(h * 0.04); // longe da beira (sombra, resto de mesa)
  for (let y = my; y < h - my; y++) for (let x = mx; x < w - mx; x++) { const i = y * w + x; if (g[i] < fundo * 0.62) { tinta[i] = 1; total++; } }
  if (total < n * 0.004 || total > n * 0.3) return 0; // sem texto (ou é uma foto): deixa como está
  const linhas = new Float32Array(h), colunas = new Float32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (tinta[y * w + x]) { linhas[y]++; colunas[x]++; }
  // texto em linhas: a projeção na direção perpendicular alterna muito (linha / entrelinha)
  // variação da projeção (desvio ÷ média) na parte central: linhas de texto dão faixas cheias e vazias
  const ritmo = (v: Float32Array) => {
    const a = Math.floor(v.length * 0.1), b = Math.ceil(v.length * 0.9), u: number[] = [];
    for (let i = a; i < b; i++) u.push((v[i - 1] + v[i] + v[i + 1]) / 3);
    const m = u.reduce((x, y) => x + y, 0) / u.length; if (m <= 0) return 0;
    return Math.sqrt(u.reduce((x, y) => x + (y - m) ** 2, 0) / u.length) / m;
  };
  const rh = ritmo(linhas), rv = ritmo(colunas);
  const deitado = rv > rh * 1.5;
  if (!deitado && rh < rv * 1.5) return 0; // não dá para saber
  // no sentido das linhas, o começo das linhas é alinhado e o fim, irregular
  const faixas = (deitado ? w : h), comp = deitado ? h : w;
  const ini: number[] = [], fim: number[] = [];
  const perfil = deitado ? colunas : linhas, lim = Math.max(...perfil) * 0.25;
  for (let a = 0; a < faixas; a++) {
    if (perfil[a] < lim) continue;
    let p0 = -1, p1 = -1, c = 0;
    for (let b = 0; b < comp; b++) { const i = deitado ? b * w + a : a * w + b; if (tinta[i]) { if (p0 < 0) p0 = b; p1 = b; c++; } }
    if (p0 >= 0 && c < (p1 - p0 + 1) * 0.5) { ini.push(p0); fim.push(p1); } // faixa quase toda preenchida é foto ou tarja, não texto
  }
  if (ini.length < 12) return 0; // poucas linhas: na dúvida, não gira
  const disp = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length * 0.8)] - s[Math.floor(s.length * 0.2)]; };
  const di = disp(ini), df = disp(fim);
  // começo mais alinhado que o fim: o texto começa do lado de "ini" (esquerda se em pé)
  const claro = Math.max(di, df) > comp * 0.05; // um dos lados é irregular de verdade
  const comecoNoInicio = !claro ? null : di <= df * 0.5 ? true : df <= di * 0.5 ? false : null;
  if (!deitado) return comecoNoInicio === false ? 180 : 0;
  // deitado: as linhas correm na vertical; "ini" é em cima. Começando em cima, o topo da página está à direita → gira 270
  return comecoNoInicio === false ? 90 : comecoNoInicio === true ? 270 : 0;
}

/**
 * Na foto aplanada (UVDoc), a folha é quase um retângulo alinhado com a foto. Para cada lado do contorno que a
 * rede viu, procura (±8% da diagonal, inclinação até ±3°) a reta de borda de papel mais apoiada: degrau de luz
 * contínuo no mesmo sentido ao longo do lado (letra e pauta fina não passam no teste do degrau). A folha da
 * frente numa pilha tem as 4 bordas inteiras; a de trás aparece só aos pedaços.
 */
export let ANG_RETO = 0;
export const definirAngReto = (v: number) => { ANG_RETO = v; };
export function ladosRetos(d: Px, w: number, h: number, q0: Quad): Quad {
  const L0 = new Float32Array(w * h);
  for (let i = 0, p = 0; i < L0.length; i++, p += 4) L0[i] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
  const L = blur(L0, w, h);
  const at = (x: number, y: number) => {
    if (x < 0 || y < 0 || x > w - 1.001 || y > h - 1.001) return NaN;
    const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, i = iy * w + ix;
    return L[i] * (1 - fx) * (1 - fy) + L[i + 1] * fx * (1 - fy) + L[i + w] * (1 - fx) * fy + L[i + w + 1] * fx * fy;
  };
  const P = order(q0).map(([x, y]) => [x * w, y * h] as Pt), D = Math.hypot(w, h), R = D * 0.08;
  const cx = P.reduce((s, p) => s + p[0], 0) / 4, cy = P.reduce((s, p) => s + p[1], 0) / 4;
  type Reta = { px: number; py: number; dx: number; dy: number };
  const retas: Reta[] = [];
  for (let k = 0; k < 4; k++) {
    const a = P[k], b = P[(k + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
    let nx = -uy, ny = ux;
    if ((cx - (a[0] + b[0]) / 2) * nx + (cy - (a[1] + b[1]) / 2) * ny > 0) { nx = -nx; ny = -ny; }
    // direção do lado "reta" na foto aplanada: o eixo mais perto (horizontal ou vertical)
    const horiz = Math.abs(ux) > Math.abs(uy);
    const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let melhor = { nota: -1, off: 0, ang: 0 };
    const N = 48;
    for (let angD = -ANG_RETO; angD <= ANG_RETO + 1e-9; angD += 0.25) {
      const ang = (angD * Math.PI) / 180;
      const base = horiz ? [Math.sign(ux) || 1, 0] : [0, Math.sign(uy) || 1];
      const dx = base[0] * Math.cos(ang) - base[1] * Math.sin(ang), dy = base[0] * Math.sin(ang) + base[1] * Math.cos(ang);
      let mx = -dy, my = dx; if (mx * nx + my * ny < 0) { mx = -mx; my = -my; } // normal para fora
      for (let off = -R; off <= R; off += 1) {
        let pos = 0, neg = 0, forca = 0;
        for (let i = 0; i < N; i++) {
          const t = -0.42 + (0.84 * i) / (N - 1), x = mid[0] + dx * t * len + mx * off, y = mid[1] + dy * t * len + my * off;
          const v1 = at(x - mx * 1.5, y - my * 1.5) - at(x + mx * 1.5, y + my * 1.5), v2 = at(x - mx * 5, y - my * 5) - at(x + mx * 5, y + my * 5);
          if (Number.isNaN(v1) || Number.isNaN(v2) || Math.sign(v1) !== Math.sign(v2)) continue;
          const v = Math.min(Math.abs(v1), Math.abs(v2)); if (v < 8) continue;
          if (v1 > 0) pos++; else neg++; forca += Math.min(v, 40);
        }
        const n = Math.max(pos, neg), nota = (n / N) * (Math.max(pos, neg) / Math.max(1, pos + neg)) * Math.exp(-Math.abs(off) / (D * 0.06)) * (1 + forca / (N * 40) * 0.2);
        if (nota > melhor.nota) melhor = { nota, off, ang };
      }
    }
    const base = horiz ? [Math.sign(ux) || 1, 0] : [0, Math.sign(uy) || 1];
    const dx = base[0] * Math.cos(melhor.ang) - base[1] * Math.sin(melhor.ang), dy = base[0] * Math.sin(melhor.ang) + base[1] * Math.cos(melhor.ang);
    let mx = -dy, my = dx; if (mx * nx + my * ny < 0) { mx = -mx; my = -my; }
    // sem borda nítida o bastante, o lado fica onde a rede viu — mas alinhado (o texto da foto aplanada está reto,
    // e é ele que tem de sair reto na página)
    retas.push(melhor.nota > 0.25 ? { px: mid[0] + mx * melhor.off, py: mid[1] + my * melhor.off, dx, dy } : { px: mid[0], py: mid[1], dx, dy });
  }
  const out: Pt[] = [];
  for (let k = 0; k < 4; k++) {
    const r1 = retas[(k + 3) % 4], r2 = retas[k], det = r1.dx * r2.dy - r1.dy * r2.dx;
    if (Math.abs(det) < 1e-9) { out.push(P[k]); continue; }
    const u = ((r2.px - r1.px) * r2.dy - (r2.py - r1.py) * r2.dx) / det, x = r1.px + r1.dx * u, y = r1.py + r1.dy * u;
    out.push(Math.hypot(x - P[k][0], y - P[k][1]) < D * 0.12 ? [x, y] : P[k]);
  }
  if (!convexo(out as Quad)) return q0;
  return order(out.map(([x, y]) => [Math.min(1, Math.max(0, x / w)), Math.min(1, Math.max(0, y / h))] as Pt) as Quad);
}

/**
 * Acerta o giro pelo texto: na foto aplanada o texto deve ficar reto; se a página recortada ainda sair um pouco
 * inclinada (até ±2,5°), gira o contorno em volta do centro até as linhas do texto ficarem horizontais
 * (projeção das linhas com mais contraste). Sem texto suficiente, não mexe.
 */
export function endireitarPeloTexto(d: Px, w: number, h: number, q: Quad): Quad {
  const [ow, oh] = outSize(q, w, h, 700), o = new Uint8ClampedArray(ow * oh * 4);
  warpRGBA(d, w, h, q, o, ow, oh, 'original');
  const g = new Float32Array(ow * oh);
  for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = 0.299 * o[p] + 0.587 * o[p + 1] + 0.114 * o[p + 2];
  const fundo = [...g].sort((a, b) => a - b)[Math.floor(g.length * 0.7)];
  const pts: number[] = [];
  const mxg = Math.round(ow * 0.05), myg = Math.round(oh * 0.05);
  for (let y = myg; y < oh - myg; y++) for (let x = mxg; x < ow - mxg; x++) if (g[y * ow + x] < fundo * 0.6) pts.push(x - ow / 2, y);
  if (pts.length < ow * oh * 0.004) return q;
  const nota = (ang: number) => {
    const t = Math.tan((ang * Math.PI) / 180), hist = new Float32Array(oh + 200);
    for (let i = 0; i < pts.length; i += 2) { const y = Math.round(pts[i + 1] - pts[i] * t) + 100; if (y >= 0 && y < hist.length) hist[y]++; }
    let s2 = 0; for (const v of hist) s2 += v * v; return s2;
  };
  let melhor = 0, nm = nota(0);
  const n0 = nm;
  // texto de lado (linhas na vertical): o giro de 90° é resolvido depois; aqui não mexe
  { const lin = new Float32Array(oh), col = new Float32Array(ow);
    for (let i = 0; i < pts.length; i += 2) { const x = Math.round(pts[i] + ow / 2), y = Math.round(pts[i + 1]); if (x >= 0 && x < ow) col[x]++; if (y >= 0 && y < oh) lin[y]++; }
    const cv = (v: Float32Array) => { const a = Math.floor(v.length * 0.1), b = Math.ceil(v.length * 0.9); let m = 0; for (let i = a; i < b; i++) m += v[i]; m /= b - a; let d = 0; for (let i = a; i < b; i++) d += (v[i] - m) ** 2; return m > 0 ? Math.sqrt(d / (b - a)) / m : 0; };
    if (cv(col) >= cv(lin)) return q; }
  for (let a = -2.5; a <= 2.5001; a += 0.1) { const v = nota(a); if (v > nm) { nm = v; melhor = a; } }
  if (Math.abs(melhor) < 0.2 || nm < n0 * 1.05) return q;
  // a página está inclinada `melhor` graus (linha desce para a direita se > 0): gira o contorno junto (na foto)
  const P = q.map(([x, y]) => [x * w, y * h] as Pt), cx = P.reduce((a, p) => a + p[0], 0) / 4, cy = P.reduce((a, p) => a + p[1], 0) / 4;
  const r = (melhor * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return order(P.map(([x, y]) => [Math.min(1, Math.max(0, (cx + (x - cx) * c - (y - cy) * s) / w)), Math.min(1, Math.max(0, (cy + (x - cx) * s + (y - cy) * c) / h))] as Pt));
}
