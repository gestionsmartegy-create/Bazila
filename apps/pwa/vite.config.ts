import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/** Build des apps Android et iOS (ADR 003, US-MOB-001) : sans service worker, API absolue. */
const native = process.env.VITE_TARGET === 'native';
if (native && !/^https?:\/\//.test(process.env.VITE_API_URL ?? ''))
  throw new Error('Build natif : VITE_API_URL doit être une URL absolue (https://…)');

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify((process.env.VITE_APP_VERSION ?? 'dev').slice(0, 7)) },
  plugins: [
    react(),
    VitePWA({
      // L'app native n'a ni service worker ni manifeste : registerSW devient un module vide.
      disable: native,
      registerType: 'prompt',
      includeAssets: ['icons/*.png'],
      manifest: {
        id: '/',
        name: 'BAZILA MARKET',
        short_name: 'BAZILA',
        description: 'Marketplace agricole du Sénégal : producteurs, acheteurs et kiosques.',
        lang: 'fr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0B6B3A',
        theme_color: '#00A550',
        // ADR 003 : l'app s'installe depuis le Play Store, pas comme PWA
        prefer_related_applications: true,
        related_applications: [
          {
            platform: 'play',
            url: 'https://play.google.com/store/apps/details?id=sn.bazila.market',
            id: 'sn.bazila.market',
          },
        ],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: 'icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
        navigateFallback: '/index.html',
        // La page de paiement et l'API ne sont jamais servies depuis le cache (US-ACH-007)
        navigateFallbackDenylist: [/^\/api\//, /\/paiement/, /\/cart\/pay/],
        runtimeCaching: [
          {
            // Catalogue : réseau d'abord (les réponses portent l'état favori de l'utilisateur), cache
            // seulement hors ligne. Les favoris eux-mêmes ne sont jamais mis en cache (#81).
            urlPattern: ({ url }) =>
              /\/v1\/catalog\//.test(url.pathname) && !/\/favorites/.test(url.pathname),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'catalog',
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 },
            },
          },
          {
            urlPattern: ({ request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'images',
              expiration: {
                maxEntries: 500,
                maxAgeSeconds: 60 * 60 * 24 * 30,
                purgeOnQuotaError: true,
              },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
    },
  },
  build: {
    outDir: native ? 'dist-native' : 'dist',
    target: 'es2020',
    sourcemap: true,
    rollupOptions: {
      output: { manualChunks: { react: ['react', 'react-dom'], query: ['@tanstack/react-query'] } },
    },
  },
  test: {
    environment: 'jsdom',
    globals: false,
  },
});
