/**
 * Motores de PDF, carregados sob demanda: pdf.js (ler e desenhar páginas), pdf-lib (montar PDFs),
 * qpdf em WebAssembly (senha AES-256, tirar senha, comprimir) e fflate (o .docx é um zip).
 * Somam ~3 MB: a 1ª tela aparece antes e eles chegam logo depois (e ficam guardados para usar sem internet).
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';

type PdfJs = typeof import('pdfjs-dist');
type PdfLib = typeof import('pdf-lib');
interface Qpdf { callMain(args: string[]): number; FS: { writeFile(p: string, d: Uint8Array): void; readFile(p: string): Uint8Array; unlink(p: string): void } }

let pdfjsP: Promise<PdfJs> | null = null;
export function pdfjs(): Promise<PdfJs> {
  if (!pdfjsP) {
    pdfjsP = Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(([m, w]) => {
      m.GlobalWorkerOptions.workerSrc = w.default;
      return m;
    });
    pdfjsP.catch(() => { pdfjsP = null; });
  }
  return pdfjsP;
}
let pdfLibP: Promise<PdfLib> | null = null;
export function pdfLib(): Promise<PdfLib> {
  if (!pdfLibP) { pdfLibP = import('pdf-lib'); pdfLibP.catch(() => { pdfLibP = null; }); }
  return pdfLibP;
}
export const fflate = () => import('fflate');

/* qpdf escreve os erros no console: capturamos para entender o que houve (ex.: senha errada) */
let qErr = '', qcap = false, consoleTrocado = false;
function capturarConsole() {
  if (consoleTrocado) return;
  consoleTrocado = true;
  const ce = console.error.bind(console), cw = console.warn.bind(console);
  console.error = (...a: unknown[]) => { if (qcap) qErr += a.join(' ') + '\n'; else ce(...a); };
  console.warn = (...a: unknown[]) => { if (qcap) qErr += a.join(' ') + '\n'; else cw(...a); };
}
let qpdfP: Promise<Qpdf> | null = null;
export function qpdf(): Promise<Qpdf> {
  if (!qpdfP) {
    capturarConsole(); // antes de iniciar: o qpdf guarda o console na partida
    qpdfP = Promise.all([import('@neslinesli93/qpdf-wasm'), import('@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url')]).then(([m, w]) => {
      const Module = (m as unknown as { default: (o: object) => Promise<Qpdf> }).default;
      return Module({ locateFile: () => w.default, print() {}, printErr() {} });
    });
    qpdfP.catch(() => { qpdfP = null; });
  }
  return qpdfP;
}
/** Começa a baixar os motores sem esperar (logo depois da 1ª tela). */
export function preaquecer() {
  pdfjs().catch(() => {}); pdfLib().catch(() => {}); qpdf().catch(() => {}); fflate().catch(() => {});
}

function qrun(q: Qpdf, args: string[]) {
  qErr = ''; qcap = true;
  try { return q.callMain(args); }
  catch (e) { return typeof e === 'number' ? e : ((e as { status?: number })?.status ?? 2); }
  finally { qcap = false; }
}
const qrm = (q: Qpdf, ...f: string[]) => f.forEach((p) => { try { q.FS.unlink(p); } catch { /* já não existe */ } });
/** Roda o qpdf com o arquivo: args terminam em 'in', 'out' (trocados pelos caminhos de verdade). */
export async function qpdfOp(bytes: Uint8Array, args: string[]) {
  const q = await qpdf();
  q.FS.writeFile('/i.pdf', bytes);
  const rc = qrun(q, [...args.slice(0, -2), '/i.pdf', '/o.pdf']);
  let out: Uint8Array | null = null;
  if (rc === 0 || rc === 3) { try { out = q.FS.readFile('/o.pdf'); } catch { /* sem saída */ } }
  qrm(q, '/i.pdf', '/o.pdf');
  return { rc, out, err: qErr };
}

export class SenhaErrada extends Error { constructor() { super('senha'); } }

/** 'none' | 'owner' (só restrições) | 'user' (pede senha para abrir) */
export async function encState(bytes: Uint8Array): Promise<'none' | 'owner' | 'user'> {
  try {
    const q = await qpdf();
    q.FS.writeFile('/c.pdf', bytes);
    const rc = qrun(q, ['--requires-password', '/c.pdf']);
    qrm(q, '/c.pdf');
    if (rc === 0 || /password/i.test(qErr)) return 'user';
    return rc === 3 ? 'owner' : 'none';
  } catch {
    try { await (await pdfLib()).PDFDocument.load(bytes); return 'none'; } catch { return 'user'; }
  }
}

export const abrirPdf = async (bytes: Uint8Array, password?: string) =>
  (await pdfjs()).getDocument({ data: bytes.slice(0), password: password || undefined }).promise;

