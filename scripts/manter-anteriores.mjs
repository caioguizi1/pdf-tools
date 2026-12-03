/**
 * Mantém no ar os arquivos da versão anterior (assets/*.js, *.css, *.wasm…) junto com os da nova.
 * Por quê: depois de publicar, o GitHub ainda entrega o index.html antigo por até 10 min (cache), e ele
 * aponta para arquivos com nomes antigos. Se eles somem, a tela fica em branco. Os nomes têm hash, então
 * versões diferentes nunca se sobrescrevem. Lê a lista do service worker publicado (sw.js) e baixa o que
 * faltar em dist/. Se der erro (1ª publicação, sem rede), só avisa e segue.
 * Uso (no CI, depois do build): node scripts/manter-anteriores.mjs https://caioguizi1.github.io/pdf-tools/
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const base = process.argv[2] ?? 'https://caioguizi1.github.io/pdf-tools/';
try {
  const sw = await (await fetch(base + 'sw.js?t=' + Date.now())).text();
  const urls = [...new Set([...sw.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]).filter((u) => u.startsWith('assets/')))];
  let n = 0;
  for (const u of urls) {
    const alvo = join('dist', u);
    if (existsSync(alvo)) continue;
    const r = await fetch(base + u);
    if (!r.ok) continue;
    mkdirSync(dirname(alvo), { recursive: true });
    writeFileSync(alvo, Buffer.from(await r.arrayBuffer()));
    n++;
  }
  console.log(`Versão anterior: ${n} arquivo(s) mantido(s) de ${urls.length}.`);
} catch (e) {
  console.log('Sem versão anterior para manter:', e.message);
}
