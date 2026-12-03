/**
 * Detecção do papel no banco de fotos difíceis (e2e/fixtures/cenas, gerado por scripts/gerar-cenas.py):
 * mesa de madeira, mesa clara, mesa branca, sombra forte, toalha xadrez, piso com rejunte, folha com foto,
 * recibo estreito, folha bem girada, luz amarelada e foto de perto. Cada canto tem de cair a menos de 1%
 * da diagonal da foto do canto verdadeiro.
 */
import { readFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { describe, expect, it } from 'vitest';
import { medir } from '../../scripts/medir-deteccao';
import { outSize, warpRGBA, type Filtro, type Quad } from './scan';

describe('detecção do papel em fotos difíceis', () => {
  const r = medir();
  for (const x of r) it(x.arquivo.replace('.jpg', ''), () => {
    expect(x.erro, 'não achou o papel').not.toBeNull();
    expect(x.erro!).toBeLessThan(0.01);
  });
});


/** Página endireitada e realçada de uma cena do banco (pelos cantos verdadeiros). */
function pagina(nome: string, filtro: Filtro) {
  const g = (JSON.parse(readFileSync('e2e/fixtures/cenas/cenas.json', 'utf8')) as { arquivo: string; cantos: Quad }[]).find((x) => x.arquivo === nome + '.jpg')!;
  const img = jpeg.decode(readFileSync(`e2e/fixtures/cenas/${nome}.jpg`), { useTArray: true });
  const [w, h] = outSize(g.cantos, img.width, img.height, 900), o = new Uint8ClampedArray(w * h * 4);
  warpRGBA(img.data, img.width, img.height, g.cantos, o, w, h, filtro);
  return { o, w, h };
}
/** Margem da folha (sem texto): faixas da esquerda e de baixo, longe das bordas. */
function margem({ o, w, h }: ReturnType<typeof pagina>) {
  let soma = 0, croma = 0, n = 0;
  for (let y = Math.round(h * 0.1); y < h * 0.9; y += 3) for (let x = Math.round(w * 0.015); x < w * 0.06; x += 2) {
    const p = (y * w + x) * 4; soma += (o[p] + o[p + 1] + o[p + 2]) / 3; croma += Math.max(o[p], o[p + 1], o[p + 2]) - Math.min(o[p], o[p + 1], o[p + 2]); n++;
  }
  return { claro: soma / n, croma: croma / n };
}

describe('escaneado de impressora', () => {
  for (const nome of ['sombra', 'luz-amarela', 'mesa-branca'])
    it(`${nome}: o papel sai branco puro e sem cor da luz; o texto sai preto`, () => {
      const orig = margem(pagina(nome, 'original')), p = pagina(nome, 'cor'), esc = margem(p);
      expect(esc.claro).toBeGreaterThan(250);
      expect(esc.croma).toBeLessThan(4);
      expect(esc.claro - orig.claro).toBeGreaterThan(15); // a foto original era mais escura/amarelada
      // o título (topo esquerdo) tem pixels pretos de verdade
      let pretos = 0;
      for (let y = Math.round(p.h * 0.03); y < p.h * 0.07; y++) for (let x = Math.round(p.w * 0.08); x < p.w * 0.5; x++) if (p.o[(y * p.w + x) * 4] < 60) pretos++;
      expect(pretos).toBeGreaterThan(150);
    });
  it('folha com foto: a foto continua colorida (não estoura em branco nem vira mancha)', () => {
    const { o, w, h } = pagina('com-foto', 'cor');
    let g = 0, r = 0, n = 0;
    for (let y = Math.round(h * 0.15); y < h * 0.25; y += 2) for (let x = Math.round(w * 0.2); x < w * 0.7; x += 2) { const p = (y * w + x) * 4; g += o[p + 1]; r += o[p]; n++; }
    expect(g / n).toBeGreaterThan(50); expect(g / n).toBeLessThan(200); // nem preta, nem branca
    expect(g / n - r / n).toBeGreaterThan(20); // continua verde
  });
  it('P&B e Cinza: só tons de cinza', () => {
    for (const f of ['pb', 'cinza'] as Filtro[]) {
      const { o } = pagina('luz-amarela', f);
      for (let i = 0; i < o.length; i += 4 * 1013) { expect(o[i]).toBe(o[i + 1]); expect(o[i + 1]).toBe(o[i + 2]); }
    }
  });
});
