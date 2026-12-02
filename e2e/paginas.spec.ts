import { expect, test } from '@playwright/test';
import { abrir, baixar, escolher, evidencia, larguras, rotacoes, senha } from './util';

/* paginas.pdf: 5 páginas com larguras 500, 510, 520, 530 e 540 — a largura diz qual página é qual. */
test.describe('Juntar PDFs', () => {
  test('na ordem escolhida, pedindo a senha do arquivo protegido', { tag: '@safari' }, async ({ page }, info) => {
    const erros = await abrir(page, 'merge');
    await escolher(page, 'merge', ['fatura.pdf', 'fatura-senha.pdf', 'paginas.pdf']);
    await senha(page, '12345');
    await expect(page.locator('#l-merge .item')).toHaveCount(3);
    await page.locator('#l-merge .item').nth(2).locator('[data-a=up]').click(); // paginas.pdf sobe para o 2º lugar
    await expect(page.locator('#go-merge')).toHaveText('Juntar 7 páginas');
    await page.fill('#name-merge', 'meus-documentos'); // sem espaço: no download o WebKit troca espaço por _
    await evidencia(page, info, 'lista em ordem');
    await page.click('#go-merge');
    const r = await baixar(page, 'merge');
    expect(r.nome).toBe('meus-documentos.pdf');
    // Ver: folheia as 7 páginas e baixa pelo rodapé do visualizador
    await page.locator('#r-merge .ver').click();
    await expect(page.locator('#v-pages .vpage[data-ok="1"]')).toHaveCount(7, { timeout: 15_000 });
    const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#v-acts').getByRole('button', { name: 'Baixar' }).click()]);
    expect(d.suggestedFilename()).toBe('meus-documentos.pdf');
    await page.keyboard.press('Escape'); await expect(page.locator('#viewer')).toBeHidden();
    expect(await larguras(r.bytes)).toEqual([595, 500, 510, 520, 530, 540, 595]);
    expect(erros).toEqual([]);
  });

  test('remover da lista e o botão só libera com 2 ou mais', async ({ page }) => {
    await abrir(page, 'merge');
    await escolher(page, 'merge', ['fatura.pdf', 'paginas.pdf']);
    await expect(page.locator('#go-merge')).toBeEnabled();
    await page.locator('#l-merge .item').first().locator('[data-a=rm]').click();
    await expect(page.locator('#go-merge')).toBeDisabled();
    await expect(page.locator('#e-merge')).toHaveText('Adicione pelo menos mais um.');
  });
});

test.describe('Organizar páginas', () => {
  test('girar, mover, extrair selecionadas e excluir', { tag: '@safari' }, async ({ page }, info) => {
    const erros = await abrir(page, 'organize');
    await escolher(page, 'organize', 'paginas.pdf');
    const th = page.locator('#org-grid .th');
    await expect(th).toHaveCount(5);
    await expect(page.locator('#org-pick')).toBeHidden();
    await th.nth(1).click(); await page.click('#o-rot'); await page.click('#o-right'); // página 2 girada, vai pra 3ª posição
    await th.nth(4).click();
    await expect(page.locator('#org-head')).toHaveText('5 páginas · 2 selecionadas');
    await evidencia(page, info, 'duas selecionadas');
    await page.click('#go-extract');
    let r = await baixar(page, 'organize');
    expect(await larguras(r.bytes)).toEqual([510, 540]);
    expect(await rotacoes(r.bytes)).toEqual([90, 0]);
    await page.click('#o-all'); await page.click('#o-all'); // todas → nenhuma
    await th.nth(0).click(); await page.click('#o-del');
    await expect(th).toHaveCount(4);
    await page.click('#go-org');
    r = await baixar(page, 'organize');
    expect(r.nome).toBe('paginas-organizado.pdf');
    expect(await larguras(r.bytes)).toEqual([520, 510, 530, 540]);
    expect(await rotacoes(r.bytes)).toEqual([0, 90, 0, 0]);
    expect(erros).toEqual([]);
  });

  test('girar sem selecionar gira todas', async ({ page }) => {
    await abrir(page, 'organize');
    await escolher(page, 'organize', 'paginas.pdf');
    await expect(page.locator('#o-rot')).toContainText('Girar todas');
    await page.click('#o-rot'); await page.click('#o-rot');
    await page.click('#go-org');
    expect(await rotacoes((await baixar(page, 'organize')).bytes)).toEqual([180, 180, 180, 180, 180]);
  });
});

test.describe('Comprimir', () => {
  test('leve reduz sem perder o texto; forte reduz transformando em imagem', async ({ page }, info) => {
    const erros = await abrir(page, 'compress');
    await escolher(page, 'compress', 'pesado.pdf');
    await page.click('#go-compress');
    let r = await baixar(page, 'compress');
    expect(r.bytes.length).toBeLessThan(67029 * 0.97);
    expect(r.meta).toMatch(/\d+% menor/);
    await evidencia(page, info, 'leve');
    await page.locator('[data-opt=cmode] [data-v=forte]').click();
    await expect(page.locator('#cmode-d')).toContainText('vira imagem');
    await page.click('#go-compress');
    // forte num PDF só de texto fica maior: o app avisa e não entrega arquivo pior
    await expect(page.locator('#s-compress')).toHaveText('Não deu pra reduzir mais esse arquivo.', { timeout: 30_000 });
    await expect(page.locator('#r-compress')).toBeHidden();
    expect(erros).toEqual([]);
  });
});
