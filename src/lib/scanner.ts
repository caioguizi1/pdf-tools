/**
 * O caminho completo de uma foto até os cantos da folha, igual no worker (app) e nos testes (Node):
 * 1) a UVDoc aplana a foto (papel curvado/dobrado fica plano, perspectiva já sai quase toda);
 * 2) a rede de cantos acha a folha na foto aplanada; as bordas da foto conferem;
 * 3) na foto aplanada a folha é um retângulo alinhado: cada lado vira a reta de borda mais apoiada;
 * 4) o texto diz se a folha está de lado.
 * Sem a UVDoc (aparelho sem WebAssembly SIMD, modelo indisponível), faz o caminho de antes na foto original.
 */
import { DETECT_SIZE, acabarCantos, detectRGBA, detectarDetalhe, endireitarPeloTexto, ladosRetos, orientarTexto, outSize, recolher, warpRGBA, type Quad } from './scan';
import { cantosML, confirmarML, type Rodar } from './ml';
import { UV_A, UV_L, aplanar, entradaUV, proporcaoDaFolha, type Grade } from './uvdoc';

export interface Motores { rodarML: Rodar | null; rodarUV: ((entrada: Float32Array) => Promise<Float32Array>) | null }
/** F: a foto de trabalho (aplanada, quando a UVDoc rodou), w×h; quad e giro valem nela. */
export interface Achado { F: Uint8ClampedArray; w: number; h: number; grade: Grade | null; quad: Quad | null; giro: number; fonte: string; prop?: number | null; motivo?: string | null }

/** Reduz RGBA W×H para caber em `alvo` px no lado maior (média da caixa, como o navegador). */
export function reduzir(d: ArrayLike<number>, W: number, H: number, alvo: number) {
  const k = Math.min(1, alvo / Math.max(W, H)), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k)), o = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor(x / k), x1 = Math.min(W, Math.max(x0 + 1, Math.floor((x + 1) / k))), y0 = Math.floor(y / k), y1 = Math.min(H, Math.max(y0 + 1, Math.floor((y + 1) / k)));
    let r = 0, g = 0, b = 0, n = 0;
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const p = (yy * W + xx) * 4; r += d[p]; g += d[p + 1]; b += d[p + 2]; n++; }
    const q = (y * w + x) * 4; o[q] = r / n; o[q + 1] = g / n; o[q + 2] = b / n; o[q + 3] = 255;
  }
  return { d: o, w, h };
}

/** Endireita uma versão pequena e vê para que lado corre o texto. */
export function orientar(d: ArrayLike<number>, W: number, H: number, q: Quad, prop?: number | null) {
  const [ow, oh] = outSize(q, W, H, 420, prop), o = new Uint8ClampedArray(ow * oh * 4);
  warpRGBA(d as Uint8ClampedArray, W, H, q, o, ow, oh, 'original');
  return orientarTexto(o, ow, oh);
}

/**
 * c: foto de trabalho (RGBA W×H, ~1100 px). aplanarFoto: passar pela UVDoc (foto nova). retangular: a foto já
 * é aplanada (botão Automático numa foto que já passou pela UVDoc).
 */
