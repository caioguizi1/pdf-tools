/// <reference lib="webworker" />
/**
 * Fotos para PDF em segundo plano (Web Worker): a tela não trava enquanto as fotos são lidas e as páginas preparadas.
 * Usa o mesmo motor do app e dos testes (scanner.ts). Precisa de OffscreenCanvas (iOS 16.4+); sem ele, o app faz
 * o trabalho na tela (sem as redes). Pedidos são atendidos um de cada vez (pouca memória).
 */
import { girarCantos, outSize, propGirada, warpRGBA, type Filtro, type Quad } from './scan';
import { acharFolha } from './scanner';
import { erros, motorML, motorUV } from './ml-motor';
import { entradaML } from './ml';
import { entradaUV } from './uvdoc';
import { malhaDaPagina, type Grade } from './uvdoc';
import { warpMalha } from './malha';

declare const self: DedicatedWorkerGlobalScope;

export type PedidoScan =
  | { id: number; tipo: 'previa'; file: Blob }
  | { id: number; tipo: 'achar'; imagem: ImageBitmap; retangular: boolean }
  | { id: number; tipo: 'teste' }
  | { id: number; tipo: 'diagnostico'; file: Blob }
  | { id: number; tipo: 'pagina'; file: Blob; rot: number; quad: Quad; giro: number; grade: Grade | null; prop: number | null; filtro: Filtro; inteira: boolean; qualidade: number; cap?: number };

function desenhar(src: ImageBitmap, rot: number, cap: number) {
  const w0 = src.width, h0 = src.height, k = Math.min(1, cap / Math.max(w0, h0));
  const w = Math.round(w0 * k), h = Math.round(h0 * k), sw = rot % 180 ? h : w, sh = rot % 180 ? w : h;
  const c = new OffscreenCanvas(sw, sh), ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.translate(sw / 2, sh / 2); ctx.rotate((rot * Math.PI) / 180); ctx.drawImage(src, -w / 2, -h / 2, w, h);
  return c;
}
const pixels = (c: OffscreenCanvas) => c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data;
const motores = async (uv: boolean) => ({ rodarML: await motorML(), rodarUV: uv ? await motorUV() : null });

/** Diagnóstico (Ajustes › Testar o scanner): carrega e roda as duas redes numa imagem cinza, mede o tempo. */
async function testar() {
  const linhas: string[] = [], t0 = performance.now();
  const ml = await motorML(), t1 = performance.now();
  linhas.push(ml ? `Cantos: carregou em ${((t1 - t0) / 1000).toFixed(1)} s` : `Cantos: não carregou (${erros.ml})`);
  if (ml) { try { const t = performance.now(); await ml(entradaML(new Uint8ClampedArray(64 * 64 * 4).fill(200), 64, 64)); linhas.push(`Cantos: rodou em ${((performance.now() - t) / 1000).toFixed(2)} s`); } catch (e) { linhas.push('Cantos: erro ao rodar (' + String((e as Error)?.message ?? e).slice(0, 200) + ')'); } }
  const t2 = performance.now(), uv = await motorUV(), t3 = performance.now();
  linhas.push(uv ? `Aplanar: carregou em ${((t3 - t2) / 1000).toFixed(1)} s` : `Aplanar: não carregou (${erros.uv})`);
  if (uv) { try { const t = performance.now(); await uv(entradaUV(new Uint8ClampedArray(64 * 64 * 4).fill(200), 64, 64)); linhas.push(`Aplanar: rodou em ${((performance.now() - t) / 1000).toFixed(1)} s`); } catch (e) { linhas.push('Aplanar: erro ao rodar (' + String((e as Error)?.message ?? e).slice(0, 200) + ')'); } }
  linhas.push('WebAssembly SIMD: ' + (WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])) ? 'sim' : 'não'));
  return linhas;
}

