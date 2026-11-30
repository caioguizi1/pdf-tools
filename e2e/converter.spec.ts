import { expect, test } from '@playwright/test';
import { abrir, abrirPdf, baixar, escolher, evidencia, fflate, senha } from './util';

const docx = (b: Uint8Array) => fflate.unzipSync(b) as Record<string, Uint8Array>;
const texto = (f: Record<string, Uint8Array>) => new TextDecoder().decode(f['word/document.xml']);

test.describe('PDF para Word', () => {
  test('texto editável: parágrafo junto, colunas com tabulação e negrito', { tag: '@safari' }, async ({ page }, info) => {
    const erros = await abrir(page, 'word');
    await escolher(page, 'word', 'fatura-senha.pdf');
    await senha(page, '12345');
    await evidencia(page, info, 'arquivo escolhido');
    await page.click('#go-word');
    const r = await baixar(page, 'word');
    expect(r.nome).toBe('fatura-senha.docx');
    const f = docx(r.bytes), xml = texto(f);
    for (const k of ['[Content_Types].xml', 'word/document.xml', 'word/styles.xml']) expect(f[k], k).toBeTruthy();
    const corrido = xml.replace(/<[^>]+>/g, '');
    expect(corrido).toContain('Fatura do cartão — Novembro');
    expect(corrido).toContain('várias linhas dentro do PDF para testar se a conversão junta as linhas de volta.'); // as 2 linhas num parágrafo só
    expect(xml).toMatch(/Mercado Exemplo<\/w:t><\/w:r>|Mercado Exemplo\tR\$ 245,90/);
    expect(xml).toContain('<w:b/>');
    expect(erros).toEqual([]);
  });

  test('visual idêntico: uma imagem por página', async ({ page }) => {
    await abrir(page, 'word');
    await escolher(page, 'word', 'paginas.pdf');
    await page.locator('[data-opt=wmode] [data-v=image]').click();
    await page.click('#go-word');
    const f = docx((await baixar(page, 'word')).bytes);
    expect(Object.keys(f).filter(k => k.startsWith('word/media/'))).toHaveLength(5);
  });
});