export async function decryptPdf(bytes: Uint8Array, password: string): Promise<{ bytes: Uint8Array; raster: boolean }> {
  let q: Qpdf | null = null;
  try { q = await qpdf(); } catch { /* sem qpdf: abre pelo pdf.js e redesenha */ }
  if (q) {
    const r = await qpdfOp(bytes, ['--password=' + password, '--decrypt', 'in', 'out']);
    if (r.out) return { bytes: r.out, raster: false };
    if (/password/i.test(r.err)) throw new SenhaErrada();
    throw new Error('Não consegui abrir este PDF.');
  }
  let doc: PDFDocumentProxy;
  try { doc = await abrirPdf(bytes, password); }
  catch (e) { if ((e as Error)?.name === 'PasswordException') throw new SenhaErrada(); throw e; }
  return { bytes: await rasterize(doc, 2, 0.88), raster: true };
}

const novoCanvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
export const paraJpeg = async (c: HTMLCanvasElement, q: number) => {
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
  if (!blob) throw new Error('Não consegui gerar a imagem da página.');
  return new Uint8Array(await blob.arrayBuffer());
};

/** Desenha a página n em JPEG (fundo branco). w/h em pontos. */
export async function renderPage(doc: PDFDocumentProxy, n: number, scale: number, quality = 0.88) {
  const page = await doc.getPage(n);
  const vp1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale });
  const c = novoCanvas(vp.width, vp.height), ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise;
  const jpg = await paraJpeg(c, quality);
  c.width = c.height = 0;
  return { jpg, w: vp1.width, h: vp1.height };
}
/** Cada página vira imagem (texto deixa de ser selecionável). */
export async function rasterize(doc: PDFDocumentProxy, scale: number, quality: number, onPage?: (n: number, t: number) => void) {
  const { PDFDocument } = await pdfLib();
  const out = await PDFDocument.create();
  for (let i = 1; i <= doc.numPages; i++) {
    onPage?.(i, doc.numPages);
    const r = await renderPage(doc, i, scale, quality);
    const img = await out.embedJpg(r.jpg);
    out.addPage([r.w, r.h]).drawImage(img, { x: 0, y: 0, width: r.w, height: r.h });
  }
  return out.save();
}
/** Miniatura da página n com cssW de largura (canvas pronto para pôr na tela). */
export async function miniatura(doc: PDFDocumentProxy, n: number, cssW: number): Promise<HTMLCanvasElement | null> {
  try {
    const page = await doc.getPage(n), vp1 = page.getViewport({ scale: 1 });
    const dpr = Math.min(2, devicePixelRatio || 1), vp = page.getViewport({ scale: (cssW * dpr) / vp1.width });
    const c = novoCanvas(vp.width, vp.height);
    await page.render({ canvas: c, viewport: vp }).promise;
    return c;
  } catch { return null; }
}
/** Miniatura da 1ª página direto dos bytes (abre e fecha o documento). */
export async function miniaturaDe(bytes: Uint8Array, cssW: number) {
  try { const doc = await abrirPdf(bytes); const c = await miniatura(doc, 1, cssW); doc.destroy(); return c; } catch { return null; }
}
export async function contarPaginas(bytes: Uint8Array) {
  const { PDFDocument } = await pdfLib();
  return (await PDFDocument.load(bytes, { ignoreEncryption: true })).getPageCount();
}

/* ---------- salvar ---------- */
export const mimeDe = (n: string) => (/\.pdf$/i.test(n) ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
export function podeCompartilhar(name: string, bytes: Uint8Array) {
  try { return !!(navigator.canShare && navigator.canShare({ files: [new File([bytes as BlobPart], name, { type: mimeDe(name) })] })); } catch { return false; }
}
export async function compartilhar(name: string, bytes: Uint8Array) {
  try { await navigator.share({ files: [new File([bytes as BlobPart], name, { type: mimeDe(name) })] }); return true; }
  catch (e) { return (e as Error)?.name === 'AbortError'; }
}
const arquivosDe = (v: { nome: string; bytes: Uint8Array }[]) => v.map((a) => new File([a.bytes as BlobPart], a.nome, { type: mimeDe(a.nome) }));
export function podeCompartilharVarios(v: { nome: string; bytes: Uint8Array }[]) {
  try { return !!(navigator.canShare && navigator.canShare({ files: arquivosDe(v) })); } catch { return false; }
}
/** Vários arquivos de uma vez (no iPhone: Salvar em Arquivos com todos, ou enviar todos). */
export async function compartilharVarios(v: { nome: string; bytes: Uint8Array }[]) {
  try { await navigator.share({ files: arquivosDe(v) }); return true; }
  catch (e) { return (e as Error)?.name === 'AbortError'; }
}
export function baixar(name: string, bytes: Uint8Array) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeDe(name) }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
