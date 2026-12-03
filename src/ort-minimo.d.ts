/** ONNX Runtime Web mínimo (vem com o pacote scanic; alias no vite.config.ts). */
declare module 'ort-minimo' {
  export const env: { wasm: { wasmPaths: string | { mjs?: string; wasm?: string }; numThreads: number; proxy: boolean } };
  export class Tensor { constructor(tipo: 'float32', dados: Float32Array, forma: number[]); }
  export class InferenceSession {
    static create(modelo: Uint8Array, opcoes?: object): Promise<InferenceSession>;
    readonly inputNames: string[];
    run(entradas: Record<string, Tensor>): Promise<Record<string, { data: ArrayLike<number> }>>;
  }
}
