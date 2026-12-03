/**
 * Detecção completa como roda no app (src/lib/scanner.ts): UVDoc aplana, a rede de cantos acha a folha, as
 * bordas conferem. Nos dois bancos de fotos (23 cenas com gabarito): as 11 de antes e 12 mais difíceis
 * (perspectiva forte, mesa bagunçada, outra folha do lado, dedos, folha curvada, pouca luz, tremida, reflexo,
 * branco no branco, folha de lado, cartão, caderno pautado). Também sem a UVDoc (plano B do app).
 */
import { readFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { describe, expect, it } from 'vitest';
import { detectarCompleto, medirTudo, motoresNode } from '../../scripts/medir-ml';
import { girarCantos, outSize, propGirada } from './scan';

describe('UVDoc + rede de cantos + bordas', () => {
  it('com a UVDoc: acha a folha nas 23 fotos (pior canto < 2% da diagonal, média < 0,6%)', async () => {
    const r = await medirTudo(true);
    expect(r).toHaveLength(23);
    for (const x of r) expect(x.erro, x.arquivo).toBeLessThan(0.02);
    expect(r.reduce((a, x) => a + x.erro, 0) / r.length).toBeLessThan(0.006);
  }, 240_000);

  it('sem a UVDoc (plano B): as 23 fotos com erro menor que 1,2%', async () => {
    const r = await medirTudo(false);
    for (const x of r) expect(x.erro, x.arquivo).toBeLessThan(0.012);
  }, 120_000);

  it('folha fotografada de lado sai em pé e em A4; folha em pé não gira', async () => {
    const m = await motoresNode(true);
    for (const [arq, esperado] of [['e2e/fixtures/cenas-dificeis/folha-deitada.jpg', 270], ['e2e/fixtures/cenas/madeira.jpg', 0], ['e2e/fixtures/cenas/com-foto.jpg', 0]] as const) {
      const img = jpeg.decode(readFileSync(arq), { useTArray: true }), r = await detectarCompleto(m, img.data, img.width, img.height);
      expect(r.giro, arq).toBe(esperado);
      const [ow, oh] = outSize(girarCantos(r.quad!, r.giro), r.w, r.h, 1000, propGirada(r.prop, r.giro));
      expect(oh, arq).toBeGreaterThan(ow);
      expect(ow / oh).toBeCloseTo(210 / 297, 2);
    }
  }, 120_000);
});
