import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './', // chemins relatifs : fonctionne dans un sous-dossier GitHub Pages
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  worker: { format: 'es' },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      workbox: { globPatterns: ['**/*.{js,mjs,css,html,png,wasm,onnx}'], maximumFileSizeToCacheInBytes: 40e6 },
      manifest: {
        name: 'Fléchettes', short_name: 'Fléchettes', lang: 'fr',
        display: 'standalone', background_color: '#0b0d10', theme_color: '#0b0d10',
        start_url: './', scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
    }),
  ],
});
