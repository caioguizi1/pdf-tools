import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
const N = createRequire(import.meta.url)('../nucleo.js');
const ler = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

describe('versão', () => {
  const pkg = JSON.parse(ler('package.json')).version;
  it('a mesma em package.json, no app (Ajustes), no cache offline e nos scripts do index.html', () => {
    expect(N.VERSAO).toBe(pkg);
    expect(ler('sw.js')).toContain(`const VERSAO = '${pkg}'`);
    const vs = [...ler('index.html').matchAll(/\?v=([\d.]+)"/g)].map(m => m[1]);
    expect(vs.length).toBeGreaterThanOrEqual(3);
    expect(new Set(vs)).toEqual(new Set([pkg]));
  });
  it('histórico: a atual em primeiro, em ordem decrescente, igual ao README', () => {
    expect(N.VERSOES[0].v).toBe(pkg);
    const num = v => v.split('.').map(Number), maior = (a, b) => { const x = num(a), y = num(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
    for (let i = 1; i < N.VERSOES.length; i++) expect(maior(N.VERSOES[i - 1].v, N.VERSOES[i].v)).toBeGreaterThan(0);
    const bloco = ler('README.md').split('## Versões')[1].split('\n## ')[0];
    const doReadme = [...bloco.matchAll(/^- \*\*v(\d+\.\d+\.\d+)\*\* — /gm)].map(m => m[1]);
    expect(doReadme).toEqual(N.VERSOES.map(x => x.v));
  });
  it('tudo que o modo offline guarda existe (e vai para a publicação)', () => {
    const sw = ler('sw.js'), lista = sw.match(/const ARQUIVOS = \[([\s\S]*?)\];/)[1];
    const arqs = [...lista.matchAll(/'([^']+)'/g)].map(m => m[1].replace(/\?v=$/, '')).filter(a => a !== './');
    expect(arqs).toContain('qpdf.wasm'.replace(/^/, 'vendor/'));
    for (const a of arqs) expect(existsSync(new URL('../' + a, import.meta.url)), a).toBe(true);
    for (const s of ['nucleo.js', 'scan.js', 'app.js']) expect(sw).toContain(`'${s}?v=' + VERSAO`);
    const montar = ler('scripts/montar.mjs');
    for (const raiz of new Set(arqs.map(a => a.split('/')[0]))) expect(montar, raiz).toContain(`'${raiz}'`);
  });
});
