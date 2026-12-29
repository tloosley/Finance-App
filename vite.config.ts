import { execSync } from 'node:child_process';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

const commit = (() => {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return 'local';
  }
})();

export default defineConfig({
  // Project site: https://<user>.github.io/Finance-App/
  base: process.env.BASE_PATH ?? '/Finance-App/',
  define: { __BUILD__: JSON.stringify(process.env.BUILD_LABEL ?? commit) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['apple-touch-icon.png', 'favicon.svg'],
      manifest: {
        name: 'Trading Projections',
        short_name: 'Projections',
        description: 'Scenario projections for a Tesla and SpaceX portfolio. Data stays on your device.',
        lang: 'en-GB',
        display: 'standalone',
        background_color: '#eef2f1',
        theme_color: '#eef2f1',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.endsWith('/prices.json'),
            handler: 'NetworkFirst',
            options: { cacheName: 'trading-projections-prices', networkTimeoutSeconds: 5 },
          },
        ],
      },
    }),
  ],
  test: { environment: 'jsdom', include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'] },
});
