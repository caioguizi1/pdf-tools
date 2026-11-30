import { expect, test } from '@playwright/test';
import { abrir, abrirPdf, baixar, escolher, evidencia, PDFLib } from './util';

/** O que cada página usa: fontes (texto de verdade) e imagens. */
async function recursos(b: Uint8Array) {
  const doc = await abrirPdf(b);
  return doc.getPages().map((p: any) => {
    const res = p.node.Resources(), get = (n: string) => res?.lookup(PDFLib.PDFName.of(n));
    return { fontes: get('Font')?.keys().length ?? 0, imagens: get('XObject')?.keys().length ?? 0 };
  });
}

test.describe("Marca d'água", () => {
  test('repetida com a data de hoje, sem achatar: o texto do documento continua', { tag: '@safari' }, async ({ page }, info) => {
    const erros = await abrir(page, 'watermark');
    await expect(page.locator('#wm-date')).toHaveText('30/11/2026');
    await escolher(page, 'watermark', 'fatura.pdf');
    await page.fill('#wm-text', 'Somente para Imobiliária Exemplo – aluguel');
    await page.uncheck('#wm-flat');
    await evidencia(page, info, 'opções');
    await page.click('#go-watermark');
    const r = await baixar(page, 'watermark');
    expect(r.nome).toBe('fatura-marca-dagua.pdf');
    const [pg] = await recursos(r.bytes);
    expect(pg.fontes).toBeGreaterThanOrEqual(3); // as 2 fontes do documento + a da marca
    expect(r.bytes.length).toBeGreaterThan(1448);
    expect(erros).toEqual([]);
  });

  test('dificultar remoção: cada página vira imagem, sem texto removível', async ({ page }) => {
    await abrir(page, 'watermark');
    await escolher(page, 'watermark', 'paginas.pdf');
    await page.locator('[data-opt=wpos] [data-v=center]').click();
    await page.locator('[data-opt=wcol] [data-v=red]').click();
    await page.click('#go-watermark');
    const r = await baixar(page, 'watermark');
    expect(r.meta).toContain('protegido contra remoção');
    const rs = await recursos(r.bytes);
    expect(rs).toHaveLength(5);
    for (const p of rs) { expect(p.fontes).toBe(0); expect(p.imagens).toBe(1); }
  });

  test('sem texto e sem data, o botão fica desligado', async ({ page }) => {
    await abrir(page, 'watermark');
    await escolher(page, 'watermark', 'fatura.pdf');
    await page.fill('#wm-text', ''); await page.uncheck('#wm-usedate');
    await expect(page.locator('#go-watermark')).toBeDisabled();
  });
});
