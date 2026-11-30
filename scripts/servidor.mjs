/**
 * Servidor local sem dependências: serve a pasta (padrão: a raiz do repositório) em
 * http://localhost:4173/pdf-tools/, o mesmo caminho do GitHub Pages. Usado nos testes E2E.
 * Uso: node scripts/servidor.mjs [pasta] [porta]
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

const raiz = resolve(process.argv[2] ?? '.'), porta = +(process.argv[3] ?? 4173), BASE = '/pdf-tools/';
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm', '.pdf': 'application/pdf', '.css': 'text/css' };

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (!url.pathname.startsWith(BASE)) { res.writeHead(302, { Location: BASE }); return res.end(); }
  let caminho = normalize(decodeURIComponent(url.pathname.slice(BASE.length))).replace(/^(\.\.[/\\])+/, '');
  let arq = join(raiz, caminho);
  try { if ((await stat(arq)).isDirectory()) arq = join(arq, 'index.html'); const corpo = await readFile(arq);
    res.writeHead(200, { 'Content-Type': TIPOS[extname(arq)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(corpo); }
  catch { res.writeHead(404); res.end('não encontrado'); }
}).listen(porta, () => console.log(`http://localhost:${porta}${BASE}  (${raiz})`));
