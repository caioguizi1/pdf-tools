import { readFileSync } from 'node:fs';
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
  // as redes (UVDoc + cantos) levam alguns segundos por foto; com vários testes em paralelo, mais
  test.describe.configure({ timeout: 240_000 });
  test('antes da 1ª foto: exemplo de verdade (foto torta → página escaneada), câmera e álbum @safari', async ({ page }, info) => {
    const erros = await abrir(page, 'images');
    await expect(page.locator('.como .como-ex canvas').first()).toBeVisible();
    await expect(page.locator('.como .sw-c canvas')).toBeVisible({ timeout: 90_000 }); // o resultado do exemplo
    await expect(page.locator('[data-for=images-cam] input')).toHaveAttribute('capture', 'environment');
    // as aparências e a página já mostram o exemplo
    await expect(page.locator('[data-opt=ifilter] .swt .sw-c canvas')).toHaveCount(4);
    await expect(page.locator('#i-prev-t')).toContainText('exemplo');
    await page.locator('[data-opt=ifilter] [data-v=pb]').click();
    const cinza = await page.locator('.como .sw-c canvas').evaluate((c: HTMLCanvasElement) => { const d = c.getContext('2d')!.getImageData(c.width / 2, c.height / 2, 1, 1).data; return d[0] === d[1] && d[1] === d[2]; });
    expect(cinza).toBe(true); // o exemplo acompanha a aparência escolhida
    await evidencia(page, info, 'exemplo antes da foto');
    expect(erros).toEqual([]);
  });

  test('foto sem papel: o ajuste já abre sozinho para marcar os cantos', async ({ page }, info) => {
    await abrir(page, 'images');
    await escolher(page, 'images', 'semPapel.jpg');
    await expect(page.locator('#crop')).toBeVisible({ timeout: 120_000 });
    await expect(page.locator('#c-msg')).toContainText('Não achei o papel');
    await evidencia(page, info, 'ajuste aberto sozinho');
    await page.click('#c-cancel');
    await expect(page.locator('#l-images .pgc .badge')).toHaveText('Sem papel');
  });

  test('acha o papel, deixa ajustar os cantos e gera o PDF em A4', { tag: '@safari' }, async ({ page }, info) => {
    const erros = await abrir(page, 'images');
    await escolher(page, 'images', ['mesa.jpg', 'claro.jpg', 'semPapel.jpg']);
    await expect(page.locator('#s-images')).toHaveText('Papel detectado em 2 de 3 fotos. Use Recortar nas outras.', { timeout: 150_000 });
    // como os scanners: cada foto nova abre para conferir o recorte, uma depois da outra
    await expect(page.locator('#crop')).toBeVisible();
    await expect(page.locator('#c-passo')).toHaveText('faltam 2');
    await evidencia(page, info, 'conferindo o recorte da 1ª foto');
    await page.click('#c-ok'); await expect(page.locator('#c-passo')).toHaveText('faltam 1');
    await page.click('#c-ok'); await expect(page.locator('#c-msg')).toContainText('Não achei o papel'); // a 3ª não tem papel
    await page.click('#c-ok');
    await expect(page.locator('#crop')).toBeHidden();
    const rows = page.locator('#l-images .pgc');
    await expect(rows.locator('.badge')).toHaveText(['Automático', 'Automático', 'Sem papel']);
    // as páginas são preparadas em segundo plano logo que entram
    await expect(page.locator('#a-images')).toHaveText('3 páginas prontas', { timeout: 120_000 });
    await evidencia(page, info, 'lista com recorte automático');
    // abre o ajuste da 1ª e arrasta um canto (a lupa aparece durante o arraste)
    await rows.nth(0).getByRole('button', { name: 'Recortar', exact: true }).click();
    await expect(page.locator('#crop')).toBeVisible({ timeout: 120_000 });
    await expect(page.locator('#c-msg')).toContainText('Confira o contorno. Arraste os cantos ou os lados para ajustar.');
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
    // arrastar um lado move os dois cantos dele juntos
    const antes = await page.locator('#c-h .ring').evaluateAll((els) => els.map((e) => [+e.getAttribute('cx')!, +e.getAttribute('cy')!]));
    const lado = (await page.locator('#c-h .lado .bar').nth(2).boundingBox())!; // lado de baixo
    await page.mouse.move(lado.x + lado.width / 2, lado.y + lado.height / 2); await page.mouse.down();
    await page.mouse.move(lado.x + lado.width / 2, lado.y + lado.height / 2 + 30, { steps: 6 }); await page.mouse.up();
    const depois = await page.locator('#c-h .ring').evaluateAll((els) => els.map((e) => [+e.getAttribute('cx')!, +e.getAttribute('cy')!]));
    expect(depois[2][1] - antes[2][1]).toBeGreaterThan(5); expect(depois[3][1] - antes[3][1]).toBeGreaterThan(5); // os dois de baixo desceram
    expect(Math.abs(depois[1][1] - antes[1][1])).toBeLessThan(0.01); // os de cima ficaram
    await page.click('#c-ok');
    await expect(rows.nth(0).locator('.badge')).toHaveText('Ajustado');
    // a 3ª (sem papel): "Automático" não acha nada e avisa; Foto inteira continua
    await rows.nth(2).locator('.pgimg').click(); // tocar na página também abre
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

  test('segurar e arrastar uma página muda a ordem; o X remove', async ({ page }, info) => {
    await abrir(page, 'images');
    await escolher(page, 'images', ['mesa.jpg', 'claro.jpg', 'semPapel.jpg']);
    await expect(page.locator('#crop')).toBeVisible({ timeout: 120_000 });
    await page.click('#c-cancel'); // "Parar": sai da conferência e fica com o automático
    await expect(page.locator('#crop')).toBeHidden();
    await expect(page.locator('#a-images')).toHaveText('3 páginas prontas', { timeout: 120_000 });
    const pg = page.locator('#l-images .pgc');
    const nomes = () => pg.evaluateAll(els => els.map(e => (e.querySelector('.badge') as HTMLElement).textContent));
    expect(await nomes()).toEqual(['Automático', 'Automático', 'Sem papel']);
    const a = (await pg.nth(2).locator('.pgn').boundingBox())!, alvo = (await pg.nth(0).boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y - 30); await page.mouse.down();
    await page.waitForTimeout(450); // segurar
    await page.mouse.move(alvo.x + alvo.width / 2, alvo.y + alvo.height / 2, { steps: 12 });
    await expect(pg.nth(2)).toHaveClass(/lift/);
    await evidencia(page, info, 'arrastando a página 3 para o início');
    await page.mouse.up();
    expect(await nomes()).toEqual(['Sem papel', 'Automático', 'Automático']);
    await page.waitForTimeout(300); // o toque logo depois de soltar é ignorado (evita abrir o recorte sem querer)
    await pg.nth(0).locator('.pgx').click();
    await expect(pg).toHaveCount(2);
    await expect(page.locator('#a-images')).toHaveText('2 páginas prontas', { timeout: 120_000 });
  });

  test('foto de lado: a folha A4 sai com proporção de A4; girada, fica deitada', async ({ page }, info) => {
    await abrir(page, 'images');
    await escolher(page, 'images', 'mesa.jpg');
    await expect(page.locator('#s-images')).toHaveText('Papel detectado.', { timeout: 150_000 });
    await expect(page.locator('#crop')).toBeVisible(); // a foto nova já abre para conferir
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
  test('fotos difíceis (caderno, outra folha, perspectiva forte, folha de lado): aplana, acha a folha e põe em pé @safari', async ({ page }, info) => {
    // a precisão dos cantos é medida nos testes do motor (src/lib/ml.test.ts, mesmo código); aqui, que as redes
    // rodam no navegador de verdade (Chromium e Safari/WebKit) e o resultado chega certo ao PDF
    const erros = await abrir(page, 'images');
    const casos = ['sobre-caderno.jpg', 'outra-folha.jpg', 'perspectiva-forte.jpg', 'folha-deitada.jpg'];
    await page.setInputFiles('[data-for=images] input', casos.map((a) => 'e2e/fixtures/cenas-dificeis/' + a));
    await expect(page.locator('#s-images')).toHaveText('Papel detectado nas 4 fotos.', { timeout: 150_000 });
    for (let i = 0; i < casos.length; i++) {
      await expect(page.locator('#crop')).toBeVisible();
      await expect(page.locator('#crop')).toHaveAttribute('data-aplanada', '1'); // a UVDoc rodou (foto aplanada)
      if (i === 0) await evidencia(page, info, 'folha sobre caderno pautado, aplanada');
      await page.click('#c-ok');
    }
    await page.click('#go-images');
    const doc = await abrirPdf((await baixar(page, 'images')).bytes);
    for (let i = 0; i < 4; i++) { const { width, height } = doc.getPage(i).getSize(); expect(height, casos[i]).toBeGreaterThan(width); } // em pé, A4
    expect(erros).toEqual([]);
  });

  test('Ajustes › Testar o scanner: as duas redes carregam e rodam neste navegador @safari', async ({ page }, info) => {
    const erros = await abrir(page, 'settings');
    await page.click('#testar-scanner');
    await expect(page.locator('#teste-scanner')).toContainText('Aplanar: rodou', { timeout: 120_000 });
    await expect(page.locator('#teste-scanner')).toContainText('Cantos: rodou');
    // o resultado aparece legível (largura de texto de verdade, não uma coluna espremida)
    expect((await page.locator('#teste-scanner').boundingBox())!.width).toBeGreaterThan(150);
    await evidencia(page, info, 'teste do scanner');
    expect(erros).toEqual([]);
  });

  test('Ajustes › Testar com uma foto: mostra cada etapa e se a folha foi desentortada @safari', async ({ page }) => {
    await abrir(page, 'settings');
    await page.setInputFiles('#testar-foto input', 'e2e/fixtures/cenas-dificeis/perspectiva-forte.jpg');
    await expect(page.locator('#teste-foto')).toContainText('resultado: DESENTORTADA', { timeout: 120_000 });
    await expect(page.locator('#teste-foto')).toContainText('3) na aplanada: folha achada');
  });

  test('sem o trabalhador das páginas, a página sai desentortada mesmo assim (feita na tela)', async ({ page }) => {
    // no iPhone, montar a página junto com as redes estourava a memória e caía num caminho que não desentortava
    await page.addInitScript(() => { const W = window.Worker; (window as unknown as { Worker: unknown }).Worker = function (u: string | URL, o?: WorkerOptions) { if (o?.name === 'paginas') throw new Error('bloqueado no teste'); return new W(u, o); }; });
    await abrir(page, 'images');
    await page.setInputFiles('[data-for=images] input', 'e2e/fixtures/cenas-dificeis/folha-deitada.jpg');
    await expect(page.locator('#c-msg')).toContainText('Folha desentortada.', { timeout: 150_000 });
    await page.click('#c-ok');
    await page.click('#go-images');
    const doc = await abrirPdf((await baixar(page, 'images')).bytes);
    const { width, height } = doc.getPage(0).getSize();
    expect(height).toBeGreaterThan(width); // de lado → em pé, pelo mesmo caminho desentortado
  });

  test('lote: "Um PDF por foto" gera um arquivo para cada foto; "Um PDF com tudo" continua juntando', async ({ page }, info) => {
    const erros = await abrir(page, 'images');
    await escolher(page, 'images', ['mesa.jpg', 'claro.jpg']);
    await expect(page.locator('#crop')).toBeVisible({ timeout: 150_000 });
    await page.click('#c-cancel');
    await expect(page.locator('#a-images')).toHaveText('2 páginas prontas', { timeout: 150_000 });
    await page.locator('[data-opt=ifiles] [data-v=varios]').click();
    await expect(page.locator('#go-images')).toContainText('Criar 2 PDFs');
    await page.click('#go-images');
    await expect(page.locator('#r-images')).toHaveAttribute('data-varios', '2', { timeout: 60_000 });
    await expect(page.locator('#r-images .arq .nm')).toHaveText(['documento-1.pdf', 'documento-2.pdf']);
    await evidencia(page, info, 'dois PDFs prontos');
    // cada arquivo abre com 1 página
    await page.locator('#r-images .arq .ver').first().click();
    await expect(page.locator('#v-count')).toHaveText('1 página');
    await page.click('#v-close');
    // de volta a um só: junta as duas
    await page.locator('[data-opt=ifiles] [data-v=um]').click();
    await expect(page.locator('#go-images')).toHaveText(/Criar PDF/);
    await page.click('#go-images');
    const doc = await abrirPdf((await baixar(page, 'images')).bytes);
    expect(doc.getPageCount()).toBe(2);
    expect(erros).toEqual([]);
  });
});
