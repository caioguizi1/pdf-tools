/**
 * Desentortar a folha como o CamScanner: papel na mão, dobrado ou curvado não fica plano, e endireitar só pelos
 * 4 cantos deixa as linhas do texto tortas. A rede UVDoc (Verhoeven et al., 2023, MIT; pesos em 8 bits, ~8 MB)
 * olha a foto inteira (488×712) e devolve uma grade 31×45 que diz, para cada ponto da foto "aplanada", de onde
 * ele vem na foto original. O resto do app trabalha na foto aplanada (achar os cantos, conferir o recorte) e,
 * na página final, as duas transformações são compostas numa malha só, aplicada direto na foto em alta.
 * Aqui só as contas (sem canvas): roda igual no worker e nos testes.
 */
import { aspect, homography, order, type Pt, type Quad } from './scan';
import type { Malha } from './malha';

export const UV_L = 488, UV_A = 712, GX = 31, GY = 45;
/**
 * Grade da UVDoc (canal x e canal y, GY linhas × GX colunas, em −1..1) sobre um recorte da foto (caixa, em
 * 0..1 da foto inteira): a rede trabalha melhor com a folha ocupando quase toda a imagem, então ela olha só a
 * região da folha (achada antes) com uma folga.
 */
export interface Grade { g: Float32Array; caixa: { x: number; y: number; w: number; h: number }; W: number; H: number }

/** Recorte (em pixels) da foto RGBA W×H → entrada da rede (1×3×712×488, 0..1), reduzida por média de caixa. */
export function entradaUV(d: ArrayLike<number>, W: number, H: number, rc = { x: 0, y: 0, w: W, h: H }) {
  const f = new Float32Array(3 * UV_A * UV_L), kx = rc.w / UV_L, ky = rc.h / UV_A, n = UV_A * UV_L;
  for (let y = 0; y < UV_A; y++) {
    const y0 = Math.max(0, Math.floor(rc.y + y * ky)), y1 = Math.min(H, Math.max(y0 + 1, Math.floor(rc.y + (y + 1) * ky)));
    for (let x = 0; x < UV_L; x++) {
      const x0 = Math.max(0, Math.floor(rc.x + x * kx)), x1 = Math.min(W, Math.max(x0 + 1, Math.floor(rc.x + (x + 1) * kx)));
      let r = 0, g = 0, b = 0, c = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const p = (yy * W + xx) * 4; r += d[p]; g += d[p + 1]; b += d[p + 2]; c++; }
      const o = y * UV_L + x; c = c || 1;
      f[o] = r / c / 255; f[n + o] = g / c / 255; f[2 * n + o] = b / c / 255;
    }
  }
  return f;
}

/**
 * Margem em volta da folha aplanada: a rede corta bem rente (às vezes a borda da folha fica colada na beira
 * da foto aplanada); com a grade estendida um pouco para fora, a borda aparece inteira para achar os cantos.
 */
export const MARGEM = 0.08;
/** Na foto aplanada (u,v em 0..1, já com a margem) → ponto da foto original inteira (0..1). */
export function naGrade(G: Grade, u0: number, v0: number): Pt {
  const [x, y] = naGradeRecorte(G.g, u0, v0), c = G.caixa;
  return [c.x + x * c.w, c.y + y * c.h];
}
function naGradeRecorte(g: Float32Array, u0: number, v0: number): Pt {
  const u = u0 * (1 + 2 * MARGEM) - MARGEM, v = v0 * (1 + 2 * MARGEM) - MARGEM;
  // fora da grade: continua em linha reta a partir da última célula (extrapolação linear)
  const fx = u * (GX - 1), fy = v * (GY - 1);
  const i = Math.min(GX - 2, Math.max(0, Math.floor(fx))), j = Math.min(GY - 2, Math.max(0, Math.floor(fy)));
  const ax = fx - i, ay = fy - j, n = GX * GY, k = j * GX + i;
  const bil = (o: number) => (g[o + k] * (1 - ax) + g[o + k + 1] * ax) * (1 - ay) + (g[o + k + GX] * (1 - ax) + g[o + k + GX + 1] * ax) * ay;
  return [(bil(0) + 1) / 2, (bil(n) + 1) / 2];
}

