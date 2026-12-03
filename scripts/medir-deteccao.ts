/** Mede a detecção do papel no banco de cenas (e2e/fixtures/cenas): erro do pior canto, em % da diagonal. */
import { readFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { DETECT_SIZE, detectRGBA, type Quad } from '../src/lib/scan';

export function reduzir(d: Uint8Array, W: number, H: number, alvo: number) {
  const k = alvo / Math.max(W, H), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k)), o = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // média da caixa (como o drawImage reduzido do navegador)
    const x0 = Math.floor(x / k), x1 = Math.max(x0 + 1, Math.floor((x + 1) / k)), y0 = Math.floor(y / k), y1 = Math.max(y0 + 1, Math.floor((y + 1) / k));
    let r = 0, g = 0, b = 0, n = 0;
    for (let yy = y0; yy < y1 && yy < H; yy++) for (let xx = x0; xx < x1 && xx < W; xx++) { const p = (yy * W + xx) * 4; r += d[p]; g += d[p + 1]; b += d[p + 2]; n++; }
    const q = (y * w + x) * 4; o[q] = r / n; o[q + 1] = g / n; o[q + 2] = b / n; o[q + 3] = 255;
  }
  return { d: o, w, h };
}
export const erroCantos = (a: Quad, b: Quad, W: number, H: number) => Math.max(...a.map((p, i) => Math.hypot((p[0] - b[i][0]) * W, (p[1] - b[i][1]) * H))) / Math.hypot(W, H);

export function medir(pasta = 'e2e/fixtures/cenas') {
  const gab = JSON.parse(readFileSync(`${pasta}/cenas.json`, 'utf8')) as { arquivo: string; cantos: Quad }[];
  return gab.map((g) => {
    const img = jpeg.decode(readFileSync(`${pasta}/${g.arquivo}`), { useTArray: true });
    const r = reduzir(img.data, img.width, img.height, DETECT_SIZE);
    const t = performance.now(), q = detectRGBA(r.d, r.w, r.h), ms = performance.now() - t;
    return { arquivo: g.arquivo, erro: q ? erroCantos(q, g.cantos, img.width, img.height) : null, ms, q };
  });
}
if (process.argv[1]?.endsWith('medir-deteccao.ts')) {
  for (const r of medir()) console.log(r.arquivo.padEnd(18), r.erro == null ? 'NÃO ACHOU' : (r.erro * 100).toFixed(2) + '%', r.ms.toFixed(0) + 'ms');
}
