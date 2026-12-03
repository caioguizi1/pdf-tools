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
  const ler = async (u) => {
    const r = await fetch(base + u + '?t=' + Date.now());
    console.log(`${u}: HTTP ${r.status}`);
    return r.ok ? r.text() : '';
  };
  // Lista do service worker + o que o index.html publicado carrega (caso o sw.js não traga a lista).
  const textos = (await ler('sw.js')) + (await ler('index.html'));
  const achados = [...textos.matchAll(/["'(\/]((?:pdf-tools\/)?assets\/[^"')\s?#]+)/g)].map((m) => m[1].replace(/^pdf-tools\//, ''));
  const urls = [...new Set(achados)];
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
