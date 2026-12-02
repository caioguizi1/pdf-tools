/**
 * Núcleo do app: regras puras, sem tela e sem bibliotecas (testadas em nucleo.test.ts).
 * Ferramentas e tela inicial, formatos de texto, conversão para Word e posição da marca d'água.
 */

/* ---------- ferramentas e tela inicial ---------- */
export type IdFerramenta = 'images' | 'unlock' | 'merge' | 'organize' | 'watermark' | 'protect' | 'compress' | 'word';
export interface Ferramenta { id: IdFerramenta; nome: string; desc: string; curta: string; cor: string; emoji: string; aceita: 'imagem' | 'pdf' }

export const FERRAMENTAS: Ferramenta[] = [
  { id: 'images', nome: 'Fotos para PDF', desc: 'Recorta e endireita o papel', curta: 'Documentos em foto', cor: '#2fc6dc', emoji: '🖼️', aceita: 'imagem' },
  { id: 'unlock', nome: 'Tirar senha', desc: 'Faturas e extratos protegidos', curta: 'Faturas e extratos', cor: '#f2b35b', emoji: '🔓', aceita: 'pdf' },
  { id: 'merge', nome: 'Juntar PDFs', desc: 'Vários arquivos em um só', curta: 'Vários em um só', cor: '#6aa9ff', emoji: '📎', aceita: 'pdf' },
  { id: 'organize', nome: 'Organizar páginas', desc: 'Girar, excluir, reordenar e extrair', curta: 'Girar, excluir, extrair', cor: '#9a8cff', emoji: '🗂️', aceita: 'pdf' },
  { id: 'watermark', nome: "Marca d'água", desc: 'Proteger documentos enviados', curta: 'Proteger documentos', cor: '#c792ea', emoji: '💧', aceita: 'pdf' },
  { id: 'protect', nome: 'Colocar senha', desc: 'Proteja antes de enviar', curta: 'Antes de enviar', cor: '#ff7a9c', emoji: '🔒', aceita: 'pdf' },
  { id: 'compress', nome: 'Comprimir', desc: 'Deixar o arquivo mais leve', curta: 'Arquivo mais leve', cor: '#5fe3b3', emoji: '🗜️', aceita: 'pdf' },
  { id: 'word', nome: 'PDF para Word', desc: 'Gera um .docx editável', curta: 'Gera .docx editável', cor: '#58a6ff', emoji: '📝', aceita: 'pdf' },
];
export const ferramenta = (id: IdFerramenta) => FERRAMENTAS.find((f) => f.id === id)!;
export const ehFerramenta = (id: string): id is IdFerramenta => FERRAMENTAS.some((f) => f.id === id);

export interface PrefInicio { ordem: IdFerramenta[]; destaque: IdFerramenta[]; oculto: IdFerramenta[] }
export const INICIO_PADRAO: PrefInicio = { ordem: FERRAMENTAS.map((f) => f.id), destaque: ['images'], oculto: [] };

/**
 * Junta o que o usuário salvou com a lista atual (ferramenta nova entra no fim; removida some).
 * Devolve { ordem, destaque, oculto } limpos e { cartoes, lista } para desenhar a tela.
 */
export function inicio(salvo: unknown): PrefInicio & { cartoes: IdFerramenta[]; lista: IdFerramenta[] } {
  const ids = FERRAMENTAS.map((f) => f.id);
  const s = (salvo && typeof salvo === 'object' ? salvo : INICIO_PADRAO) as Partial<Record<keyof PrefInicio, unknown>>;
  const lista = (v: unknown) => (Array.isArray(v) ? v : []).filter(ehFerramenta);
  const ordem = [...new Set(lista(s.ordem))];
  for (const id of ids) if (!ordem.includes(id)) ordem.push(id);
  const oculto = [...new Set(lista(s.oculto))];
  const destaque = [...new Set(lista(s.destaque).filter((id) => !oculto.includes(id)))];
  const vis = ordem.filter((id) => !oculto.includes(id));
  return { ordem, destaque, oculto, cartoes: vis.filter((id) => destaque.includes(id)), lista: vis.filter((id) => !destaque.includes(id)) };
}

