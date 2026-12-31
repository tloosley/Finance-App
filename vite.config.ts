import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

/** Shown in the app as v.major.minor. Raised in every pull request. */
const [major, minor] = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version.split('.');

export default defineConfig({
  // Project site: https://<user>.github.io/Finance-App/
  base: process.env.BASE_PATH ?? '/Finance-App/',
  define: { __VERSION__: JSON.stringify(`v.${major}.${minor}`) },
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
