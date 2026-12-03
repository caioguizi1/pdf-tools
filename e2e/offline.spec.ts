import { expect, test } from '@playwright/test';
import { abrir, abrirPdf, baixar, escolher, evidencia, fixture, senha } from './util';

test.describe('Botão + (escolher o arquivo primeiro)', () => {
  test('PDF com senha: mostra as ações, sugere Tirar senha e leva o arquivo para a ferramenta escolhida', { tag: '@safari' }, async ({ page }, info) => {
    const erros = await abrir(page);
    await page.setInputFiles('#open-file', fixture('fatura-senha.pdf'));
    await expect(page.locator('#sheet')).toBeVisible();
    await expect(page.locator('#sh-name')).toHaveText('fatura-senha.pdf');
    await expect(page.locator('#sh-meta')).toContainText('protegido por senha', { timeout: 15_000 });
    await expect(page.locator('#sh-acts .sact')).toHaveCount(7);
    await expect(page.locator('#sh-acts .sact').first()).toHaveAttribute('data-id', 'unlock');
    await evidencia(page, info, 'o que fazer com o PDF');
    await page.locator('#sh-acts .sact[data-id=merge]').click();
    await expect(page.locator('#v-merge')).toBeVisible();
    await senha(page, '12345');
    await expect(page.locator('#l-merge .item')).toHaveCount(1);
    expect(erros).toEqual([]);
  });

  test('fotos vão direto para Fotos para PDF', async ({ page }) => {
    await abrir(page);
    await page.setInputFiles('#open-file', [fixture('mesa.jpg'), fixture('claro.jpg')]);
    await expect(page.locator('#v-images')).toBeVisible();
    await expect(page.locator('#s-images')).toHaveText('Papel detectado nas 2 fotos.', { timeout: 60_000 });
  });

  test('Cancelar fecha a folha; PDF sem senha mostra a miniatura', async ({ page }) => {
    await abrir(page);
    await page.setInputFiles('#open-file', fixture('paginas.pdf'));
    await expect(page.locator('#sh-meta')).toContainText('5 páginas', { timeout: 15_000 });
    await expect(page.locator('#sh-thumb canvas')).toBeVisible();
    await page.locator('#sh-cancel').click();
    await expect(page.locator('#sheet')).toBeHidden();
  });
});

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
