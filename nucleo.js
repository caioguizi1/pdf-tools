/* Núcleo do app: regras puras, sem tela e sem bibliotecas (testadas em tests/nucleo.test.mjs).
   Versão do app, formatos de texto, conversão para Word e posição da marca d'água. */
(function (root, factory){
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Nucleo = factory();
})(typeof self !== 'undefined' ? self : this, function (){
'use strict';

/* ---------- versão (fonte: package.json; tests/versao.test.mjs confere tudo igual) ---------- */
const VERSAO = '5.0.0';
/* O que mudou, mais recente primeiro (o README tem a nota completa; o teste confere que batem). */
const VERSOES = [
  { v: '5.0.0', data: '01/12/2026', nota: 'Visual novo em vidro (Liquid Glass) com animações; menu com Ferramentas, + e Ajustes; Editar início; Fotos para PDF refeito e até 20× mais rápido para criar o PDF.' },
  { v: '4.2.1', data: '30/11/2026', nota: 'Fotos para PDF: botão Recortar em cada foto, miniatura maior e o ajuste abre sozinho quando o papel não é encontrado.' },
  { v: '4.2.0', data: '30/11/2026', nota: 'Prévias: no ajuste do recorte, veja a página pronta (e troque a aparência ali); em todas as ferramentas, toque em Ver para folhear o PDF antes de salvar.' },
  { v: '4.1.0', data: '30/11/2026', nota: 'Versão e histórico aqui nos Ajustes, testes automáticos antes de publicar. Corrige a proporção da folha em fotos tiradas de lado e as colunas de tabela no Word.' },
  { v: '4.0.0', data: '30/11/2026', nota: 'Fotos para PDF: recorte automático do papel, ajuste dos cantos com lupa e filtros Escaneado e P&B.' },
  { v: '3.0.0', data: '30/11/2026', nota: "Tela inicial em cartões coloridos e nova ferramenta Marca d'água." },
  { v: '2.0.0', data: '30/11/2026', nota: 'Visual novo, tema claro/escuro/automático, ícones ou emoji e 4 ferramentas novas.' },
  { v: '1.0.0', data: '30/11/2026', nota: 'Primeira versão: tirar senha, juntar PDFs e PDF para Word, funcionando offline.' }
];

/* ---------- ferramentas e tela inicial ---------- */
const FERRAMENTAS = [
  { id: 'images', nome: 'Fotos para PDF', desc: 'Recorte automático, como um scanner', curta: 'Documentos em foto', cor: '#00a3bf', icone: 'image', emoji: '🖼️', aceita: 'imagem' },
  { id: 'unlock', nome: 'Tirar senha', desc: 'Faturas e extratos protegidos', curta: 'Faturas e extratos', cor: '#ff9500', icone: 'unlock', emoji: '🔓', aceita: 'pdf' },
  { id: 'merge', nome: 'Juntar PDFs', desc: 'Vários arquivos em um só', curta: 'Vários em um só', cor: '#007aff', icone: 'merge', emoji: '📎', aceita: 'pdf' },
  { id: 'organize', nome: 'Organizar páginas', desc: 'Girar, excluir, reordenar e extrair', curta: 'Girar, excluir, extrair', cor: '#5856d6', icone: 'grid', emoji: '🗂️', aceita: 'pdf' },
  { id: 'watermark', nome: "Marca d'água", desc: 'Proteger documentos enviados', curta: 'Proteger documentos', cor: '#af52de', icone: 'stamp', emoji: '💧', aceita: 'pdf' },
  { id: 'protect', nome: 'Colocar senha', desc: 'Proteja antes de enviar', curta: 'Antes de enviar', cor: '#ff3b30', icone: 'lock', emoji: '🔒', aceita: 'pdf' },
  { id: 'compress', nome: 'Comprimir', desc: 'Deixar o arquivo mais leve', curta: 'Arquivo mais leve', cor: '#8e8e93', icone: 'compress', emoji: '🗜️', aceita: 'pdf' },
  { id: 'word', nome: 'PDF para Word', desc: 'Gera um .docx editável', curta: 'Gera .docx editável', cor: '#2b62d9', icone: 'word', emoji: '📝', aceita: 'pdf' }
];
const INICIO_PADRAO = { ordem: FERRAMENTAS.map(f => f.id), destaque: ['images'], oculto: [] };
/* Junta o que o usuário salvou com a lista atual (ferramenta nova entra no fim; removida some).
   Devolve { ordem, destaque, oculto } limpos e { cartoes, lista } para desenhar a tela. */
function inicio(salvo){
  const ids = FERRAMENTAS.map(f => f.id), valido = id => ids.includes(id);
  let s = salvo && typeof salvo === 'object' ? salvo : INICIO_PADRAO;
  const ordem = [...new Set((Array.isArray(s.ordem) ? s.ordem : []).filter(valido))];
  for (const id of ids) if (!ordem.includes(id)) ordem.push(id);
  const oculto = [...new Set((Array.isArray(s.oculto) ? s.oculto : []).filter(valido))];
  const destaque = [...new Set((Array.isArray(s.destaque) ? s.destaque : []).filter(id => valido(id) && !oculto.includes(id)))];
  const vis = ordem.filter(id => !oculto.includes(id));
  return { ordem, destaque, oculto, cartoes: vis.filter(id => destaque.includes(id)), lista: vis.filter(id => !destaque.includes(id)) };
}
/* O que o botão + oferece para os arquivos escolhidos. */
function acoesPara(arquivos){
  const img = a => /^image\//.test(a.type || '') || /\.(jpe?g|png|heic|heif|webp|gif)$/i.test(a.name || '');
  const pdf = a => /pdf$/i.test(a.type || '') || /\.pdf$/i.test(a.name || '');
  if (!arquivos.length) return { tipo: 'nada', ferramentas: [] };
  if (arquivos.every(img)) return { tipo: 'fotos', ferramentas: ['images'] };
  if (arquivos.every(pdf)) return arquivos.length > 1 ? { tipo: 'pdfs', ferramentas: ['merge'] } : { tipo: 'pdf', ferramentas: FERRAMENTAS.filter(f => f.aceita === 'pdf').map(f => f.id) };
  return { tipo: 'misto', ferramentas: [] };
}

/* ---------- formatos ---------- */
const fmtSize = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1).replace('.', ',') + ' MB';
const baseName = n => n.replace(/\.pdf$/i, '').replace(/\.[a-z0-9]{2,5}$/i, '');
const cleanName = (v, def) => (v.trim() || def).replace(/[\\/:*?"<>|]/g, '-').replace(/\.pdf$/i, '');
const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);

/* ---------- PDF para Word ---------- */
const xesc = s => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const runXML = (t, sz, b) => '<w:r><w:rPr>' + (b ? '<w:b/>' : '') + '<w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/></w:rPr><w:t xml:space="preserve">' + xesc(t) + '</w:t></w:r>';
/* items: pedaços de texto da página {s, x, y, w, size, bold} (coordenadas do PDF, y para cima).
   Agrupa em linhas, separa colunas com tabulação e junta linhas quebradas num parágrafo só. */
function paragraphsFromItems(items, pageWidth){
  // pedaços só de espaço (o leitor de PDF cria entre colunas) escondem o vão: os espaços são recalculados pelo vão
  items = items.filter(it => it.s.trim());
  items.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of items){ const L = lines[lines.length - 1];
    if (L && Math.abs(L.y - it.y) < Math.max(L.size, it.size) * 0.45){ L.items.push(it); L.size = Math.max(L.size, it.size); }
    else lines.push({ y: it.y, size: it.size, items: [it] }); }
  let minX = Infinity, maxX = 0;
  lines.forEach(L => { L.items.sort((a, b) => a.x - b.x); L.x0 = L.items[0].x; const z = L.items[L.items.length - 1]; L.x1 = z.x + z.w; minX = Math.min(minX, L.x0); maxX = Math.max(maxX, L.x1); });
  const right = Math.max(maxX, pageWidth - minX), paras = [];
  lines.forEach((L, i) => {
    const runs = []; let prev = null;
    for (const it of L.items){ let s = it.s;
      if (prev){ const gap = it.x - (prev.x + prev.w);
        if (gap > it.size * 1.2) s = '\t' + s.replace(/^\s+/, '');
        else if (gap > it.size * 0.18 && !/\s$/.test(prev.s) && !/^\s/.test(s)) s = ' ' + s; }
      const sz = Math.max(12, Math.min(96, Math.round(it.size * 2))), r = runs[runs.length - 1];
      if (r && r.sz === sz && r.bold === it.bold) r.t += s; else runs.push({ t: s, sz, bold: it.bold });
      prev = it; }
    const P = paras[paras.length - 1], PL = i ? lines[i - 1] : null, gapY = PL ? PL.y - L.y : 0;
    const wrapped = PL && PL.x1 > right - (right - minX) * 0.12 && gapY < PL.size * 1.7 && Math.abs(PL.size - L.size) < 1 && !PL.items.some(x => /\t/.test(x.s));
    if (P && wrapped){ const z = P.runs[P.runs.length - 1]; if (!/[\s-]$/.test(z.t)) z.t += ' '; P.runs.push(...runs); }
    else paras.push({ runs, before: PL ? Math.max(0, Math.round((gapY - L.size * 1.25) * 20)) : 0, indent: Math.max(0, Math.round((L.x0 - minX) * 20)) });
  });
  return paras;
  return paras;
}
const TABS = (() => { let t = ''; for (let i = 1; i <= 12; i++) t += '<w:tab w:val="left" w:pos="' + i * 900 + '"/>'; return '<w:tabs>' + t + '</w:tabs>'; })();
function docxFiles(body, sect, images){
  const enc = s => new TextEncoder().encode(s);
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const files = {
    '[Content_Types].xml': enc(X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'),
    '_rels/.rels': enc(X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/styles.xml': enc(X + '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="22"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>'),
    'word/document.xml': enc(X + '<w:document ' + NS + '><w:body>' + body + sect + '</w:body></w:document>')
  };
  let rels = '<Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>';
  images.forEach((img, i) => { files['word/media/p' + (i + 1) + '.jpeg'] = [img, { level: 0 }]; rels += '<Relationship Id="rIdI' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/p' + (i + 1) + '.jpeg"/>'; });
  files['word/_rels/document.xml.rels'] = enc(X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + '</Relationships>');
  return files;
}
const sectXML = (wPt, hPt, m) => { const w = Math.round(wPt * 20), h = Math.round(hPt * 20);
  return '<w:sectPr><w:pgSz w:w="' + w + '" w:h="' + h + '"' + (w > h ? ' w:orient="landscape"' : '') + '/><w:pgMar w:top="' + m + '" w:right="' + m + '" w:bottom="' + m + '" w:left="' + m + '" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>'; };
function imgParaXML(i, wPt, hPt, br){
  const cx = Math.round(wPt * 12700), cy = Math.round(hPt * 12700), id = i + 1;
  return '<w:p>' + (br ? '<w:r><w:br w:type="page"/></w:r>' : '') + '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + id + '" name="Pagina ' + id + '"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="' + id + '" name="p' + id + '.jpeg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdI' + id + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
}

function paragraphXML(p){
  return '<w:p><w:pPr>' + TABS + '<w:spacing w:before="' + Math.min(p.before, 1200) + '" w:after="0"/>' + (p.indent > 60 ? '<w:ind w:left="' + Math.min(p.indent, 8000) + '"/>' : '') + '</w:pPr>' + p.runs.map(r => runXML(r.t, r.sz, r.bold)).join('') + '</w:p>';
}
const PAGE_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';

/* ---------- marca d'água ---------- */
const wmTexto = (texto, data, comData) => [texto.trim(), comData ? data : ''].filter(Boolean).join(' · ');
/* Onde desenhar o texto numa página W×H (pt). widthAt(size) = largura do texto naquele tamanho.
   Devolve [{x, y, size, ang}] já girado em torno do centro, na diagonal da página. */
function wmLayout(W, H, rot, widthAt, mode){
  const ang = (Math.atan2(H, W) * 180 / Math.PI) * (rot % 180 ? -1 : 1);
  const th = ang * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th), cx = W / 2, cy = H / 2, diag = Math.hypot(W, H), out = [];
  const put = (u, v, size) => { const x0 = u - widthAt(size) / 2, y0 = v - size * 0.35; out.push({ x: cx + x0 * cs - y0 * sn, y: cy + x0 * sn + y0 * cs, size, ang }); };
  if (mode === 'tile'){
    const size = Math.max(11, Math.min(22, diag / 38)), w = widthAt(size), sx = w + size * 4, sy = size * 4.2;
    let r = 0; for (let v = -diag / 2; v <= diag / 2; v += sy, r++) for (let u = -diag / 2 - (r % 2 ? sx / 2 : 0); u <= diag / 2 + sx; u += sx) put(u, v, size);
  } else {
    put(0, 0, Math.min(110, Math.max(14, 10 * diag * 0.68 / widthAt(10))));
  }
  return out;
}

return { VERSAO, VERSOES, FERRAMENTAS, INICIO_PADRAO, inicio, acoesPara, fmtSize, baseName, cleanName, plural, xesc, runXML, paragraphsFromItems, paragraphXML, PAGE_BREAK, TABS, docxFiles, sectXML, imgParaXML, wmTexto, wmLayout };
});
