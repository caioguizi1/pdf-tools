import { expect, test, type Page } from '@playwright/test';
import { abrir, escolher, evidencia } from './util';

/* Padrões de app de iPhone (os mesmos do Fluxo): sem zoom, sem seleção acidental, alvos e posições certas. */
test.describe('Padrão de app', () => {
  test('sem zoom: dois toques, pinça e tocar em campo não aumentam a tela', { tag: '@safari' }, async ({ page }) => {
    await abrir(page);
    const vp = await page.locator('meta[name=viewport]').getAttribute('content');
    expect(vp).toContain('user-scalable=no'); expect(vp).toContain('maximum-scale=1');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).touchAction)).toBe('manipulation');
    // no iPhone, campo com fonte < 16px dá zoom ao tocar: todos os campos, em todas as telas
    const pequenos = await page.evaluate(() => [...document.querySelectorAll('input:not([type=file]):not([type=checkbox])')]
      .map(i => [i.id || i.className, parseFloat(getComputedStyle(i).fontSize)]).filter(([, f]) => (f as number) < 16));
    expect(pequenos).toEqual([]);
  });

  test('texto da interface não fica selecionável; campos sim', async ({ page }) => {
    await abrir(page);
    const sel = (s: string) => page.locator(s).first().evaluate(e => getComputedStyle(e).webkitUserSelect || getComputedStyle(e).userSelect);
    expect(await sel('#v-home .tool')).toBe('none');
    await page.goto('./#merge');
    expect(await sel('#name-merge')).toBe('text');
  });

  test('Editar fica na linha do título, à direita e sem encostar; vira OK na edição', async ({ page }) => {
    await abrir(page);
    const ed = (await page.locator('#edit-home').boundingBox())!, t = (await page.locator('#v-home .marca').boundingBox())!;
    expect(Math.abs((ed.y + ed.height / 2) - (t.y + t.height / 2))).toBeLessThan(8); // mesma linha
    expect(ed.x).toBeGreaterThan(t.x + t.width + 12);                                // sem encostar no título
    expect(ed.x + ed.width).toBeGreaterThan(355);                                     // no canto direito
    await expect(page.locator('#nav')).toBeHidden();                                  // sem faixa vazia em cima
    await expect(page.locator('#v-home .marca')).toHaveText('Papelada');
    await page.locator('#edit-home').click();
    await expect(page.locator('#edit-ok')).toBeVisible(); await expect(page.locator('#edit-home')).toBeHidden();
    const ok = (await page.locator('#edit-ok').boundingBox())!;
    expect(Math.abs(ok.y - ed.y)).toBeLessThan(2); // no mesmo lugar
  });

  test('barra de baixo perto da borda; arrastar o dedo leva a bolha e troca de aba', { tag: '@safari' }, async ({ page }, info) => {
    await abrir(page);
    const bar = (await page.locator('#tabbar').boundingBox())!;
    expect(844 - (bar.y + bar.height)).toBeLessThanOrEqual(16);
    expect(Math.abs(bar.x + bar.width / 2 - 195)).toBeLessThan(1.5); // barra centralizada
    const mais = (await page.locator('#tab-open').boundingBox())!;
    const h = (await page.locator('#tab-home').boundingBox())!, s = (await page.locator('#tab-set').boundingBox())!;
    expect(Math.abs(mais.x + mais.width / 2 - 195)).toBeLessThan(1.5); // + no meio da tela, entre as duas abas
    expect(mais.x).toBeGreaterThan(h.x + h.width); expect(mais.x + mais.width).toBeLessThan(s.x);
    // o fundo com brilho vai até embaixo (sem faixa preta cortando a tela)
    await esperaBordaLisa(page); // a última faixa da tela já é a cor de fundo: se o iOS encurtar a área, não aparece corte
    const lente = page.locator('#tabbar .lente');
    const x0 = (await lente.boundingBox())!.x;
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down();
    await page.mouse.move(s.x + s.width / 2 - 40, s.y + s.height / 2, { steps: 10 });
    await expect(page.locator('#tabbar .tabs')).toHaveClass(/arrastando/);
    expect((await lente.boundingBox())!.x).toBeGreaterThan(x0 + 60); // a bolha acompanha o dedo
    await evidencia(page, info, 'arrastando pela barra');
    await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2, { steps: 4 });
    await page.mouse.up();
    await expect(page.locator('#v-settings')).toBeVisible();
    await expect(page.locator('#tab-set')).toHaveAttribute('aria-current', /.*/);
    await page.waitForTimeout(500);
    const l = (await lente.boundingBox())!; expect(Math.abs(l.x - s.x)).toBeLessThan(3); // assentou sob Ajustes
  });

  test('opções segmentadas: a pílula desliza ao tocar e dá pra arrastar', async ({ page }) => {
    await abrir(page, 'settings');
    const seg = page.locator('[data-set="pdf.tema"]'), pil = seg.locator('.seg-pill');
    const claro = (await seg.locator('[data-v=claro]').boundingBox())!, escuro = (await seg.locator('[data-v=escuro]').boundingBox())!, auto = (await seg.locator('[data-v=auto]').boundingBox())!;
    expect(Math.abs((await pil.boundingBox())!.x - escuro.x)).toBeLessThan(3);
    await seg.locator('[data-v=claro]').click(); await page.waitForTimeout(500);
    expect(Math.abs((await pil.boundingBox())!.x - claro.x)).toBeLessThan(3);
    // arrastar de Claro até Automático
    await page.mouse.move(claro.x + claro.width / 2, claro.y + claro.height / 2); await page.mouse.down();
    await page.mouse.move(auto.x + auto.width / 2, auto.y + auto.height / 2, { steps: 8 }); await page.mouse.up();
    await expect(seg.locator('[data-v=auto]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-set="pdf.tema"] [data-v=escuro]').click();
  });
});