export async function acharFolha(m: Motores, c: Uint8ClampedArray, W: number, H: number, { aplanarFoto = true, retangular = false, log = [] as string[] } = {}): Promise<Achado> {
  // 1) a folha na foto como veio
  const r1 = await acharNaFoto(m, c, W, H, retangular, undefined, undefined, log);
  log.push(`1) foto ${W}×${H}: ${r1.quad ? 'folha achada (' + r1.fonte + ')' : 'folha não achada'}`);
  if (!aplanarFoto) return { F: c, w: W, h: H, grade: null, ...r1 };
  if (!r1.quad) return { F: c, w: W, h: H, grade: null, ...r1 }; // sem folha na foto: nada a desentortar (marca à mão)
  if (!m.rodarUV) { log.push('2) rede de aplanar não carregou'); return { F: c, w: W, h: H, grade: null, ...r1, motivo: 'a rede de aplanar não carregou' }; }
  // 2) a UVDoc olha a região da folha (com folga) e aplana
  try {
    const q = r1.quad;
    let x0 = 0, y0 = 0, x1 = 1, y1 = 1;
    if (q) {
      const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]), fx = (Math.max(...xs) - Math.min(...xs)) * 0.07, fy = (Math.max(...ys) - Math.min(...ys)) * 0.07;
      x0 = Math.max(0, Math.min(...xs) - fx); x1 = Math.min(1, Math.max(...xs) + fx); y0 = Math.max(0, Math.min(...ys) - fy); y1 = Math.min(1, Math.max(...ys) + fy);
    }
    const caixa = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    const g = await m.rodarUV(entradaUV(c, W, H, { x: x0 * W, y: y0 * H, w: caixa.w * W, h: caixa.h * H }));
    const grade: Grade = { g, caixa, W, H };
    const k = 1100 / Math.max(caixa.w * W, caixa.h * H), w = Math.max(64, Math.round(caixa.w * W * k)), h = Math.max(64, Math.round(caixa.h * H * k));
    const F = aplanar(c, W, H, grade, new Uint8ClampedArray(w * h * 4), w, h);
    log.push(`2) aplanada: recorte ${caixa.w.toFixed(2)}×${caixa.h.toFixed(2)} da foto → ${w}×${h}`);
    // 3) na foto aplanada a folha é um retângulo alinhado. Ela ocupa quase tudo, e aí a rede de cantos às vezes
    // não tem certeza: aceita menos certeza e, sem nada, parte de onde a folha deve estar (o recorte foi feito
    // em volta dela, com folga), para as bordas acharem o lugar exato.
    const guia: Quad | undefined = q ? [[0.12, 0.12], [0.88, 0.12], [0.88, 0.88], [0.12, 0.88]] : undefined;
    const r2 = await acharNaFoto(m, F, w, h, true, (qq) => proporcaoDaFolha(qq, 0, { g, caixa, W, H }), guia, log);
    log.push(`3) na aplanada: ${r2.quad ? 'folha achada (' + r2.fonte + ')' : 'folha não achada'}`);
    if (!r2.quad) return { F: c, w: W, h: H, grade: null, ...r1, motivo: q ? 'a folha não apareceu na foto aplanada' : null };
    return { F, w, h, grade, ...r2, prop: proporcaoDaFolha(r2.quad, 0, grade) };
  } catch (e) { console.warn('UVDoc:', e); log.push('2) erro ao aplanar: ' + String((e as Error)?.message ?? e)); return { F: c, w: W, h: H, grade: null, ...r1, motivo: 'erro ao aplanar: ' + String((e as Error)?.message ?? e).slice(0, 200) }; }
}

async function acharNaFoto(m: Motores, F: Uint8ClampedArray, W: number, H: number, plano: boolean, prop?: (q: Quad) => number, guiaPadrao?: Quad, log: string[] = []) {
  const peq = reduzir(F, W, H, DETECT_SIZE);
  let ml = null;
  if (m.rodarML) { try { ml = await cantosML(m.rodarML, F, W, H, plano ? 0.15 : 0.5); } catch (e) { console.warn(e); log.push('   rede de cantos: erro ' + String((e as Error)?.message ?? e)); } }
  if (plano) log.push(`   rede de cantos: ${ml ? 'achou (certeza ' + Math.round(ml.chance * 100) + '%)' : 'não achou'}`);
  let quad: Quad | null = null, fonte = 'bordas';
  if (plano) {
    const det = detectarDetalhe(peq.d, peq.w, peq.h, ml?.q, false, true), guia = det?.q ?? ml?.q ?? guiaPadrao ?? null;
    if (guia) { quad = endireitarPeloTexto(F, W, H, recolher(ladosRetos(F, W, H, guia), W, H)); fonte = det?.fonte ?? (ml ? 'ml' : 'recorte'); }
  } else if (ml) {
    let det = detectarDetalhe(peq.d, peq.w, peq.h, ml.q);
    if (det?.divergiu && det.bordas) det = detectarDetalhe(peq.d, peq.w, peq.h, ml.q, await confirmarML(m.rodarML!, F, W, H, det.bordas));
    if (det) { quad = acabarCantos(F, W, H, det.q); fonte = det.fonte; }
  } else quad = detectRGBA(peq.d, peq.w, peq.h);
  return { quad, giro: quad ? orientar(F, W, H, quad, prop?.(quad)) : 0, fonte };
}
export { UV_A, UV_L };