test.describe('Fotos para PDF', () => {
  test('foto sem papel: o ajuste já abre sozinho para marcar os cantos', async ({ page }, info) => {
    await abrir(page, 'images');
    await escolher(page, 'images', 'semPapel.jpg');
    await expect(page.locator('#crop')).toBeVisible();
    await expect(page.locator('#c-msg')).toContainText('Não achei o papel');
    await evidencia(page, info, 'ajuste aberto sozinho');
    await page.click('#c-cancel');
    await expect(page.locator('#l-images .row .badge span')).toHaveText('Papel não encontrado');
  });

  test('acha o papel, deixa ajustar os cantos e gera o PDF em A4', { tag: '@safari' }, async ({ page }, info) => {
    const erros = await abrir(page, 'images');
    await escolher(page, 'images', ['mesa.jpg', 'claro.jpg', 'semPapel.jpg']);
    await expect(page.locator('#s-images')).toHaveText('Papel detectado em 2 de 3 fotos. Use Recortar nas outras.', { timeout: 20_000 });
    const rows = page.locator('#l-images .row');
    await expect(rows.locator('.badge span')).toHaveText(['Recorte automático', 'Recorte automático', 'Papel não encontrado']);
    await evidencia(page, info, 'lista com recorte automático');
    // abre o ajuste da 1ª e arrasta um canto (a lupa aparece durante o arraste)
    await rows.nth(0).getByRole('button', { name: 'Recortar', exact: true }).click();
    await expect(page.locator('#crop')).toBeVisible();
    await expect(page.locator('#c-msg')).toHaveText('Arraste os cantos para ajustar.');
    // prévia: a página pronta, e a aparência muda ali mesmo (e na tela de fora)
    await page.locator('#c-mode [data-v=prev]').click();
    await expect(page.locator('#c-out')).toBeVisible();
    await expect(page.locator('#c-svg')).toBeHidden();
    const proporcao = await page.locator('#c-out').evaluate((c: HTMLCanvasElement) => c.width / c.height);
    expect(Math.abs(proporcao / (210 / 297) - 1)).toBeLessThan(0.08); // A4 em pé
    await evidencia(page, info, 'prévia da página no ajuste');
    await page.locator('#c-filter [data-v=pb]').click();
    await expect(page.locator('#c-filter [data-v=pb]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-opt=ifilter] [data-v=pb]')).toHaveAttribute('aria-pressed', 'true');
    const cinza = await page.locator('#c-out').evaluate((c: HTMLCanvasElement) => { const d = c.getContext('2d')!.getImageData(c.width / 2, c.height / 3, 1, 1).data; return d[0] === d[1] && d[1] === d[2]; });
    expect(cinza).toBe(true);
    await evidencia(page, info, 'prévia em P&B');
    await page.locator('#c-filter [data-v=cor]').click();
    await page.locator('#c-mode [data-v=edit]').click();
    await expect(page.locator('#c-svg')).toBeVisible();
    const box = (await page.locator('#c-svg').boundingBox())!;
    const canto = (await page.locator('#c-h .ring').first().boundingBox())!;
    const x = canto.x + canto.width / 2, y = canto.y + canto.height / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 25, y + 20, { steps: 6 });
    await expect(page.locator('#c-loupe')).toBeVisible();
    await evidencia(page, info, 'arrastando um canto, com lupa');
    await page.mouse.up();
    await expect(page.locator('#c-loupe')).toBeHidden();
    expect(box.width).toBeGreaterThan(200);
    await page.click('#c-ok');
    await expect(rows.nth(0).locator('.badge span')).toHaveText('Recorte ajustado');
    // a 3ª (sem papel): "Automático" não acha nada e avisa; Foto inteira continua
    await rows.nth(2).locator('.fthumb').click(); // tocar na miniatura também abre
    await expect(page.locator('#c-msg')).toContainText('Não achei o papel');
    await page.click('#c-auto'); await expect(page.locator('#c-msg')).toContainText('Não encontrei as bordas');
    await page.click('#c-cancel');
    await page.click('#go-images');
    // ver o arquivo pronto antes de salvar
    await expect(page.locator('#r-images .pv canvas')).toBeVisible();
    await page.locator('#r-images .ver').click();
    await expect(page.locator('#viewer')).toBeVisible();
    await expect(page.locator('#v-count')).toHaveText('3 páginas');
    await expect(page.locator('#v-pages .vpage[data-ok="1"]')).toHaveCount(3, { timeout: 15_000 });
    await evidencia(page, info, 'arquivo pronto, página por página');
    await expect(page.locator('#v-acts').getByRole('button', { name: 'Baixar' })).toBeVisible();
    await page.click('#v-close');
    await expect(page.locator('#viewer')).toBeHidden();
    const r = await baixar(page, 'images');
    expect(r.nome).toBe('documento.pdf');
    const doc = await abrirPdf(r.bytes);
    expect(doc.getPageCount()).toBe(3);
    for (const p of doc.getPages()) { const { width, height } = p.getSize(); expect([Math.round(width), Math.round(height)].sort((a, b) => a - b)).toEqual([595, 842]); }
    await evidencia(page, info, 'pdf criado');
    expect(erros).toEqual([]);
  });

  test('foto de lado: a folha A4 sai com proporção de A4; girada, fica deitada', async ({ page }, info) => {
    await abrir(page, 'images');
    await escolher(page, 'images', 'mesa.jpg');
    await expect(page.locator('#s-images')).toHaveText('Papel detectado.', { timeout: 20_000 });
    await page.locator('#l-images .row').getByRole('button', { name: 'Recortar', exact: true }).click();
    await page.click('#c-rot'); await page.click('#c-ok');
    await page.locator('[data-opt=isize] [data-v=foto]').click();
    await page.locator('[data-opt=ifilter] [data-v=pb]').click();
    await page.click('#go-images');
    const doc = await abrirPdf((await baixar(page, 'images')).bytes);
    const { width, height } = doc.getPage(0).getSize();
    // mesa.jpg: A4 (297 × 210 mm) fotografada inclinada; girada 90° → deitada, proporção 1,41
    expect(Math.abs(width / height / (297 / 210) - 1)).toBeLessThan(0.06);
    await evidencia(page, info, 'proporção de A4');
  });
});
