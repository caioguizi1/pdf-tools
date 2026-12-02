// @ts-nocheck — testes vindos da v5 (JavaScript); o núcleo testado (nucleo.ts) é tipado.
import { describe, expect, it } from 'vitest';
import * as N from './nucleo';

describe('formatos', () => {
  it('tamanho de arquivo em KB/MB, com vírgula', () => {
    expect(N.fmtSize(300)).toBe('1 KB');
    expect(N.fmtSize(2048)).toBe('2 KB');
    expect(N.fmtSize(3.25 * 1048576)).toBe('3,3 MB');
  });
  it('nomes de arquivo', () => {
    expect(N.baseName('Fatura Itaú.PDF')).toBe('Fatura Itaú');
    expect(N.baseName('foto.jpeg')).toBe('foto');
    expect(N.cleanName('  ', 'documento')).toBe('documento');
    expect(N.cleanName('a/b:c?.pdf', 'x')).toBe('a-b-c-');
    expect(N.plural(1, 'página', 'páginas')).toBe('1 página');
    expect(N.plural(3, 'página', 'páginas')).toBe('3 páginas');
  });
});

describe('PDF para Word', () => {
  const it_ = (s, x, y, extra = {}) => ({ s, x, y, w: s.length * 5, size: 10, bold: false, ...extra });
  it('escapa XML e remove caracteres inválidos', () => {
    expect(N.xesc('R$ 5 < 7 & "ok"\u0001￾')).toBe('R$ 5 &lt; 7 &amp; "ok"');
  });
  it('linhas quebradas viram um parágrafo; um espaço maior separa parágrafos', () => {
    const longa = 'x'.repeat(100); // 500 pt: vai até a margem direita
    const p = N.paragraphsFromItems([it_(longa, 50, 700), it_('continua aqui.', 50, 688), it_('Outro parágrafo', 50, 640)], 600);
    expect(p).toHaveLength(2);
    expect(p[0].runs.map(r => r.t).join('')).toBe(longa + ' continua aqui.');
    expect(p[1].before).toBeGreaterThan(0);
  });
  it('colunas de tabela viram tabulação; pedaços próximos ganham espaço', () => {
    const [p] = N.paragraphsFromItems([it_('03/11', 50, 500), it_('Mercado', 79, 500), it_('R$ 245,90', 300, 500)], 600);
    expect(p.runs.map(r => r.t).join('')).toBe('03/11 Mercado\tR$ 245,90');
  });
  it('negrito e tamanho viram trechos separados', () => {
    const [p] = N.paragraphsFromItems([it_('Total:', 50, 400, { bold: true, size: 12 }), it_('R$ 10', 85, 400, { size: 12 })], 600);
    expect(p.runs).toMatchObject([{ t: 'Total:', bold: true, sz: 24 }, { t: ' R$ 10', bold: false, sz: 24 }]);
    expect(N.paragraphXML(p)).toContain('<w:b/>');
  });
  it('monta um .docx com as partes obrigatórias e as imagens', () => {
    const body = N.paragraphXML({ runs: [{ t: 'Olá & tchau', sz: 22, bold: false }], before: 0, indent: 0 }) + N.imgParaXML(0, 595, 842, true);
    const f = N.docxFiles(body, N.sectXML(595.28, 841.89, 1000), [new Uint8Array([1, 2, 3])]);
    for (const k of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/_rels/document.xml.rels', 'word/media/p1.jpeg']) expect(f[k], k).toBeTruthy();
    const doc = new TextDecoder().decode(f['word/document.xml']);
    expect(doc).toContain('Olá &amp; tchau'); expect(doc).toContain('r:embed="rIdI1"'); expect(doc).toContain('w:w="11906"');
    expect(new TextDecoder().decode(f['word/_rels/document.xml.rels'])).toContain('media/p1.jpeg');
  });
  it('página deitada marca orientação paisagem', () => {
    expect(N.sectXML(842, 595, 0)).toContain('w:orient="landscape"');
    expect(N.sectXML(595, 842, 0)).not.toContain('landscape');
  });
});

describe("marca d'água", () => {
  const larg = sz => 6 * sz; // texto de 6 "em"
  it('texto com data de hoje', () => {
    expect(N.wmTexto('  Somente para X ', '30/11/2026', true)).toBe('Somente para X · 30/11/2026');
    expect(N.wmTexto('CÓPIA', '30/11/2026', false)).toBe('CÓPIA');
    expect(N.wmTexto('', '30/11/2026', true)).toBe('30/11/2026');
  });
  it('no centro: uma frase na diagonal, centrada na página', () => {
    const [p, ...resto] = N.wmLayout(595, 842, 0, larg, 'center');
    expect(resto).toHaveLength(0);
    expect(p.ang).toBeCloseTo(Math.atan2(842, 595) * 180 / Math.PI, 6);
    const th = p.ang * Math.PI / 180, w = larg(p.size);
    const meio = [p.x + Math.cos(th) * w / 2, p.y + Math.sin(th) * w / 2];
    expect(Math.hypot(meio[0] - 297.5, meio[1] - 421)).toBeLessThan(p.size);
    expect(w).toBeLessThan(Math.hypot(595, 842)); // cabe na diagonal
  });
  it('repetida: cobre a página toda, inclusive os cantos', () => {
    const ps = N.wmLayout(595, 842, 0, larg, 'tile');
    expect(ps.length).toBeGreaterThan(20);
    const perto = (x, y) => ps.some(p => Math.hypot(p.x - x, p.y - y) < 160);
    for (const [x, y] of [[0, 0], [595, 0], [0, 842], [595, 842], [297, 421]]) expect(perto(x, y), `${x},${y}`).toBe(true);
  });
  it('página girada 90°: diagonal no outro sentido', () => {
    expect(N.wmLayout(595, 842, 90, larg, 'center')[0].ang).toBeLessThan(0);
  });
});

describe('PDF para Word · pedaços de espaço', () => {
  it('espaços que o leitor de PDF cria entre colunas não escondem a tabulação', () => {
    const it_ = (s, x, w) => ({ s, x, y: 500, w, size: 11, bold: false });
    const [p] = N.paragraphsFromItems([it_('03/11', 60, 28), it_(' ', 88, 52), it_('Mercado Exemplo', 140, 85), it_(' ', 225, 195), it_('R$ 245,90', 420, 50)], 595);
    expect(p.runs.map(r => r.t).join('')).toBe('03/11\tMercado Exemplo\tR$ 245,90');
  });
});

describe('tela inicial (Editar início)', () => {
  it('padrão: Fotos para PDF em destaque e as outras na lista', () => {
    const r = N.inicio(null);
    expect(r.cartoes).toEqual(['images']);
    expect(r.lista).toEqual(['unlock', 'merge', 'organize', 'watermark', 'protect', 'compress', 'word']);
  });
  it('respeita ordem, destaque e ocultas salvas', () => {
    const r = N.inicio({ ordem: ['word', 'unlock', 'images'], destaque: ['unlock', 'word'], oculto: ['compress'] });
    expect(r.cartoes).toEqual(['word', 'unlock']);                 // na ordem escolhida
    expect(r.lista).toEqual(['images', 'merge', 'organize', 'watermark', 'protect']); // o resto, sem a oculta
    expect(r.ordem).toHaveLength(8);
  });
  it('dado salvo velho ou estragado não quebra: ferramenta nova entra, desconhecida some', () => {
    const r = N.inicio({ ordem: ['zzz', 'merge', 'merge'], destaque: ['zzz', 'compress'], oculto: ['compress', 'yyy'] });
    expect(r.ordem[0]).toBe('merge'); expect(new Set(r.ordem).size).toBe(8);
    expect(r.destaque).toEqual([]);      // oculta não pode ficar em destaque
    expect(r.oculto).toEqual(['compress']);
    expect(N.inicio('lixo').cartoes).toEqual(['images']);
  });
});

describe('botão + (abrir arquivo primeiro)', () => {
  const f = (name, type = '') => ({ name, type });
  it('fotos vão para Fotos para PDF', () => expect(N.acoesPara([f('a.HEIC'), f('b', 'image/jpeg')])).toEqual({ tipo: 'fotos', ferramentas: ['images'] }));
  it('um PDF: todas as ferramentas de PDF', () => {
    const r = N.acoesPara([f('fatura.pdf', 'application/pdf')]);
    expect(r.tipo).toBe('pdf'); expect(r.ferramentas).toHaveLength(7); expect(r.ferramentas).not.toContain('images');
  });
  it('vários PDFs: juntar', () => expect(N.acoesPara([f('a.pdf'), f('b.pdf')]).ferramentas).toEqual(['merge']));
  it('misturado: não adivinha', () => expect(N.acoesPara([f('a.pdf'), f('b.jpg')]).tipo).toBe('misto'));
});
