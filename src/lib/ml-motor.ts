/**
 * Carrega a rede de cantos (ml.ts) no Web Worker: modelo e runtime vêm do próprio app (guardados no aparelho),
 * nada é baixado de fora e a foto não sai do aparelho. Se o aparelho não tiver WebAssembly com SIMD
 * (iPhone com iOS antigo), devolve null e o app usa só o detector de bordas.
 */
import urlModelo from 'scanic-ml/dist/doccornernet_lean.ort?url';
import urlWasm from 'scanic-ml/dist/ort-wasm-simd-threaded.wasm?url';
import urlMjs from 'scanic-ml/dist/ort-wasm-simd-threaded.mjs?url';
import { ML_TAM, type Rodar } from './ml';

let motor: Promise<Rodar | null> | null = null;
export function motorML(): Promise<Rodar | null> {
  if (!motor) motor = (async () => {
    try {
      const ort = await import('ort-minimo');
      ort.env.wasm.wasmPaths = { mjs: new URL(urlMjs, self.location.href).href, wasm: new URL(urlWasm, self.location.href).href };
      ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false;
      const bytes = new Uint8Array(await (await fetch(urlModelo)).arrayBuffer());
      const s = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      return (e: Float32Array) => s.run({ [s.inputNames[0]]: new ort.Tensor('float32', e, [1, ML_TAM, ML_TAM, 3]) });
    } catch (e) { console.warn('rede de cantos indisponível:', e); return null; }
  })();
  return motor;
}