/** Foto original (RGBA W×H) → foto aplanada (RGBA ow×oh). */
export function aplanar(d: ArrayLike<number>, W: number, H: number, g: Grade, o: Uint8ClampedArray, ow: number, oh: number) {
  let p = 0;
  for (let y = 0; y < oh; y++) {
    const v = oh > 1 ? y / (oh - 1) : 0;
    for (let x = 0; x < ow; x++, p += 4) {
      const [nx, ny] = naGrade(g, ow > 1 ? x / (ow - 1) : 0, v);
      let sx = nx * (W - 1), sy = ny * (H - 1);
      if (sx < 0) sx = 0; else if (sx > W - 1.001) sx = W - 1.001;
      if (sy < 0) sy = 0; else if (sy > H - 1.001) sy = H - 1.001;
      const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, i0 = (iy * W + ix) * 4, i1 = i0 + W * 4;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      o[p] = d[i0] * w00 + d[i0 + 4] * w10 + d[i1] * w01 + d[i1 + 4] * w11;
      o[p + 1] = d[i0 + 1] * w00 + d[i0 + 5] * w10 + d[i1 + 1] * w01 + d[i1 + 5] * w11;
      o[p + 2] = d[i0 + 2] * w00 + d[i0 + 6] * w10 + d[i1 + 2] * w01 + d[i1 + 6] * w11;
      o[p + 3] = 255;
    }
  }
  return o;
}

/** Desfaz o giro da foto aplanada (rot: graus no sentido horário que a foto aplanada foi girada na tela). */
export function desgirar([x, y]: Pt, rot: number): Pt {
  const k = ((Math.round(rot / 90) % 4) + 4) % 4;
  return k === 1 ? [y, 1 - x] : k === 2 ? [1 - x, 1 - y] : k === 3 ? [1 - y, x] : [x, y];
}

/**
 * Página (u,v) → foto original: cantos (na foto aplanada já girada por rot) → homografia → desfaz o giro →
 * grade da UVDoc. Sem grade, é só a homografia (e o giro).
 */
export function malhaDaPagina(quad: Quad, rot: number, G: Grade | null, nx = 33, ny = 45): Malha {
  const [a, b, c, d, e, f, gg, h] = homography(quad);
  const p = new Float32Array(nx * ny * 2);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const u = i / (nx - 1), v = j / (ny - 1), z = gg * u + h * v + 1;
    let pt: Pt = [(a * u + b * v + c) / z, (d * u + e * v + f) / z];
    pt = desgirar(pt, rot);
    if (G) pt = naGrade(G, pt[0], pt[1]);
    p[(j * nx + i) * 2] = pt[0]; p[(j * nx + i) * 2 + 1] = pt[1];
  }
  return { nx, ny, p };
}

/**
 * Proporção de verdade da folha (largura ÷ altura): na foto aplanada ela se perde (a rede estica a folha para
 * encher o recorte), então os cantos voltam para a foto original e a proporção sai da perspectiva (Zhang & He).
 * quad: cantos na foto aplanada como aparece na tela (girada por rot). Devolve a proporção na ordem dos cantos
 * como estão (girada junto).
 */
export function proporcaoDaFolha(quad: Quad, rot: number, G: Grade): number {
  const orig = order(quad.map((p) => desgirar(p, rot))).map(([x, y]) => naGrade(G, x, y)) as Quad;
  const r = aspect(orig, G.W, G.H), k = ((Math.round(rot / 90) % 4) + 4) % 4;
  return k % 2 ? 1 / r : r;
}
