/**
 * Fotos para PDF, do lado da tela: ponte do motor (scan.ts) com <canvas> e o Web Worker que prepara as páginas.
 * Cada foto: miniatura de trabalho (1100 px) + onde está o papel → página final preparada em segundo plano
 * assim que entra ou muda; "Criar PDF" só junta as páginas já prontas.
 */
import { DETECT_SIZE, detectRGBA, girarCantos, isFull, outSize, propGirada, warpRGBA, type Filtro, type Quad } from './scan';
import type { PedidoScan } from './scan.worker';
import type { Grade } from './uvdoc';

type Fonte = HTMLCanvasElement | ImageBitmap | HTMLImageElement;
const larg = (s: Fonte) => ('naturalWidth' in s ? s.naturalWidth : s.width);
const alt = (s: Fonte) => ('naturalHeight' in s ? s.naturalHeight : s.height);

/** Onde está o papel numa imagem (canvas ou bitmap). */
export function detectar(src: Fonte): Quad | null {
  const k = DETECT_SIZE / Math.max(larg(src), alt(src));
  const w = Math.max(8, Math.round(larg(src) * k)), h = Math.max(8, Math.round(alt(src) * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  c.width = c.height = 0;
  return detectRGBA(d, w, h);
}
/** Canvas novo com a folha "endireitada" (e em pé: giro) e a aparência escolhida. */
export function endireitar(src: HTMLCanvasElement, quad0: Quad, cap: number, filtro: Filtro, giro = 0, prop: number | null = null) {
  const W = src.width, H = src.height, quad = girarCantos(quad0, giro);
  const sd = src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data;
  const [ow, oh] = outSize(quad, W, H, cap, propGirada(prop, giro));
  const out = document.createElement('canvas'); out.width = ow; out.height = oh;
  const octx = out.getContext('2d')!, od = octx.createImageData(ow, oh);
  warpRGBA(sd, W, H, quad, od.data, ow, oh, filtro);
  octx.putImageData(od, 0, 0);
  return out;
}
export function desenharGirado(src: Fonte, rot: number, cap: number) {
  const w0 = larg(src), h0 = alt(src), k = Math.min(1, cap / Math.max(w0, h0));
  const w = Math.round(w0 * k), h = Math.round(h0 * k), sw = rot % 180 ? h : w, sh = rot % 180 ? w : h;
  const c = document.createElement('canvas'); c.width = sw; c.height = sh;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.translate(sw / 2, sh / 2); ctx.rotate((rot * Math.PI) / 180); ctx.drawImage(src, -w / 2, -h / 2, w, h);
  return c;
}
async function decodificar(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    const url = URL.createObjectURL(file);
    try { const img = new Image(); img.src = url; await img.decode(); return img; }
    finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
}

/* --- segundo plano (Web Worker); sem ele, o mesmo trabalho roda na tela, uma página por vez --- */
type Resp = { id: number; ok: boolean; erro?: string; imagem?: ImageBitmap; quad?: Quad | null; giro?: number; grade?: Grade | null; prop?: number | null; motivo?: string | null; linhas?: string[]; jpg?: ArrayBuffer; w?: number; h?: number };
let wk: Worker | null = null, semWorker = false, seq = 0, motivoWorker = '';
const pend = new Map<number, { ok: (r: Resp) => void; erro: (e: Error) => void }>();
type SemId<T> = T extends unknown ? Omit<T, 'id'> : never;
function pedir(msg: SemId<PedidoScan>): Promise<Resp> {
  if (semWorker || typeof Worker === 'undefined') return Promise.reject(new Error('sem worker'));
  if (!wk) {
    try { wk = new Worker(new URL('./scan.worker.ts', import.meta.url), { type: 'module' }); }
    catch (e) { semWorker = true; motivoWorker = String((e as Error)?.message ?? e); return Promise.reject(e); }
    const falhar = (err: Error) => { semWorker = true; motivoWorker = err.message; for (const p of pend.values()) p.erro(err); pend.clear(); };
    wk.onmessage = ({ data }: MessageEvent<Resp & { pronto?: boolean }>) => {
      if ('pronto' in data) { if (!data.pronto) falhar(new Error('sem OffscreenCanvas')); return; }
      const p = pend.get(data.id); if (!p) return;
      pend.delete(data.id);
      if (data.ok) p.ok(data); else p.erro(new Error(data.erro));
    };
    wk.onerror = (ev) => falhar(new Error('o trabalho em segundo plano parou' + (ev?.message ? ': ' + ev.message : ' (memória do aparelho?)')));
  }
  // sem resposta (o iPhone pode fechar o segundo plano por memória sem avisar): desiste, fecha e recomeça na próxima
  const limite = msg.tipo === 'pagina' ? 120_000 : 90_000;
  return new Promise((ok, erro) => {
    const id = ++seq, t = setTimeout(() => {
      if (!pend.has(id)) return;
      motivoWorker = `sem resposta em ${limite / 1000} s (o aparelho pode ter fechado o trabalho em segundo plano por falta de memória)`;
      for (const p of pend.values()) p.erro(new Error(motivoWorker)); pend.clear();
      wk?.terminate(); wk = null;
    }, limite);
    pend.set(id, { ok: (r) => { clearTimeout(t); ok(r); }, erro: (e) => { clearTimeout(t); erro(e); } });
    wk!.postMessage({ ...msg, id }, 'imagem' in msg ? [msg.imagem] : []);
  });
}

/**
 * Foto de trabalho (até 1100 px, já aplanada pela UVDoc quando ela roda), onde está o papel, quanto girar a
 * página para o texto ficar em pé e a grade da UVDoc (para a página final sair da foto em alta).
 */
export async function prepararFoto(file: File): Promise<{ prev: HTMLCanvasElement; quad: Quad | null; giro: number; grade: Grade | null; prop: number | null; motivo: string | null }> {
  try {
    const r = await pedir({ tipo: 'previa', file });
    const c = document.createElement('canvas'); c.width = r.imagem!.width; c.height = r.imagem!.height;
    c.getContext('2d', { willReadFrequently: true })!.drawImage(r.imagem!, 0, 0);
    r.imagem!.close();
    return { prev: c, quad: r.quad ?? null, giro: r.giro ?? 0, grade: r.grade ?? null, prop: r.prop ?? null, motivo: r.motivo ?? null };
  } catch {
    const bmp = await decodificar(file);
    const prev = desenharGirado(bmp, 0, 1100);
    if ('close' in bmp) bmp.close();
    return { prev, quad: detectar(prev), giro: 0, grade: null, prop: null, motivo: 'sem segundo plano' + (motivoWorker ? ': ' + motivoWorker : '') };
  }
}

/** Diagnóstico do scanner (Ajustes): as redes carregam e rodam neste aparelho? */
export async function testarScanner(): Promise<string[]> {
  try { return (await pedir({ tipo: 'teste' })).linhas ?? []; }
  catch (e) { return ['Segundo plano: não abriu (' + (motivoWorker || String((e as Error)?.message ?? e)) + ')']; }
}

/** Diagnóstico com uma foto (Ajustes): cada etapa do scanner, como numa foto nova. */
export async function testarFoto(file: File): Promise<string[]> {
  try { return (await pedir({ tipo: 'diagnostico', file })).linhas ?? []; }
  catch (e) { return ['Segundo plano: ' + (motivoWorker || String((e as Error)?.message ?? e))]; }
}

/** Acha o papel de novo numa imagem já aberta (rede neural + bordas, no worker); sem worker, só as bordas. */
export async function acharPapel(prev: HTMLCanvasElement, retangular = false): Promise<{ quad: Quad | null; giro: number }> {
  try {
    const imagem = await createImageBitmap(prev);
    const r = await pedir({ tipo: 'achar', imagem, retangular });
    return { quad: r.quad ?? null, giro: r.giro ?? 0 };
  } catch { return { quad: detectar(prev), giro: 0 }; }
}

let filaTela: Promise<unknown> = Promise.resolve();
/** A página final em JPEG (endireitada, com a aparência). */
export async function paginaFinal(file: File, rot: number, quad: Quad, filtro: Filtro, giro = 0, grade: Grade | null = null, prop: number | null = null): Promise<{ jpg: Uint8Array; w: number; h: number }> {
  const inteira = isFull(quad), qualidade = filtro === 'pb' ? 0.8 : 0.85;
  try {
    const r = await pedir({ tipo: 'pagina', file, rot, quad, giro, grade, prop, filtro, inteira, qualidade });
    return { jpg: new Uint8Array(r.jpg!), w: r.w!, h: r.h! };
  } catch {
    const feito = filaTela.then(async () => {
      await new Promise((r) => setTimeout(r, 0));
      const bmp = await decodificar(file);
      const full = desenharGirado(bmp, rot, 3200);
      if ('close' in bmp) bmp.close();
      const pg = inteira && filtro === 'original' && !giro ? full : endireitar(full, quad, 2400, filtro, giro);
      const blob = await new Promise<Blob | null>((r) => pg.toBlob(r, 'image/jpeg', qualidade));
      const res = { jpg: new Uint8Array(await blob!.arrayBuffer()), w: pg.width, h: pg.height };
      full.width = full.height = 0; pg.width = pg.height = 0;
      return res;
    });
    filaTela = feito.catch(() => {});
    return feito;
  }
}
