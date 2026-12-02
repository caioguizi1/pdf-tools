/// <reference lib="webworker" />
/**
 * Fotos para PDF em segundo plano (Web Worker): a tela não trava enquanto as fotos são lidas e as páginas preparadas.
 * Usa o mesmo motor (scan.ts). Precisa de OffscreenCanvas (iOS 16.4+); sem ele, o app faz o mesmo trabalho na tela.
 * Pedidos são atendidos um de cada vez (pouca memória).
 */
import { DETECT_SIZE, detectRGBA, outSize, warpRGBA, type Filtro, type Quad } from './scan';

declare const self: DedicatedWorkerGlobalScope;

export type PedidoScan =
  | { id: number; tipo: 'previa'; file: Blob }
  | { id: number; tipo: 'pagina'; file: Blob; rot: number; quad: Quad; filtro: Filtro; inteira: boolean; qualidade: number; cap?: number };

function desenhar(src: ImageBitmap, rot: number, cap: number) {
  const w0 = src.width, h0 = src.height, k = Math.min(1, cap / Math.max(w0, h0));
  const w = Math.round(w0 * k), h = Math.round(h0 * k), sw = rot % 180 ? h : w, sh = rot % 180 ? w : h;
  const c = new OffscreenCanvas(sw, sh), ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.translate(sw / 2, sh / 2); ctx.rotate((rot * Math.PI) / 180); ctx.drawImage(src, -w / 2, -h / 2, w, h);
  return c;
}

async function atender(p: PedidoScan): Promise<{ resposta: object; transferir: Transferable[] }> {
  // miniatura: pede a foto já reduzida (bem mais rápido que abrir os 12 MP); se o navegador não souber, abre inteira
  let bmp: ImageBitmap | undefined;
  if (p.tipo === 'previa') { try { bmp = await createImageBitmap(p.file, { imageOrientation: 'from-image', resizeWidth: 1100, resizeQuality: 'high' }); } catch { /* abre inteira */ } }
  if (!bmp) bmp = await createImageBitmap(p.file, { imageOrientation: 'from-image' });
  try {
    if (p.tipo === 'previa') { // miniatura de trabalho (até 1100 px) + onde está o papel
      const c = desenhar(bmp, 0, 1100);
      const k = DETECT_SIZE / Math.max(c.width, c.height), w = Math.max(8, Math.round(c.width * k)), h = Math.max(8, Math.round(c.height * k));
      const pq = new OffscreenCanvas(w, h), pc = pq.getContext('2d', { willReadFrequently: true })!;
      pc.drawImage(c, 0, 0, w, h);
      const quad = detectRGBA(pc.getImageData(0, 0, w, h).data, w, h);
      const imagem = c.transferToImageBitmap();
      return { resposta: { imagem, quad }, transferir: [imagem] };
    }
    // a página final em JPEG, já endireitada e com a aparência
    const c = desenhar(bmp, p.rot, 3200);
    let saida: OffscreenCanvas = c;
    if (!(p.inteira && p.filtro === 'original')) {
      const W = c.width, H = c.height, sd = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data;
      const [ow, oh] = outSize(p.quad, W, H, p.cap ?? 2400), img = new ImageData(ow, oh);
      warpRGBA(sd, W, H, p.quad, img.data, ow, oh, p.filtro);
      saida = new OffscreenCanvas(ow, oh); saida.getContext('2d')!.putImageData(img, 0, 0);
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
