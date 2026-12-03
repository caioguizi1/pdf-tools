/**
 * Mede a detecção completa (UVDoc + rede de cantos + bordas), o mesmo caminho do app (src/lib/scanner.ts),
 * nos dois bancos de cenas. Uso: npx tsx scripts/medir-ml.ts [--sem-uvdoc]
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import jpeg from 'jpeg-js';
import type { Quad } from '../src/lib/scan';
import { ML_TAM } from '../src/lib/ml';
import { UV_A, UV_L, naGrade } from '../src/lib/uvdoc';
import { acharFolha, reduzir, type Motores } from '../src/lib/scanner';

export async function motoresNode(uv = true): Promise<Motores> {
  const dist = resolve('node_modules/onnxruntime-web/dist') + '/';
  const ort: any = await import(dist + 'ort.wasm.min.mjs');
  ort.env.wasm.wasmPaths = dist; ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error';
  const sML = await ort.InferenceSession.create(new Uint8Array(readFileSync('node_modules/scanic-ml/dist/doccornernet_lean.ort')), { executionProviders: ['wasm'] });
  const sUV = uv ? await ort.InferenceSession.create(new Uint8Array(readFileSync('src/modelos/uvdoc-q8.onnx')), { executionProviders: ['wasm'] }) : null;
  return {
    rodarML: (e) => sML.run({ [sML.inputNames[0]]: new ort.Tensor('float32', e, [1, ML_TAM, ML_TAM, 3]) }),
    rodarUV: sUV ? async (e) => (await sUV.run({ imagem: new ort.Tensor('float32', e, [1, 3, UV_A, UV_L]) })).grade.data : null,
  };
}
/** Erro do pior canto (% da diagonal), sem depender de qual canto a folha chama de "primeiro". */
export const erro = (a: Quad, b: Quad, W: number, H: number) => Math.min(...[0, 1, 2, 3].map((k) => Math.max(...a.map((p, i) => Math.hypot((p[0] - b[(i + k) % 4][0]) * W, (p[1] - b[(i + k) % 4][1]) * H))))) / Math.hypot(W, H);

/** Detecta numa foto (RGBA W×H): cantos na foto ORIGINAL (o que a página vai recortar). */
export async function detectarCompleto(m: Motores, d: Uint8Array, W: number, H: number) {
  const c = reduzir(d, W, H, 1100), r = await acharFolha(m, c.d, c.w, c.h);
  const q = r.quad && r.grade ? (r.quad.map(([x, y]) => naGrade(r.grade!, x, y)) as Quad) : r.quad;
  return { ...r, qOriginal: q };
}
export async function medirTudo(uv = true, pastas = ['e2e/fixtures/cenas', 'e2e/fixtures/cenas-dificeis']) {
  const m = await motoresNode(uv), res: { arquivo: string; erro: number; fonte: string; ms: number; giro: number }[] = [];
  for (const pasta of pastas) for (const g of JSON.parse(readFileSync(`${pasta}/cenas.json`, 'utf8'))) {
    const img = jpeg.decode(readFileSync(`${pasta}/${g.arquivo}`), { useTArray: true });
    const t = performance.now(), r = await detectarCompleto(m, img.data, img.width, img.height);
    res.push({ arquivo: g.arquivo, erro: r.qOriginal ? erro(r.qOriginal, g.cantos, img.width, img.height) : 1, fonte: r.fonte, ms: performance.now() - t, giro: r.giro });
  }
  return res;
}
if (process.argv[1]?.endsWith('medir-ml.ts')) {
  const r = await medirTudo(!process.argv.includes('--sem-uvdoc'));
  for (const x of r) console.log(x.arquivo.padEnd(22), (x.erro * 100).toFixed(2).padStart(6) + '%', x.fonte.padEnd(6), 'giro', x.giro, x.ms.toFixed(0) + 'ms');
  console.log('PIOR', (Math.max(...r.map((x) => x.erro)) * 100).toFixed(2) + '%', 'MÉDIA', (r.reduce((a, x) => a + x.erro, 0) / r.length * 100).toFixed(2) + '%');
}
