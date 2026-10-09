import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/** Administration web BAZILA : un site (pas de service worker, pas de manifeste). */
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify((process.env.VITE_APP_VERSION ?? 'dev').slice(0, 7)) },
  plugins: [react()],
  server: {
    port: 5174,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
    },
  },
  build: {
    target: 'es2020',
    sourcemap: true,
    rollupOptions: {
      output: { manualChunks: { react: ['react', 'react-dom'], query: ['@tanstack/react-query'] } },
    },
  },
  test: { environment: 'jsdom', globals: false },
});