test('iOS: depois do teclado, a tela que ficou menor é recalculada (sem faixa preta embaixo)', async ({ page }) => {
  await abrir(page, 'protect'); await escolher(page, 'protect', 'fatura.pdf');
  await page.evaluate(() => { (window as any).__flips = 0; new MutationObserver(() => (window as any).__flips++).observe(document.body, { attributes: true, attributeFilter: ['style'] }); });
  await page.locator('#pw1').focus();
  await page.setViewportSize({ width: 390, height: 520 }); // o "teclado" encolhe a área do app
  await expect.poll(() => page.evaluate(() => innerHeight)).toBe(520); // o novo tamanho já chegou à página
  await page.locator('#pw1').blur();
  await page.evaluate(() => dispatchEvent(new Event('resize'))); // o iOS manda um resize quando o teclado fecha
  // mostrou/escondeu para o WebKit recalcular (atraso de 140 ms; no CI a máquina é mais lenta)
  await expect.poll(() => page.evaluate(() => (window as any).__flips), { timeout: 8000 }).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.body.style.display)).toBe('');
  await expect(page.locator('#v-protect')).toBeVisible();
});

/** Os últimos 12 px da tela (abaixo da barra) têm de ser a cor de fundo pura, em toda a largura. */
async function esperaBordaLisa(page: Page) {
  await page.evaluate(() => { document.getElementById('tabbar')!.style.visibility = 'hidden'; }); // só o fundo
  const png = (await page.screenshot({ clip: { x: 0, y: 832, width: 390, height: 12 } })).toString('base64');
  const r = await page.evaluate(async (b64: string) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d')!; x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const bg = getComputedStyle(document.documentElement).backgroundColor.match(/\d+/g)!.map(Number);
    let pior = 0; for (let i = 0; i < d.length; i += 4) pior = Math.max(pior, Math.abs(d[i] - bg[0]), Math.abs(d[i + 1] - bg[1]), Math.abs(d[i + 2] - bg[2]));
    return pior;
  }, png);
  await page.evaluate(() => { document.getElementById('tabbar')!.style.visibility = ''; });
  expect(r).toBeLessThanOrEqual(3);
}

for (const tema of ['escuro', 'claro'])
  test(`borda de baixo sem corte (${tema})`, async ({ page }) => {
    await abrir(page, '', { tema }); await page.waitForTimeout(400);
    await esperaBordaLisa(page);
  });
