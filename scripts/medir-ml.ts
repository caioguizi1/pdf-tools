/** Mede a detecção completa (rede neural + bordas) nos dois bancos de cenas. Uso: npx tsx scripts/medir-ml.ts */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import jpeg from 'jpeg-js';
import { reduzir } from './medir-deteccao';
import { DETECT_SIZE, acabarCantos, detectarDetalhe, type Quad } from '../src/lib/scan';
import { ML_TAM, cantosML, confirmarML, type Rodar } from '../src/lib/ml';

const dirMl = resolve('node_modules/scanic-ml/dist') + '/', dirOrt = resolve('node_modules/scanic/dist') + '/';
export async function motorNode(): Promise<Rodar> {
  const ort: any = await import(dirOrt + 'scanic-ort.wasm.min.js');
  ort.env.wasm.wasmPaths = dirMl; ort.env.wasm.numThreads = 1;
  const s = await ort.InferenceSession.create(new Uint8Array(readFileSync(dirMl + 'doccornernet_lean.ort')), { executionProviders: ['wasm'] });
  return (e) => s.run({ [s.inputNames[0]]: new ort.Tensor('float32', e, [1, ML_TAM, ML_TAM, 3]) });
}
/** Erro do pior canto (% da diagonal), sem depender de qual canto a folha chama de "primeiro". */
export const erro = (a: Quad, b: Quad, W: number, H: number) => Math.min(...[0, 1, 2, 3].map((k) => Math.max(...a.map((p, i) => Math.hypot((p[0] - b[(i + k) % 4][0]) * W, (p[1] - b[(i + k) % 4][1]) * H))))) / Math.hypot(W, H);

/** O mesmo caminho do app: rede (2 passadas) → bordas → confirmação se divergirem. */
export async function detectarCompleto(rodar: Rodar, d: Uint8Array, W: number, H: number) {
  const r = reduzir(d, W, H, 1100), ml = await cantosML(rodar, r.d, r.w, r.h);
  const p = reduzir(d, W, H, DETECT_SIZE);
  let det = detectarDetalhe(p.d, p.w, p.h, ml?.q);
  if (det?.divergiu && det.bordas && ml) det = detectarDetalhe(p.d, p.w, p.h, ml.q, await confirmarML(rodar, r.d, r.w, r.h, det.bordas));
  if (det) det = { ...det, q: acabarCantos(r.d, r.w, r.h, det.q) };
  return { det, ml };
}
export async function medirTudo(pastas = ['e2e/fixtures/cenas', 'e2e/fixtures/cenas-dificeis']) {
  const rodar = await motorNode(), res: { arquivo: string; erro: number; fonte?: string; ms: number; soMl: number | null }[] = [];
  for (const pasta of pastas) {
    for (const g of JSON.parse(readFileSync(`${pasta}/cenas.json`, 'utf8'))) {
      const img = jpeg.decode(readFileSync(`${pasta}/${g.arquivo}`), { useTArray: true });
      const t = performance.now(), { det, ml } = await detectarCompleto(rodar, img.data, img.width, img.height);
      res.push({ arquivo: g.arquivo, erro: det ? erro(det.q, g.cantos, img.width, img.height) : 1, fonte: det?.fonte, ms: performance.now() - t, soMl: ml ? erro(ml.q, g.cantos, img.width, img.height) : null });
    }
  }
  return res;
}
if (process.argv[1]?.endsWith('medir-ml.ts')) {
  const r = await medirTudo();
  for (const x of r) console.log(x.arquivo.padEnd(22), (x.erro * 100).toFixed(2).padStart(6) + '%', (x.fonte ?? '-').padEnd(6), 'só rede', x.soMl == null ? '-' : (x.soMl * 100).toFixed(2) + '%', x.ms.toFixed(0) + 'ms');
  console.log('PIOR', (Math.max(...r.map((x) => x.erro)) * 100).toFixed(2) + '%', 'MÉDIA', (r.reduce((a, x) => a + x.erro, 0) / r.length * 100).toFixed(2) + '%');
}
