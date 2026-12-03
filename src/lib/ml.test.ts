/**
 * Detecção completa (rede neural + bordas + ajuste fino), como roda no app, nos dois bancos de fotos:
 * as 11 cenas de antes e 12 mais difíceis (perspectiva forte, mesa bagunçada, outra folha do lado, dedos,
 * folha curvada, pouca luz, tremida, reflexo, branco no branco, folha de lado, cartão, caderno pautado).
 */
import { readFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { describe, expect, it } from 'vitest';
import { detectarCompleto, medirTudo, motorNode } from '../../scripts/medir-ml';
import { reduzir } from '../../scripts/medir-deteccao';
import { girarCantos, orientarTexto, outSize, warpRGBA } from './scan';

describe('rede de cantos + bordas', () => {
  it('acha a folha em todas as 23 fotos com erro menor que 1,2% da diagonal', async () => {
    const r = await medirTudo();
    expect(r).toHaveLength(23);
    for (const x of r) expect(x.erro, x.arquivo).toBeLessThan(0.012);
    expect(r.reduce((a, x) => a + x.erro, 0) / r.length).toBeLessThan(0.005);
  }, 120_000);

  it('folha fotografada de lado sai em pé; folha já em pé não gira', async () => {
    const rodar = await motorNode();
    for (const [arq, esperado] of [['e2e/fixtures/cenas-dificeis/folha-deitada.jpg', 270], ['e2e/fixtures/cenas/madeira.jpg', 0], ['e2e/fixtures/cenas/com-foto.jpg', 0]] as const) {
      const img = jpeg.decode(readFileSync(arq), { useTArray: true }), { det } = await detectarCompleto(rodar, img.data, img.width, img.height);
      const r = reduzir(img.data, img.width, img.height, 1100), [w, h] = outSize(det!.q, r.w, r.h, 420), o = new Uint8ClampedArray(w * h * 4);
      warpRGBA(r.d, r.w, r.h, det!.q, o, w, h, 'original');
      const giro = orientarTexto(o, w, h);
      expect(giro, arq).toBe(esperado);
      const [ow, oh] = outSize(girarCantos(det!.q, giro), img.width, img.height, 1000);
      expect(oh, arq).toBeGreaterThan(ow); // A4 em pé
      expect(ow / oh).toBeCloseTo(210 / 297, 2); // proporção exata de A4
    }
  }, 60_000);
});
