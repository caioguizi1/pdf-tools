import { expect, test } from '@playwright/test';
import { abrir, evidencia, problemasNaTela } from './util';

const FERRAMENTAS = ['Tirar senha', 'Colocar senha', 'Juntar PDFs', 'Organizar', 'Comprimir', "Marca d'água", 'PDF para Word', 'Fotos para PDF'];
const TELAS = ['unlock', 'protect', 'merge', 'organize', 'compress', 'watermark', 'word', 'images', 'settings'];

test.describe('Início, aparência e versão', () => {
  test('8 ferramentas em cartões, cada uma abre a sua tela e volta', { tag: '@safari' }, async ({ page }, info) => {
    const erros = await abrir(page);
    await expect(page.locator('.card .ct')).toHaveText(FERRAMENTAS);
    await evidencia(page, info, 'início no escuro');
    for (const nome of FERRAMENTAS) {
      await page.locator('.card', { hasText: nome }).click();
      await expect(page.locator('#navtitle')).toHaveText(nome === 'Organizar' ? 'Organizar páginas' : nome);
      await page.locator('#back').click();
      await expect(page.locator('#v-home')).toBeVisible();
    }
    expect(erros).toEqual([]);
  });

  test('versão atual e histórico de versões nos Ajustes', async ({ page }, info) => {
    await abrir(page, 'settings');
    const pkg = require('../package.json').version;
    await expect(page.locator('#ver')).toHaveText('Versão ' + pkg);
    await expect(page.locator('#versoes .row').first()).toContainText(`v${pkg} · atual`);
    expect(await page.locator('#versoes .row').count()).toBeGreaterThanOrEqual(5);
    await evidencia(page, info, 'ajustes com versões');
  });

  test('tema claro, escuro e automático; ícones ou emoji; o app lembra a escolha', async ({ page }, info) => {
    await abrir(page, 'settings', { tema: 'auto' });
    const tema = () => page.evaluate(() => document.documentElement.dataset.theme);
    expect(await tema()).toBe('dark'); // o aparelho (teste) está no escuro
    await page.locator('[data-set="pdf.tema"] [data-v=claro]').click(); expect(await tema()).toBe('light');
    await page.locator('[data-set="pdf.icones"] [data-v=emoji]').click();
    await page.locator('#back').click();
    await expect(page.locator('.card .emo').first()).toBeVisible();
    await expect(page.locator('.card .tile .ic').first()).toBeHidden();
    await evidencia(page, info, 'início claro com emoji');
    await page.reload();
    expect(await tema()).toBe('light');
    expect(await page.evaluate(() => document.documentElement.dataset.icons)).toBe('emoji');
    await page.goto('./#settings'); await page.locator('[data-set="pdf.tema"] [data-v=escuro]').click(); expect(await tema()).toBe('dark');
  });

  for (const [nome, vp] of [['iPhone', { width: 390, height: 844 }], ['tela estreita', { width: 320, height: 640 }]] as const) {
    test(`varredura de todas as telas · ${nome} · claro e escuro`, async ({ page }, info) => {
      await page.setViewportSize(vp);
      for (const tema of ['escuro', 'claro']) {
        await abrir(page, '', { tema });
        for (const t of ['', ...TELAS]) {
          await page.goto('./#' + t); await page.waitForTimeout(250);
          expect(await problemasNaTela(page), `${tema} · ${t || 'início'}`).toEqual([]);
        }
        await page.goto('./'); await evidencia(page, info, `início ${tema}`);
      }
      info.annotations.push({ type: 'cobertura', description: `${TELAS.length + 1} telas × 2 temas` });
    });
  }
});
