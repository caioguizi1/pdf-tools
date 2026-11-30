import { expect, test } from '@playwright/test';
import { abrir, abrirPdf, baixar, escolher, evidencia, qpdf, senha } from './util';

test.describe('Tirar senha', () => {
  test('senha errada avisa; com a certa sai um PDF sem senha e com o texto', { tag: '@safari' }, async ({ page }, info) => {
    const erros = await abrir(page, 'unlock');
    await escolher(page, 'unlock', 'fatura-senha.pdf');
    await senha(page, 'errada');
    await expect(page.locator('#dlg-t')).toHaveText('Senha incorreta');
    await evidencia(page, info, 'senha incorreta');
    await page.fill('#dlg-pw', '12345'); await page.click('#dlg button[type=submit]');
    const r = await baixar(page, 'unlock');
    expect(r.nome).toBe('fatura-senha-sem-senha.pdf');
    expect(r.meta).toContain('senha removida');
    await abrirPdf(r.bytes); // sem senha: abre
    expect((await qpdf(r.bytes, ['--show-encryption', '/i.pdf'])).saida).toContain('File is not encrypted');
    await evidencia(page, info, 'resultado');
    expect(erros).toEqual([]);
  });

  test('PDF só com bloqueio de cópia/impressão: libera sem pedir senha', async ({ page }) => {
    await abrir(page, 'unlock');
    await escolher(page, 'unlock', 'fatura-restrita.pdf');
    const r = await baixar(page, 'unlock');
    await expect(page.locator('#ov')).toBeHidden();
    await abrirPdf(r.bytes);
  });

  test('PDF sem senha: avisa que já dá pra compartilhar', async ({ page }) => {
    await abrir(page, 'unlock');
    await escolher(page, 'unlock', 'fatura.pdf');
    await expect(page.locator('#s-unlock')).toContainText('não tem senha');
    await expect(page.locator('#r-unlock')).toBeHidden();
  });
});

test.describe('Colocar senha', () => {
  test('o PDF só abre com a senha; com restrição bloqueia edição e cópia', { tag: '@safari' }, async ({ page }, info) => {
    const erros = await abrir(page, 'protect');
    await escolher(page, 'protect', 'fatura.pdf');
    await expect(page.locator('#go-protect')).toBeDisabled();
    await page.fill('#pw1', 'abc123'); await page.fill('#pw2', 'abc999');
    await page.click('#go-protect');
    await expect(page.locator('#s-protect')).toHaveText('As senhas não são iguais.');
    await page.fill('#pw2', 'abc123'); await page.check('#restrict');
    await evidencia(page, info, 'senha e restrição');
    await page.click('#go-protect');
    const r = await baixar(page, 'protect');
    expect(r.nome).toBe('fatura-protegido.pdf');
    await expect(abrirPdf(r.bytes)).rejects.toThrow(/encrypt/i);
    expect((await qpdf(r.bytes, ['--password=errada', '--check', '/i.pdf'])).rc).not.toBe(0);
    const info2 = await qpdf(r.bytes, ['--password=abc123', '--show-encryption', '/i.pdf']);
    expect(info2.saida).toContain('Supplied password is user password');
    expect(info2.saida).toContain('modify anything: not allowed');
    expect(info2.saida).toContain('extract for any purpose: not allowed');
    expect(info2.saida).toContain('AESv3');
    expect(erros).toEqual([]);
  });

  test('PDF que já tinha senha: pede a antiga e troca pela nova', async ({ page }) => {
    await abrir(page, 'protect');
    await escolher(page, 'protect', 'fatura-senha.pdf');
    await senha(page, '12345');
    await expect(page.locator('#s-protect')).toContainText('senha antiga foi removida');
    await page.fill('#pw1', 'nova'); await page.fill('#pw2', 'nova'); await page.click('#go-protect');
    const r = await baixar(page, 'protect');
    expect((await qpdf(r.bytes, ['--password=nova', '--check', '/i.pdf'])).rc).toBe(0);
    expect((await qpdf(r.bytes, ['--password=12345', '--check', '/i.pdf'])).rc).not.toBe(0);
  });
});
