import { expect, type Page, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const req = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
/** As mesmas bibliotecas do app, aqui no Node, para conferir os arquivos que o app gera. */
export const PDFLib = req('pdf-lib');
export const fflate = req('fflate');
const QpdfModule = req('@neslinesli93/qpdf-wasm');

/** Data fixa para a evidência ser reproduzível (a marca d'água usa a data de hoje). */
export const HOJE = '2026-11-30';
export const fixture = (nome: string) => join(__dirname, 'fixtures', nome);

/** Abre o app numa tela (ex.: 'unlock'), com tema e ícones definidos, e coleta erros do console. */
export async function abrir(page: Page, tela = '', { tema = 'escuro', icones = 'pro' } = {}) {
  await page.clock.setFixedTime(new Date(`${HOJE}T12:00:00-03:00`));
  await page.addInitScript(([t, i]) => { // só na 1ª carga: recarregar mantém o que o teste mudou
    if (sessionStorage.getItem('e2e-semeado')) return; sessionStorage.setItem('e2e-semeado', '1');
    localStorage.setItem('pdf.tema', t); localStorage.setItem('pdf.icones', i); }, [tema, icones]);
  const erros: string[] = [];
  page.on('pageerror', (e) => erros.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
  await page.goto('./' + (tela ? '#' + tela : ''));
  await expect(page.locator(tela ? `#v-${tela}` : '#v-home')).toBeVisible();
  await page.waitForTimeout(300);
  return erros;
}

/** Print anexado ao relatório (evidência da etapa). */
export async function evidencia(page: Page, info: TestInfo, nome: string) {
  await page.waitForTimeout(250);
  await info.attach(nome, { body: await page.screenshot(), contentType: 'image/png' });
}

/** Escolhe arquivo(s) na área "Escolher" da ferramenta. */
export const escolher = (page: Page, tela: string, arquivos: string | string[]) =>
  page.setInputFiles(`[data-for=${tela}] input`, ([] as string[]).concat(arquivos).map(fixture));

/** Digita a senha na caixa que o app abre. */
export async function senha(page: Page, valor: string) {
  await expect(page.locator('#ov')).toBeVisible();
  await page.fill('#dlg-pw', valor);
  await page.click('#dlg button[type=submit]');
}

/** Espera o resultado da ferramenta, toca em Baixar e devolve o arquivo gerado. */
export async function baixar(page: Page, tela: string) {
  const r = page.locator(`#r-${tela}`);
  await expect(r).toBeVisible({ timeout: 30_000 });
  const [d] = await Promise.all([page.waitForEvent('download'), r.getByRole('button', { name: 'Baixar' }).click()]);
  const nome = d.suggestedFilename();
  return { nome, bytes: readFileSync(await d.path()), meta: await r.locator('.meta').innerText() };
}

/** Abre um PDF no Node: sem senha → documento; com senha → lança EncryptedPDFError. */
export const abrirPdf = (b: Uint8Array) => PDFLib.PDFDocument.load(b);
export const larguras = async (b: Uint8Array) => (await PDFLib.PDFDocument.load(b, { ignoreEncryption: true })).getPages().map((p: any) => Math.round(p.getSize().width));
export const rotacoes = async (b: Uint8Array) => (await PDFLib.PDFDocument.load(b, { ignoreEncryption: true })).getPages().map((p: any) => p.getRotation().angle);

/** qpdf no Node (mesmo motor do app). args usam /i.pdf (o arquivo) e /o.pdf; devolve código e texto.
 *  O qpdf escreve direto no console (ele guarda console.log/error ao iniciar), por isso a troca é em volta de tudo. */
export async function qpdf(bytes: Uint8Array, args: string[]) {
  const saida: string[] = [], cl = console.log, ce = console.error;
  console.log = console.error = (...a: unknown[]) => { saida.push(a.join(' ')); };
  let rc = 0, out: Uint8Array | null = null;
  try {
    const q = await QpdfModule({ locateFile: () => req.resolve('@neslinesli93/qpdf-wasm/dist/qpdf.wasm') });
    q.FS.writeFile('/i.pdf', bytes);
    try { rc = q.callMain(args); } catch (e: any) { rc = e?.status ?? 2; }
    try { out = q.FS.readFile('/o.pdf'); } catch {}
  } finally { console.log = cl; console.error = ce; }
  return { rc, saida: saida.join('\n'), out };
}

/** Nada vaza para os lados e nenhum texto fica cortado sem reticências. */
export const problemasNaTela = (page: Page) => page.evaluate(() => {
  document.getAnimations().forEach(a => { try { a.finish(); } catch {} }); // mede a tela parada, não no meio da transição
  const p: string[] = [];
  if (document.documentElement.scrollWidth > innerWidth + 1) p.push(`a página rola de lado (${document.documentElement.scrollWidth}px)`);
  for (const el of document.querySelectorAll<HTMLElement>('main .view:not([hidden]) *')) {
    const r = el.getBoundingClientRect(); if (!r.width || getComputedStyle(el).visibility === 'hidden') continue;
    if (r.right > innerWidth + 1 && !el.closest('.thumbs')) p.push(`sai da tela: ${el.className || el.tagName} "${(el.textContent || '').trim().slice(0, 30)}"`);
    const cs = getComputedStyle(el);
    if (el.children.length === 0 && el.scrollWidth > el.clientWidth + 1 && cs.overflow === 'hidden' && cs.textOverflow !== 'ellipsis') p.push(`texto cortado: "${(el.textContent || '').trim().slice(0, 30)}"`);
  }
  return [...new Set(p)];
});
