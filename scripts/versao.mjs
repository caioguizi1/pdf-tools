/**
 * Muda a versão do app. A fonte é o package.json: o app lê de lá no build (Ajustes e o aviso
 * "Atualizado para vX"), e o cache offline muda sozinho a cada build (vite-plugin-pwa).
 * A nota da versão vai no README (## Versões) — src/lib/versao.test.ts confere.
 * Uso: npm run versao -- 6.0.0
 */
import { readFileSync, writeFileSync } from 'node:fs';

const v = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(v ?? '')) { console.error('Uso: npm run versao -- X.Y.Z'); process.exit(1); }
const s = readFileSync('package.json', 'utf8'), n = s.replace(/"version": "[^"]+"/, `"version": "${v}"`);
if (n === s) throw new Error('nada mudou em package.json');
writeFileSync('package.json', n);
console.log(`Versão ${v} aplicada. Falta: nota em README (## Versões).`);
