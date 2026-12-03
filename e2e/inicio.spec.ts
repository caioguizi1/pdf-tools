import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { abrir, evidencia, problemasNaTela } from './util';

// ordem padrão do início: Fotos para PDF em destaque, as outras na lista
const FERRAMENTAS = ['Fotos para PDF', 'Tirar senha', 'Juntar PDFs', 'Organizar páginas', "Marca d'água", 'Colocar senha', 'Comprimir', 'PDF para Word'];
const TELAS = ['unlock', 'protect', 'merge', 'organize', 'compress', 'watermark', 'word', 'images', 'settings', 'edit'];

test.describe('Início, aparência e versão', () => {
  test('abrir Ajustes (e voltar) logo depois de abrir o app: a tela chega pronta, sem nada se mexendo @safari', async ({ page }) => {
    await abrir(page, '', { tema: 'escuro' });
    const mexendo = (sel: string) => page.evaluate((s) => document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.target?.closest?.(s))
      .map((a) => ((a as CSSAnimation).animationName || (a as CSSTransition).transitionProperty) + ' em ' + ((a.effect as KeyframeEffect).target as Element).className), sel);
    await page.locator('#tab-set').click();
    await expect(page.locator('#v-settings')).toBeVisible();
    expect(await mexendo('#v-settings')).toEqual([]);
    await page.locator('#tab-home').click();
    await expect(page.locator('#v-home')).toBeVisible();
    expect(await mexendo('#v-home')).toEqual([]);
  });

  test('ao abrir, o início já aparece pronto: nada anima, nada é montado na frente do usuário', async ({ page }) => {
    await abrir(page);
    await expect(page.locator('#h-list .item').first()).toBeVisible();
    const animando = await page.evaluate(() => document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.target?.closest?.('#v-home')).length);
    expect(animando).toBe(0);
  });

  test('Fotos para PDF em destaque, as outras 7 na lista; cada uma abre a sua tela e volta', { tag: '@safari' }, async ({ page }, info) => {
    const erros = await abrir(page);
    await expect(page.locator('#v-home .tool .tn')).toHaveText(FERRAMENTAS);
    await expect(page.locator('#h-feat .card')).toHaveCount(1);
    await expect(page.locator('#h-feat .card')).toHaveClass(/wide/);
    await expect(page.locator('#tabbar')).toBeVisible();
    await evidencia(page, info, 'início no escuro');
    for (const nome of FERRAMENTAS) {
      await page.locator('#v-home .tool', { hasText: nome }).click();
      await expect(page.locator('#navtitle')).toHaveText(nome);
      await expect(page.locator('#tabbar')).toBeHidden(); // nas ferramentas a barra de baixo sai
      await page.locator('#back').click();
      await expect(page.locator('#v-home')).toBeVisible();
    }
    await page.locator('#tab-set').click();
    await expect(page.locator('#v-settings')).toBeVisible();
    await expect(page.locator('#tab-set')).toHaveAttribute('aria-current', /.*/);
    await page.locator('#tab-home').click();
    await expect(page.locator('#v-home')).toBeVisible();
    // voltar ao início não "recarrega": nada anima (a cascata da lista é só na abertura; trocar de aba é instantâneo)
    expect(await page.evaluate(() => document.getAnimations().filter(a => (a.effect as KeyframeEffect | null)?.target?.closest?.('#v-home')).length)).toBe(0);
    expect(erros).toEqual([]);
  });

  test('Editar início: arrastar para mudar a ordem, destacar e esconder; fica salvo', { tag: '@safari' }, async ({ page }, info) => {
    const erros = await abrir(page);
    await page.locator('#edit-home').click();
    await expect(page.locator('#v-edit')).toBeVisible();
    const linhas = page.locator('#e-list .erow');
    await expect(linhas).toHaveCount(8);
    // arrasta "PDF para Word" (último) para o 2º lugar pela alça
    await page.evaluate(() => document.getAnimations().forEach(a => { try { a.finish(); } catch {} }));
    const alca = linhas.nth(7).locator('.grip'), alvo = (await linhas.nth(1).boundingBox())!, b = (await alca.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, alvo.y + alvo.height / 2, { steps: 24 }); // centro da 2ª linha: 6 trocas exatas
    await evidencia(page, info, 'arrastando');
    await page.mouse.up();
    await expect(linhas.nth(1)).toHaveAttribute('data-id', 'word');
    // destacar Juntar e esconder Comprimir
    await page.locator('.erow[data-id=merge] [data-a=star]').click();
    await page.locator('.erow[data-id=compress] [data-a=eye]').click();
    await expect(page.locator('.erow[data-id=compress]')).toHaveClass(/off/);
    await expect(page.locator('.erow[data-id=compress] [data-a=star]')).toBeDisabled();
    await evidencia(page, info, 'editado');
    await page.locator('#edit-ok').click();
    await expect(page.locator('#h-feat .card .tn')).toHaveText(['Fotos para PDF', 'Juntar PDFs']); // 2 destaques: lado a lado
    await expect(page.locator('#h-feat .card.wide')).toHaveCount(0);
    await expect(page.locator('#h-list .tn')).toHaveText(['PDF para Word', 'Tirar senha', 'Organizar páginas', "Marca d'água", 'Colocar senha']);
    await evidencia(page, info, 'início editado');
    await page.reload();
    await expect(page.locator('#h-list .tn').first()).toHaveText('PDF para Word');
    await page.goto('./#edit'); await page.locator('#edit-reset').click();
    await page.goto('./');
    await expect(page.locator('#v-home .tool .tn')).toHaveText(FERRAMENTAS);
    expect(erros).toEqual([]);
  });

  test('alça do Editar início também funciona pelo teclado', async ({ page }) => {
    await abrir(page, 'edit');
    await page.locator('.erow[data-id=word] .grip').focus();
    await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
    await expect(page.locator('#e-list .erow').nth(5)).toHaveAttribute('data-id', 'word');
    await page.locator('#edit-reset').click();
  });

  test('Ajustes: só a versão atual, discreta (o histórico fica no GitHub)', async ({ page }, info) => {
    await abrir(page, 'settings');
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
    await expect(page.locator('#ver')).toHaveText('Papelada · v' + pkg);
    await expect(page.locator('#versoes')).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText('internet');
    await evidencia(page, info, 'ajustes');
  });

  test('tema claro, escuro e automático; ícones ou emoji; o app lembra a escolha', async ({ page }, info) => {
    await abrir(page, 'settings', { tema: 'auto' });
    const tema = () => page.evaluate(() => document.documentElement.dataset.theme);
    expect(await tema()).toBe('dark'); // o aparelho (teste) está no escuro
    await page.locator('[data-set="pdf.tema"] [data-v=claro]').click(); expect(await tema()).toBe('light');
    await page.locator('[data-set="pdf.icones"] [data-v=emoji]').click();
    await page.locator('#tab-home').click();
    await expect(page.locator('.card .emo').first()).toBeVisible();
    await expect(page.locator('.card .ico svg').first()).toBeHidden();
    await evidencia(page, info, 'início claro com emoji');
    await page.reload();
    expect(await tema()).toBe('light');
    await expect(page.locator('.card .emo').first()).toBeVisible(); // lembrou o emoji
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
