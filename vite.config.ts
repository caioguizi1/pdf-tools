import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';
import pkg from './package.json' with { type: 'json' };

/** Papelada: mesma base do Fluxo (React + Vite + PWA). Publicado em caioguizi1.github.io/pdf-tools. */
export default defineConfig({
  base: '/pdf-tools/',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  worker: { format: 'es' },
  // arquivos do ONNX Runtime Web (o .wasm) sem passar pelo "exports" do pacote
  resolve: { alias: { '@ortdist': fileURLToPath(new URL('./node_modules/onnxruntime-web/dist', import.meta.url)) } },
  plugins: [
    react(),
    {
      // version.json (fora do cache offline): o app pergunta à rede se há versão nova (src/lib/atualizar.ts)
      name: 'papelada-versao',
      generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ versao: pkg.version }) }); },
      transformIndexHtml: (html: string) => html.replace('<html lang="pt-BR">', `<html lang="pt-BR" data-versao="${pkg.version}">`),
    },
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon-180.png'],
      manifest: {
        name: 'Papelada',
        short_name: 'Papelada',
        lang: 'pt-BR',
        display: 'standalone',
        background_color: '#07080d',
        theme_color: '#07080d',
        icons: [
          { src: 'icons/icon-180.png', sizes: '180x180', type: 'image/png' },
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-1024.png', sizes: '1024x1024', type: 'image/png', purpose: 'any' },
        ],
      },
      // tudo guardado no aparelho na 1ª visita: os motores de PDF (pdf.js, qpdf) e a rede de cantos funcionam sem internet
      // as redes do Fotos para PDF (~22 MB: runtime + modelos) ficam fora da instalação: baixam no 1º uso e
      // ficam guardadas (CacheFirst; os nomes têm hash, então versão nova = arquivo novo)
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,png,svg,webmanifest,woff2,wasm}'],
        globIgnores: ['**/ort-wasm-*.wasm'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        runtimeCaching: [{ urlPattern: /\/assets\/.*\.(?:wasm|onnx|ort)$/, handler: 'CacheFirst', options: { cacheName: 'papelada-redes', expiration: { maxEntries: 12 } } }],
      },
    }),
  ],
  test: { environment: 'node', include: ['src/**/*.test.ts'], testTimeout: 20000 }, // e2e/ é do Playwright (npm run e2e)
});