async function atender(p: PedidoScan): Promise<{ resposta: object; transferir: Transferable[] }> {
  if (p.tipo === 'teste') return { resposta: { linhas: await testar() }, transferir: [] };
  if (p.tipo === 'diagnostico') { // Ajustes › Testar com uma foto: o mesmo caminho de uma foto nova, contando cada etapa
    const t0 = performance.now(), log: string[] = [];
    let b: ImageBitmap | undefined;
    try { b = await createImageBitmap(p.file, { imageOrientation: 'from-image', resizeWidth: 1100, resizeQuality: 'high' }); } catch { b = await createImageBitmap(p.file, { imageOrientation: 'from-image' }); }
    log.push(`foto: ${(p.file.size / 1e6).toFixed(1)} MB, aberta em ${b.width}×${b.height}`);
    const c = desenhar(b, 0, 1100); b.close();
    const r = await acharFolha(await motores(true), pixels(c), c.width, c.height, { log });
    log.push(r.grade ? `resultado: DESENTORTADA${r.giro ? ', girada ' + r.giro + '°' : ''}` : `resultado: sem desentortar${r.motivo ? ' (' + r.motivo + ')' : ''}`);
    log.push(`tempo: ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    return { resposta: { linhas: log }, transferir: [] };
  }
  if (p.tipo === 'achar') { // de novo, numa imagem já aberta (botão Automático na conferência)
    const c = new OffscreenCanvas(p.imagem.width, p.imagem.height); c.getContext('2d', { willReadFrequently: true })!.drawImage(p.imagem, 0, 0); p.imagem.close();
    const r = await acharFolha(await motores(false), pixels(c), c.width, c.height, { aplanarFoto: false, retangular: p.retangular });
    return { resposta: { quad: r.quad, giro: r.giro, fonte: r.fonte }, transferir: [] };
  }
  // miniatura: pede a foto já reduzida (bem mais rápido que abrir os 12 MP); se o navegador não souber, abre inteira
  let bmp: ImageBitmap | undefined;
  if (p.tipo === 'previa') { try { bmp = await createImageBitmap(p.file, { imageOrientation: 'from-image', resizeWidth: 1100, resizeQuality: 'high' }); } catch { /* abre inteira */ } }
  if (!bmp) bmp = await createImageBitmap((p as { file: Blob }).file, { imageOrientation: 'from-image' });
  try {
    if (p.tipo === 'previa') { // foto de trabalho (até 1100 px), aplanada pela UVDoc, e onde está a folha
      const c = desenhar(bmp, 0, 1100), W = c.width, H = c.height;
      const r = await acharFolha(await motores(true), pixels(c), W, H);
      const saida = new OffscreenCanvas(r.w, r.h); saida.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(r.F), r.w, r.h), 0, 0);
      const imagem = saida.transferToImageBitmap();
      const motivo = r.grade ? null : r.motivo === 'a rede de aplanar não carregou' && erros.uv ? r.motivo + ' (' + erros.uv + ')' : r.motivo ?? null;
      return { resposta: { imagem, quad: r.quad, giro: r.giro, fonte: r.fonte, grade: r.grade, prop: r.prop ?? null, motivo }, transferir: [imagem] };
    }
    // a página final em JPEG: aplanada, endireitada, em pé e com a aparência — direto da foto em alta
    let saida: OffscreenCanvas;
    if (p.grade) {
      const c = desenhar(bmp, 0, 3200), W = c.width, H = c.height, sd = pixels(c);
      // a foto aplanada, como aparece na tela (girada): a proporção dela vem do recorte da UVDoc
      const fw = p.grade.caixa.w * W, fh = p.grade.caixa.h * H, Wr = p.rot % 180 ? fh : fw, Hr = p.rot % 180 ? fw : fh;
      const q = girarCantos(p.quad, p.giro ?? 0), [ow, oh] = outSize(q, Wr, Hr, p.cap ?? 2400, propGirada(p.prop, p.giro ?? 0)), img = new ImageData(ow, oh);
      warpMalha(sd, W, H, malhaDaPagina(q, p.rot, p.grade), img.data, ow, oh, p.filtro);
      saida = new OffscreenCanvas(ow, oh); saida.getContext('2d')!.putImageData(img, 0, 0);
    } else {
      const c = desenhar(bmp, p.rot, 3200);
      saida = c;
      if (!(p.inteira && p.filtro === 'original' && !p.giro)) {
        const W = c.width, H = c.height, sd = pixels(c);
        const q = girarCantos(p.quad, p.giro ?? 0), [ow, oh] = outSize(q, W, H, p.cap ?? 2400), img = new ImageData(ow, oh);
        warpRGBA(sd, W, H, q, img.data, ow, oh, p.filtro);
        saida = new OffscreenCanvas(ow, oh); saida.getContext('2d')!.putImageData(img, 0, 0);
      }
    }
    const blob = await saida.convertToBlob({ type: 'image/jpeg', quality: p.qualidade });
    const jpg = await blob.arrayBuffer();
    return { resposta: { jpg, w: saida.width, h: saida.height }, transferir: [jpg] };
  } finally { bmp.close(); }
}

let fila = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<PedidoScan>) => {
  fila = fila.then(async () => {
    try { const { resposta, transferir } = await atender(data); self.postMessage({ id: data.id, ok: true, ...resposta }, transferir); }
    catch (e) { self.postMessage({ id: data.id, ok: false, erro: String((e as Error)?.message || e) }); }
  });
};
self.postMessage({ pronto: typeof OffscreenCanvas !== 'undefined' && 'convertToBlob' in OffscreenCanvas.prototype });
