import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  base: './', // chemins relatifs : fonctionne dans un sous-dossier GitHub Pages
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  define: { __VERSION__: JSON.stringify(pkg.version) },
  worker: { format: 'es' },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      workbox: { globPatterns: ['**/*.{js,mjs,css,html,png,woff2,wasm,onnx}'], maximumFileSizeToCacheInBytes: 40e6 },
      manifest: {
        name: 'Fléchettes', short_name: 'Fléchettes', lang: 'fr',
        display: 'standalone', background_color: '#0c110f', theme_color: '#0c110f',
        start_url: './', scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
    }),
  ],
});
