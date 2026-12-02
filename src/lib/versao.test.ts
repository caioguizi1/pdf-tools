import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const ler = (f: string) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');

describe('versão', () => {
  const pkg = JSON.parse(ler('package.json')).version as string;
  it('histórico no README: a atual em primeiro e em ordem decrescente', () => {
    const bloco = ler('README.md').split('## Versões')[1].split('\n## ')[0];
    const vs = [...bloco.matchAll(/^- \*\*v(\d+\.\d+\.\d+)\*\* — /gm)].map((m) => m[1]);
    expect(vs[0]).toBe(pkg);
    const num = (v: string) => v.split('.').map(Number), maior = (a: string, b: string) => { const x = num(a), y = num(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
    for (let i = 1; i < vs.length; i++) expect(maior(vs[i - 1], vs[i])).toBeGreaterThan(0);
  });
  it('o app mostra a versão do package.json (sem número escrito à mão no código)', () => {
    expect(ler('vite.config.ts')).toContain('__APP_VERSION__: JSON.stringify(pkg.version)');
    expect(ler('src/screens/Inicio.tsx')).toContain('v{__APP_VERSION__}');
  });
});
