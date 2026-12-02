/**
 * Gera os PDFs fictícios usados nos testes E2E (e2e/fixtures/). Nada aqui é documento real.
 * Usa as mesmas bibliotecas do app (pdf-lib e qpdf do npm). As fotos (mesa, claro, semPapel) são imagens sintéticas.
 * Uso: node scripts/gerar-fixtures.mjs
 */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const PDFLib = require('pdf-lib');
const Module = require('@neslinesli93/qpdf-wasm');
const { PDFDocument, StandardFonts, rgb } = PDFLib;
const OUT = new URL('../e2e/fixtures/', import.meta.url);
const salvar = (n, b) => { writeFileSync(new URL(n, OUT), b); console.log(n, b.length, 'bytes'); };

async function fatura(){
  const doc = await PDFDocument.create(), f = await doc.embedFont(StandardFonts.Helvetica), fb = await doc.embedFont(StandardFonts.HelveticaBold);
  const p = doc.addPage([595.28, 841.89]); let y = 780;
  p.drawText('Fatura do cartão — Novembro', { x: 60, y, size: 18, font: fb }); y -= 40;
  const longo = 'Este é um parágrafo longo de exemplo que quebra em várias linhas dentro do PDF para testar se a conversão junta as linhas de volta.';
  const palavras = longo.split(' '); let linha = '';
  for (const w of palavras){ const t = linha ? linha + ' ' + w : w; if (f.widthOfTextAtSize(t, 11) > 470){ p.drawText(linha, { x: 60, y, size: 11, font: f }); y -= 15; linha = w; } else linha = t; }
  p.drawText(linha, { x: 60, y, size: 11, font: f }); y -= 40;
  for (const [d, n, v] of [['Data', 'Descrição', 'Valor'], ['03/11', 'Mercado Exemplo', 'R$ 245,90'], ['07/11', 'Transporte Exemplo', 'R$ 32,10'], ['15/11', 'Streaming Exemplo', 'R$ 55,90']]){
    p.drawText(d, { x: 60, y, size: 11, font: f }); p.drawText(n, { x: 140, y, size: 11, font: f }); p.drawText(v, { x: 420, y, size: 11, font: f }); y -= 18; }
  y -= 20; p.drawText('Total: R$ 333,90', { x: 60, y, size: 14, font: fb });
  return doc.save();
}
async function paginas(){ // 5 páginas com larguras diferentes (500, 510… 540) para conferir a ordem
  const doc = await PDFDocument.create(), fb = await doc.embedFont(StandardFonts.HelveticaBold);
  for (let i = 0; i < 5; i++){ const p = doc.addPage([500 + i * 10, 700]); p.drawText('Página ' + (i + 1), { x: 60, y: 600, size: 40, font: fb }); }
  return doc.save();
}
async function pesado(){ // muitas páginas, sem object streams: dá para comprimir
  const doc = await PDFDocument.create(), f = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < 40; i++){ const p = doc.addPage([595, 842]); for (let k = 0; k < 30; k++) p.drawText(`Linha ${k + 1} da página ${i + 1} com algum texto de exemplo`, { x: 50, y: 800 - k * 25, size: 10, font: f, color: rgb(0.1, 0.1, 0.1) }); }
  return doc.save({ useObjectStreams: false });
}
async function qpdf(bytes, args){
  const q = await Module({ locateFile: () => require.resolve('@neslinesli93/qpdf-wasm/dist/qpdf.wasm'), print(){}, printErr(){} });
  q.FS.writeFile('/i.pdf', bytes); q.callMain([...args.slice(0, -2), '/i.pdf', '/o.pdf']); return q.FS.readFile('/o.pdf');
}

const f = await fatura();
salvar('fatura.pdf', f);
salvar('fatura-senha.pdf', await qpdf(f, ['--encrypt', '12345', 'dono-teste', '256', '--', 'in', 'out']));
salvar('fatura-restrita.pdf', await qpdf(f, ['--encrypt', '', 'dono-teste', '256', '--print=none', '--extract=n', '--', 'in', 'out']));
salvar('paginas.pdf', await paginas());
salvar('pesado.pdf', await pesado());
