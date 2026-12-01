/**
 * Monta a pasta dist/ com só o que o app usa (o GitHub Pages publica esta pasta).
 * Não há compilação: os arquivos vão como estão. Testes, docs e scripts ficam de fora.
 */
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

const APP = ['index.html', 'nucleo.js', 'scan.js', 'scan-worker.js', 'app.js', 'sw.js', 'manifest.webmanifest', 'icons', 'vendor'];
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
for (const f of APP) cpSync(f, `dist/${f}`, { recursive: true });
writeFileSync('dist/.nojekyll', '');
console.log('dist/ pronto:', APP.join(', '));
