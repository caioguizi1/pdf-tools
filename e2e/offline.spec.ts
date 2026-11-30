import { expect, test } from '@playwright/test';
import { abrir, abrirPdf, baixar, escolher, evidencia, senha } from './util';

test.describe('Sem internet', () => {
  test('depois da primeira abertura, o app abre e tira a senha sem internet', async ({ page, context }, info) => {
    await abrir(page);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForTimeout(1500); // termina de guardar os arquivos
    await context.setOffline(true);
    await page.goto('./#unlock');
    await expect(page.locator('#v-unlock')).toBeVisible();
    await escolher(page, 'unlock', 'fatura-senha.pdf');
    await senha(page, '12345');
    const r = await baixar(page, 'unlock');
    await abrirPdf(r.bytes);
    await evidencia(page, info, 'offline');
    await context.setOffline(false);
  });
});
