/**
 * Malha da página: para cada nó de uma grade nx×ny da página de saída, o ponto da foto original (0..1).
 * Junta numa coisa só o desentortar (UVDoc), o giro e o endireitar pelos cantos; o warp segue a malha.
 */
import { enhance, type Filtro } from './scan';

type Px = Uint8ClampedArray | Uint8Array | number[];
export interface Malha { nx: number; ny: number; p: Float32Array }

/** Warp pela malha: foto sd (W×H) → página o (ow×oh), com a aparência escolhida. */
export function warpMalha(sd: Px, W: number, H: number, m: Malha, o: Uint8ClampedArray | Uint8Array, ow: number, oh: number, filtro?: Filtro) {
  // linha a linha: interpola a malha só nas colunas da grade (rápido) e depois ao longo da linha
  const rx = new Float32Array(m.nx), ry = new Float32Array(m.nx);
  let p = 0;
  for (let y = 0; y < oh; y++) {
    const fy = Math.min(m.ny - 1.0001, ((y + 0.5) / oh) * (m.ny - 1)), j = fy | 0, ay = fy - j;
    for (let i = 0; i < m.nx; i++) {
      const k = (j * m.nx + i) * 2, k2 = k + m.nx * 2;
      rx[i] = (m.p[k] * (1 - ay) + m.p[k2] * ay) * (W - 1); ry[i] = (m.p[k + 1] * (1 - ay) + m.p[k2 + 1] * ay) * (H - 1);
    }
    for (let x = 0; x < ow; x++, p += 4) {
      const fx = Math.min(m.nx - 1.0001, ((x + 0.5) / ow) * (m.nx - 1)), i = fx | 0, ax = fx - i;
      let sx = rx[i] * (1 - ax) + rx[i + 1] * ax, sy = ry[i] * (1 - ax) + ry[i + 1] * ax;
      if (sx < 0) sx = 0; else if (sx > W - 1.001) sx = W - 1.001;
      if (sy < 0) sy = 0; else if (sy > H - 1.001) sy = H - 1.001;
      const ix = sx | 0, iy = sy | 0, gx = sx - ix, gy = sy - iy, i0 = (iy * W + ix) * 4, i1 = i0 + W * 4;
      const w00 = (1 - gx) * (1 - gy), w10 = gx * (1 - gy), w01 = (1 - gx) * gy, w11 = gx * gy;
      o[p] = sd[i0] * w00 + sd[i0 + 4] * w10 + sd[i1] * w01 + sd[i1 + 4] * w11;
      o[p + 1] = sd[i0 + 1] * w00 + sd[i0 + 5] * w10 + sd[i1 + 1] * w01 + sd[i1 + 5] * w11;
      o[p + 2] = sd[i0 + 2] * w00 + sd[i0 + 6] * w10 + sd[i1 + 2] * w01 + sd[i1 + 6] * w11;
      o[p + 3] = 255;
    }
  }
  if (filtro && filtro !== 'original') enhance(o, ow, oh, filtro);
  return o;
}

