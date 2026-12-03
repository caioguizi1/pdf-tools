/// <reference lib="webworker" />
/**
 * Fotos para PDF em segundo plano (Web Worker): a tela não trava enquanto as fotos são lidas e as páginas preparadas.
 * Usa o mesmo motor (scan.ts). Precisa de OffscreenCanvas (iOS 16.4+); sem ele, o app faz o mesmo trabalho na tela.
 * Pedidos são atendidos um de cada vez (pouca memória).
 */
import { DETECT_SIZE, acabarCantos, detectRGBA, detectarDetalhe, girarCantos, orientarTexto, outSize, warpRGBA, type Filtro, type Quad } from './scan';
import { cantosML, confirmarML } from './ml';
import { motorML } from './ml-motor';

declare const self: DedicatedWorkerGlobalScope;

export type PedidoScan =
  | { id: number; tipo: 'previa'; file: Blob }
  | { id: number; tipo: 'achar'; imagem: ImageBitmap }
  | { id: number; tipo: 'pagina'; file: Blob; rot: number; quad: Quad; giro: number; filtro: Filtro; inteira: boolean; qualidade: number; cap?: number };

function desenhar(src: ImageBitmap, rot: number, cap: number) {
  const w0 = src.width, h0 = src.height, k = Math.min(1, cap / Math.max(w0, h0));
  const w = Math.round(w0 * k), h = Math.round(h0 * k), sw = rot % 180 ? h : w, sh = rot % 180 ? w : h;
  const c = new OffscreenCanvas(sw, sh), ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.translate(sw / 2, sh / 2); ctx.rotate((rot * Math.PI) / 180); ctx.drawImage(src, -w / 2, -h / 2, w, h);
  return c;
}

async function atender(p: PedidoScan): Promise<{ resposta: object; transferir: Transferable[] }> {
  if (p.tipo === 'achar') { // de novo, numa imagem já aberta (botão Automático na conferência)
    const c = new OffscreenCanvas(p.imagem.width, p.imagem.height); c.getContext('2d', { willReadFrequently: true })!.drawImage(p.imagem, 0, 0); p.imagem.close();
    const k = DETECT_SIZE / Math.max(c.width, c.height), w = Math.max(8, Math.round(c.width * k)), h = Math.max(8, Math.round(c.height * k));
    const pq = new OffscreenCanvas(w, h), pc = pq.getContext('2d', { willReadFrequently: true })!; pc.drawImage(c, 0, 0, w, h);
    return { resposta: await achar(c, pc.getImageData(0, 0, w, h).data, w, h), transferir: [] };
  }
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
      const peq = pc.getImageData(0, 0, w, h).data;
      const { quad, giro, fonte } = await achar(c, peq, w, h);
      const imagem = c.transferToImageBitmap();
      return { resposta: { imagem, quad, giro, fonte }, transferir: [imagem] };
    }
    // a página final em JPEG, já endireitada e com a aparência
    const c = desenhar(bmp, p.rot, 3200);
    let saida: OffscreenCanvas = c;
    if (!(p.inteira && p.filtro === 'original')) {
      const W = c.width, H = c.height, sd = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data;
      const q = girarCantos(p.quad, p.giro ?? 0), [ow, oh] = outSize(q, W, H, p.cap ?? 2400), img = new ImageData(ow, oh);
      warpRGBA(sd, W, H, q, img.data, ow, oh, p.filtro);
      saida = new OffscreenCanvas(ow, oh); saida.getContext('2d')!.putImageData(img, 0, 0);
    }
    const blob = await saida.convertToBlob({ type: 'image/jpeg', quality: p.qualidade });
    const jpg = await blob.arrayBuffer();
    return { resposta: { jpg, w: saida.width, h: saida.height }, transferir: [jpg] };
  } finally { bmp.close(); }
}

/**
 * Onde está a folha: a rede neural (treinada com fotos reais) diz onde ela está; o detector de bordas confere
 * (e, se discordarem, a rede olha de perto onde as bordas acharam); por fim os lados são encaixados nas bordas
 * da foto em 1100 px e o texto diz se a folha está de lado.
 */
async function achar(c: OffscreenCanvas, peq: Uint8ClampedArray, w: number, h: number) {
  const W = c.width, H = c.height, grande = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data;
  const rodar = await motorML();
  let det = null, ml = null;
  if (rodar) {
    try {
      ml = await cantosML(rodar, grande, W, H);
      det = detectarDetalhe(peq, w, h, ml?.q);
      if (det?.divergiu && det.bordas && ml) det = detectarDetalhe(peq, w, h, ml.q, await confirmarML(rodar, grande, W, H, det.bordas));
    } catch (e) { console.warn(e); det = null; }
  }
  if (!det) { const q = detectRGBA(peq, w, h); return { quad: q, giro: q ? orientar(grande, W, H, q) : 0, fonte: 'bordas' }; }
  const quad = acabarCantos(grande, W, H, det.q);
  return { quad, giro: orientar(grande, W, H, quad), fonte: det.fonte };
}
/** Endireita uma versão pequena e vê para que lado corre o texto. */
function orientar(d: Uint8ClampedArray, W: number, H: number, q: Quad) {
  const [ow, oh] = outSize(q, W, H, 420), o = new Uint8ClampedArray(ow * oh * 4);
  warpRGBA(d, W, H, q, o, ow, oh, 'original');
  return orientarTexto(o, ow, oh);
}

let fila = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<PedidoScan>) => {
  fila = fila.then(async () => {
    try { const { resposta, transferir } = await atender(data); self.postMessage({ id: data.id, ok: true, ...resposta }, transferir); }
    catch (e) { self.postMessage({ id: data.id, ok: false, erro: String((e as Error)?.message || e) }); }
  });
};
self.postMessage({ pronto: typeof OffscreenCanvas !== 'undefined' && 'convertToBlob' in OffscreenCanvas.prototype });