/** O que o botão + oferece para os arquivos escolhidos. */
export function acoesPara(arquivos: { name?: string; type?: string }[]): { tipo: 'nada' | 'fotos' | 'pdf' | 'pdfs' | 'misto'; ferramentas: IdFerramenta[] } {
  const img = (a: { name?: string; type?: string }) => /^image\//.test(a.type || '') || /\.(jpe?g|png|heic|heif|webp|gif)$/i.test(a.name || '');
  const pdf = (a: { name?: string; type?: string }) => /pdf$/i.test(a.type || '') || /\.pdf$/i.test(a.name || '');
  if (!arquivos.length) return { tipo: 'nada', ferramentas: [] };
  if (arquivos.every(img)) return { tipo: 'fotos', ferramentas: ['images'] };
  if (arquivos.every(pdf)) return arquivos.length > 1 ? { tipo: 'pdfs', ferramentas: ['merge'] } : { tipo: 'pdf', ferramentas: FERRAMENTAS.filter((f) => f.aceita === 'pdf').map((f) => f.id) };
  return { tipo: 'misto', ferramentas: [] };
}

/* ---------- formatos ---------- */
export const fmtSize = (n: number) => (n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1).replace('.', ',') + ' MB');
export const baseName = (n: string) => n.replace(/\.pdf$/i, '').replace(/\.[a-z0-9]{2,5}$/i, '');
export const cleanName = (v: string, def: string) => (v.trim() || def).replace(/[\\/:*?"<>|]/g, '-').replace(/\.pdf$/i, '');
export const plural = (n: number, a: string, b: string) => n + ' ' + (n === 1 ? a : b);
export const paginas = (n: number) => plural(n, 'página', 'páginas');

/* ---------- PDF para Word ---------- */
export interface Trecho { s: string; x: number; y: number; w: number; size: number; bold: boolean }
export interface Run { t: string; sz: number; bold: boolean }
export interface Paragrafo { runs: Run[]; before: number; indent: number }

// eslint-disable-next-line no-control-regex
export const xesc = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const runXML = (t: string, sz: number, b: boolean) =>
  '<w:r><w:rPr>' + (b ? '<w:b/>' : '') + '<w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/></w:rPr><w:t xml:space="preserve">' + xesc(t) + '</w:t></w:r>';

/**
 * items: pedaços de texto da página (coordenadas do PDF, y para cima).
 * Agrupa em linhas, separa colunas com tabulação e junta linhas quebradas num parágrafo só.
 */
export function paragraphsFromItems(items0: Trecho[], pageWidth: number): Paragrafo[] {
  // pedaços só de espaço (o leitor de PDF cria entre colunas) escondem o vão: os espaços são recalculados pelo vão
  const items = items0.filter((it) => it.s.trim());
  items.sort((a, b) => b.y - a.y || a.x - b.x);
  type Linha = { y: number; size: number; items: Trecho[]; x0: number; x1: number };
  const lines: Linha[] = [];
  for (const it of items) {
    const L = lines[lines.length - 1];
    if (L && Math.abs(L.y - it.y) < Math.max(L.size, it.size) * 0.45) { L.items.push(it); L.size = Math.max(L.size, it.size); }
    else lines.push({ y: it.y, size: it.size, items: [it], x0: 0, x1: 0 });
  }
  let minX = Infinity, maxX = 0;
  lines.forEach((L) => {
    L.items.sort((a, b) => a.x - b.x);
    L.x0 = L.items[0].x;
    const z = L.items[L.items.length - 1];
    L.x1 = z.x + z.w; minX = Math.min(minX, L.x0); maxX = Math.max(maxX, L.x1);
  });
  const right = Math.max(maxX, pageWidth - minX), paras: Paragrafo[] = [];
  lines.forEach((L, i) => {
    const runs: Run[] = [];
    let prev: Trecho | null = null;
    for (const it of L.items) {
      let s = it.s;
      if (prev) {
        const gap = it.x - (prev.x + prev.w);
        if (gap > it.size * 1.2) s = '\t' + s.replace(/^\s+/, '');
        else if (gap > it.size * 0.18 && !/\s$/.test(prev.s) && !/^\s/.test(s)) s = ' ' + s;
      }
      const sz = Math.max(12, Math.min(96, Math.round(it.size * 2))), r = runs[runs.length - 1];
      if (r && r.sz === sz && r.bold === it.bold) r.t += s; else runs.push({ t: s, sz, bold: it.bold });
      prev = it;
    }
    const P = paras[paras.length - 1], PL = i ? lines[i - 1] : null, gapY = PL ? PL.y - L.y : 0;
    const wrapped = PL && PL.x1 > right - (right - minX) * 0.12 && gapY < PL.size * 1.7 && Math.abs(PL.size - L.size) < 1 && !PL.items.some((x) => /\t/.test(x.s));
    if (P && wrapped) { const z = P.runs[P.runs.length - 1]; if (!/[\s-]$/.test(z.t)) z.t += ' '; P.runs.push(...runs); }
    else paras.push({ runs, before: PL ? Math.max(0, Math.round((gapY - L.size * 1.25) * 20)) : 0, indent: Math.max(0, Math.round((L.x0 - minX) * 20)) });
  });
  return paras;
}
export const TABS = (() => { let t = ''; for (let i = 1; i <= 12; i++) t += '<w:tab w:val="left" w:pos="' + i * 900 + '"/>'; return '<w:tabs>' + t + '</w:tabs>'; })();

export type ArquivosZip = Record<string, Uint8Array | [Uint8Array, { level: 0 }]>;
export function docxFiles(body: string, sect: string, images: Uint8Array[]): ArquivosZip {
  const enc = (s: string) => new TextEncoder().encode(s);
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const files: ArquivosZip = {
    '[Content_Types].xml': enc(X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'),
    '_rels/.rels': enc(X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/styles.xml': enc(X + '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="22"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>'),
    'word/document.xml': enc(X + '<w:document ' + NS + '><w:body>' + body + sect + '</w:body></w:document>'),
  };
  let rels = '<Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>';
  images.forEach((img, i) => {
    files['word/media/p' + (i + 1) + '.jpeg'] = [img, { level: 0 }];
    rels += '<Relationship Id="rIdI' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/p' + (i + 1) + '.jpeg"/>';
  });
  files['word/_rels/document.xml.rels'] = enc(X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + '</Relationships>');
  return files;
}
export const sectXML = (wPt: number, hPt: number, m: number) => {
  const w = Math.round(wPt * 20), h = Math.round(hPt * 20);
  return '<w:sectPr><w:pgSz w:w="' + w + '" w:h="' + h + '"' + (w > h ? ' w:orient="landscape"' : '') + '/><w:pgMar w:top="' + m + '" w:right="' + m + '" w:bottom="' + m + '" w:left="' + m + '" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>';
};
export function imgParaXML(i: number, wPt: number, hPt: number, br: boolean) {
  const cx = Math.round(wPt * 12700), cy = Math.round(hPt * 12700), id = i + 1;
  return '<w:p>' + (br ? '<w:r><w:br w:type="page"/></w:r>' : '') + '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + id + '" name="Pagina ' + id + '"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="' + id + '" name="p' + id + '.jpeg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdI' + id + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
}
export function paragraphXML(p: Paragrafo) {
  return '<w:p><w:pPr>' + TABS + '<w:spacing w:before="' + Math.min(p.before, 1200) + '" w:after="0"/>' + (p.indent > 60 ? '<w:ind w:left="' + Math.min(p.indent, 8000) + '"/>' : '') + '</w:pPr>' + p.runs.map((r) => runXML(r.t, r.sz, r.bold)).join('') + '</w:p>';
}
export const PAGE_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';

/* ---------- marca d'água ---------- */
export const wmTexto = (texto: string, data: string, comData: boolean) => [texto.trim(), comData ? data : ''].filter(Boolean).join(' · ');
export interface PosMarca { x: number; y: number; size: number; ang: number }
/**
 * Onde desenhar o texto numa página W×H (pt). widthAt(size) = largura do texto naquele tamanho.
 * Devolve [{x, y, size, ang}] já girado em torno do centro, na diagonal da página.
 */
export function wmLayout(W: number, H: number, rot: number, widthAt: (size: number) => number, mode: 'tile' | 'center'): PosMarca[] {
  const ang = ((Math.atan2(H, W) * 180) / Math.PI) * (rot % 180 ? -1 : 1);
  const th = (ang * Math.PI) / 180, cs = Math.cos(th), sn = Math.sin(th), cx = W / 2, cy = H / 2, diag = Math.hypot(W, H), out: PosMarca[] = [];
  const put = (u: number, v: number, size: number) => {
    const x0 = u - widthAt(size) / 2, y0 = v - size * 0.35;
    out.push({ x: cx + x0 * cs - y0 * sn, y: cy + x0 * sn + y0 * cs, size, ang });
  };
  if (mode === 'tile') {
    const size = Math.max(11, Math.min(22, diag / 38)), w = widthAt(size), sx = w + size * 4, sy = size * 4.2;
    let r = 0;
    for (let v = -diag / 2; v <= diag / 2; v += sy, r++) for (let u = -diag / 2 - (r % 2 ? sx / 2 : 0); u <= diag / 2 + sx; u += sx) put(u, v, size);
  } else {
    put(0, 0, Math.min(110, Math.max(14, (10 * diag * 0.68) / widthAt(10))));
  }
  return out;
}
