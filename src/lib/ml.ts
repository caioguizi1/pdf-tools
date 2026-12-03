/**
 * Onde está a folha, por uma rede neural treinada com fotos reais de documentos (DocCornerNet LEAN, MIT,
 * via o pacote scanic-ml). Roda no próprio aparelho com ONNX Runtime em WebAssembly: a foto não sai dele.
 * Entrada 224×224 RGB normalizada (ImageNet), saída 4 cantos (0..1) e a chance de haver documento.
 * Aqui ficam só as contas (sem canvas), para rodar igual no Web Worker e nos testes (Node).
 */
import type { Pt, Quad } from './scan';

export const ML_TAM = 224;
const MEDIA = [0.485, 0.456, 0.406], DESVIO = [0.229, 0.224, 0.225];
/** Retângulo da foto (em pixels) que vai para a rede. */
export interface Ret { x: number; y: number; w: number; h: number }

/** Recorta `r` da imagem RGBA W×H e reduz para 224×224 (média da caixa, como o navegador) já normalizada. */
export function entradaML(d: ArrayLike<number>, W: number, H: number, r: Ret = { x: 0, y: 0, w: W, h: H }) {
  const f = new Float32Array(ML_TAM * ML_TAM * 3), kx = r.w / ML_TAM, ky = r.h / ML_TAM;
  for (let y = 0; y < ML_TAM; y++) {
    const y0 = Math.max(0, Math.floor(r.y + y * ky)), y1 = Math.min(H, Math.max(y0 + 1, Math.floor(r.y + (y + 1) * ky)));
    for (let x = 0; x < ML_TAM; x++) {
      const x0 = Math.max(0, Math.floor(r.x + x * kx)), x1 = Math.min(W, Math.max(x0 + 1, Math.floor(r.x + (x + 1) * kx)));
      let a = 0, b = 0, c = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const p = (yy * W + xx) * 4; a += d[p]; b += d[p + 1]; c += d[p + 2]; n++; }
      const o = (y * ML_TAM + x) * 3; n = n || 1;
      f[o] = (a / n / 255 - MEDIA[0]) / DESVIO[0]; f[o + 1] = (b / n / 255 - MEDIA[1]) / DESVIO[1]; f[o + 2] = (c / n / 255 - MEDIA[2]) / DESVIO[2];
    }
  }
  return f;
}
/** Saída da rede → cantos normalizados na foto inteira (TL, TR, BR, BL) e a chance de ser documento. */
export function saidaML(saidas: Record<string, { data: ArrayLike<number> }>, r: Ret, W: number, H: number) {
  let c: ArrayLike<number> | null = null, logit = 0;
  for (const k in saidas) { const v = saidas[k].data; if (v.length === 8) c = v; else if (v.length === 1) logit = v[0]; }
  if (!c) return null;
  const q = [0, 1, 2, 3].map((i) => [(r.x + c![2 * i] * r.w) / W, (r.y + c![2 * i + 1] * r.h) / H] as Pt) as Quad;
  return { q, chance: 1 / (1 + Math.exp(-logit)) };
}
/** Caixa em volta dos cantos com folga (fração do tamanho da caixa), presa na foto. */
export function caixa(q: Quad, W: number, H: number, folga = 0.12): Ret {
  const xs = q.map((p) => p[0] * W), ys = q.map((p) => p[1] * H);
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const fx = (x1 - x0) * folga + 4, fy = (y1 - y0) * folga + 4;
  x0 = Math.max(0, x0 - fx); y0 = Math.max(0, y0 - fy); x1 = Math.min(W, x1 + fx); y1 = Math.min(H, y1 + fy);
  return { x: x0, y: y0, w: Math.max(8, x1 - x0), h: Math.max(8, y1 - y0) };
}
/** Maior distância entre cantos correspondentes, em fração da diagonal da foto. */
export const distancia = (a: Quad, b: Quad, W: number, H: number) => Math.max(...a.map((p, i) => Math.hypot((p[0] - b[i][0]) * W, (p[1] - b[i][1]) * H))) / Math.hypot(W, H);

/** Quem roda a rede: no app, o ONNX Runtime no worker; nos testes, o mesmo runtime no Node. */
export type Rodar = (entrada: Float32Array) => Promise<Record<string, { data: ArrayLike<number> }>>;

/**
 * Detecção pela rede em duas passadas: a foto inteira acha a folha; a segunda olha só a região dela
 * (com folga), em resolução maior, e acerta os cantos com mais precisão.
 */
export async function cantosML(rodar: Rodar, d: ArrayLike<number>, W: number, H: number, minimo = 0.5) {
  const inteira = { x: 0, y: 0, w: W, h: H };
  const p1 = saidaML(await rodar(entradaML(d, W, H, inteira)), inteira, W, H);
  if (!p1 || p1.chance < minimo) return null;
  const r = caixa(p1.q, W, H);
  const p2 = saidaML(await rodar(entradaML(d, W, H, r)), r, W, H);
  return p2 && p2.chance >= minimo && distancia(p1.q, p2.q, W, H) < 0.08 ? p2 : p1;
}
/** A rede olha só em volta de um palpite (outro detector) e diz se a folha está mesmo ali. */
export async function confirmarML(rodar: Rodar, d: ArrayLike<number>, W: number, H: number, palpite: Quad) {
  const r = caixa(palpite, W, H);
  const p = saidaML(await rodar(entradaML(d, W, H, r)), r, W, H);
  return !!p && p.chance >= 0.5 && distancia(p.q, palpite, W, H) < 0.03;
}
