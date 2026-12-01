/* Fotos para PDF em segundo plano (Web Worker): a tela não trava enquanto as fotos são lidas e as páginas preparadas.
   Usa o mesmo motor (scan.js). Precisa de OffscreenCanvas (iPhone com iOS 16.4 ou mais novo);
   sem ele, o app faz o mesmo trabalho na tela (mais devagar). Pedidos são atendidos um de cada vez (pouca memória). */
importScripts('scan.js' + self.location.search);

function desenhar(src, rot, cap){
  const w0 = src.width, h0 = src.height, k = Math.min(1, cap / Math.max(w0, h0));
  const w = Math.round(w0 * k), h = Math.round(h0 * k), sw = rot % 180 ? h : w, sh = rot % 180 ? w : h;
  const c = new OffscreenCanvas(sw, sh), ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.translate(sw / 2, sh / 2); ctx.rotate(rot * Math.PI / 180); ctx.drawImage(src, -w / 2, -h / 2, w, h);
  return c;
}

async function atender({ tipo, file, rot = 0, quad, filtro, cap = 2400, qualidade = 0.85, inteira }){
  // miniatura: pede a foto já reduzida (bem mais rápido que abrir os 12 MP); se o navegador não souber, abre inteira
  let bmp;
  if (tipo === 'previa'){ try{ bmp = await createImageBitmap(file, { imageOrientation: 'from-image', resizeWidth: 1100, resizeQuality: 'high' }); }catch(e){} }
  if (!bmp) bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    if (tipo === 'previa'){ // miniatura de trabalho (até 1100 px) + onde está o papel
      const c = desenhar(bmp, 0, 1100);
      const k = Scan.DETECT_SIZE / Math.max(c.width, c.height), w = Math.max(8, Math.round(c.width * k)), h = Math.max(8, Math.round(c.height * k));
      const p = new OffscreenCanvas(w, h), pc = p.getContext('2d', { willReadFrequently: true }); pc.drawImage(c, 0, 0, w, h);
      const quadAchado = Scan.detectRGBA(pc.getImageData(0, 0, w, h).data, w, h);
      const imagem = c.transferToImageBitmap();
      return { resposta: { imagem, quad: quadAchado }, transferir: [imagem] };
    }
    // tipo 'pagina': a página final em JPEG, já endireitada e com a aparência
    const c = desenhar(bmp, rot, 3200);
    let saida = c;
    if (!(inteira && filtro === 'original')){
      const W = c.width, H = c.height, sd = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
      const [ow, oh] = Scan.outSize(quad, W, H, cap), img = new ImageData(ow, oh);
      Scan.warpRGBA(sd, W, H, quad, img.data, ow, oh, filtro);
      saida = new OffscreenCanvas(ow, oh); saida.getContext('2d').putImageData(img, 0, 0);
    }
    const blob = await saida.convertToBlob({ type: 'image/jpeg', quality: qualidade });
    const jpg = await blob.arrayBuffer();
    return { resposta: { jpg, w: saida.width, h: saida.height }, transferir: [jpg] };
  } finally { bmp.close(); }
}

let fila = Promise.resolve();
self.onmessage = ({ data }) => {
  fila = fila.then(async () => {
    try { const { resposta, transferir } = await atender(data); self.postMessage({ id: data.id, ok: true, ...resposta }, transferir); }
    catch (e){ self.postMessage({ id: data.id, ok: false, erro: String(e && e.message || e) }); }
  });
};
self.postMessage({ pronto: typeof OffscreenCanvas !== 'undefined' && 'convertToBlob' in OffscreenCanvas.prototype });
