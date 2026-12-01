// Guarda o app no aparelho para funcionar offline.
// VERSAO acompanha o package.json (scripts/versao.mjs atualiza tudo; tests/versao.test.mjs confere).
const VERSAO = '5.1.0';
const CACHE = 'pdf-v' + VERSAO;
const ARQUIVOS = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-1024.png',
  'nucleo.js?v=' + VERSAO, 'scan.js?v=' + VERSAO, 'app.js?v=' + VERSAO, 'scan-worker.js?v=' + VERSAO,
  'vendor/pdf.min.js', 'vendor/pdf.worker.min.js', 'vendor/pdf-lib.min.js', 'vendor/fflate.min.js', 'vendor/qpdf.js', 'vendor/qpdf.wasm'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  // página: rede primeiro (pega atualizações), cache se offline
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put('index.html', c)); return r; }).catch(() => caches.match('index.html')));
    return;
  }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
