/**
 * Muda a versão em todos os lugares de uma vez: package.json, nucleo.js (VERSAO), sw.js (cache)
 * e os ?v= dos scripts no index.html. A nota da versão vai no README (## Versões) e em nucleo.js (VERSOES).
 * Uso: npm run versao -- 4.2.0
 */
import { readFileSync, writeFileSync } from 'node:fs';

const v = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(v ?? '')) { console.error('Uso: npm run versao -- X.Y.Z'); process.exit(1); }
const troca = (arq, re, por) => { const s = readFileSync(arq, 'utf8'), n = s.replace(re, por); if (n === s) throw new Error(`nada mudou em ${arq}`); writeFileSync(arq, n); };
troca('package.json', /"version": "[^"]+"/, `"version": "${v}"`);
troca('nucleo.js', /const VERSAO = '[^']+'/, `const VERSAO = '${v}'`);
troca('sw.js', /const VERSAO = '[^']+'/, `const VERSAO = '${v}'`);
troca('index.html', /\?v=[\d.]+"/g, `?v=${v}"`);
console.log(`Versão ${v} aplicada. Falta: nota em README (## Versões) e em nucleo.js (VERSOES).`);
