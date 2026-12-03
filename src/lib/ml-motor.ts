/**
 * Carrega as duas redes no Web Worker com o ONNX Runtime Web (WebAssembly): a de cantos (DocCornerNet LEAN,
 * scanic-ml, MIT) e a de aplanar (UVDoc, MIT, pesos em 8 bits). Modelos e runtime vêm do próprio app — nada é
 * baixado de outro lugar e a foto não sai do aparelho. Ficam guardados no aparelho depois do primeiro uso.
 * Se algo falhar (iPhone sem WebAssembly SIMD, memória), cada motor devolve null e o app segue sem ele.
 */
import urlCantos from 'scanic-ml/dist/doccornernet_lean.ort?url';
import urlUV from '../modelos/uvdoc-q8.onnx?url';
import urlWasm from '@ortdist/ort-wasm-simd-threaded.wasm?url';
import { ML_TAM, type Rodar } from './ml';
import { UV_A, UV_L } from './uvdoc';

type Ort = typeof import('onnxruntime-web/wasm');
let ortP: Promise<Ort> | null = null;
function runtime() {
  if (!ortP) ortP = import('onnxruntime-web/wasm').then((ort) => {
    ort.env.wasm.wasmPaths = { wasm: new URL(urlWasm, self.location.href).href };
    ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; ort.env.logLevel = 'fatal'; // sem avisos do runtime no console
    return ort;
  });
  return ortP;
}
const baixar = async (url: string) => { const r = await fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status} ao baixar ${url.split('/').pop()}`); return new Uint8Array(await r.arrayBuffer()); };
/** Por que cada rede não está rodando (para o diagnóstico em Ajustes e o aviso no Fotos para PDF). */
export const erros: { ml: string | null; uv: string | null } = { ml: null, uv: null };
const texto = (e: unknown) => String((e as Error)?.message ?? e).slice(0, 300);
// menos memória (o iPhone fecha o worker se passar do limite): sem arena e sem plano de memória antecipado
const opcoes = { executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableCpuMemArena: false, enableMemPattern: false } as const;

let cantos: Promise<Rodar | null> | null = null;
export function motorML(): Promise<Rodar | null> {
  if (!cantos) cantos = (async () => {
    try {
      const ort = await runtime(), s = await ort.InferenceSession.create(await baixar(urlCantos), opcoes);
      return (e: Float32Array) => s.run({ [s.inputNames[0]]: new ort.Tensor('float32', e, [1, ML_TAM, ML_TAM, 3]) }) as unknown as ReturnType<Rodar>;
    } catch (e) { erros.ml = texto(e); console.warn('rede de cantos indisponível:', e); cantos = null; return null; }
  })();
  return cantos;
}
let uv: Promise<((e: Float32Array) => Promise<Float32Array>) | null> | null = null;
export function motorUV() {
  if (!uv) uv = (async () => {
    try {
      const ort = await runtime(), s = await ort.InferenceSession.create(await baixar(urlUV), opcoes);
      return async (e: Float32Array) => (await s.run({ imagem: new ort.Tensor('float32', e, [1, 3, UV_A, UV_L]) })).grade.data as Float32Array;
    } catch (e) { erros.uv = texto(e); console.warn('UVDoc indisponível:', e); uv = null; return null; }
  })();
  return uv;
}
