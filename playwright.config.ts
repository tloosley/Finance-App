import { defineConfig, devices } from '@playwright/test';

const phone = { ...devices['iPhone SE (3rd gen)'], browserName: 'chromium' as const, locale: 'en-GB' };

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4174/Finance-App/' },
  projects: [
    { name: 'phone-light', use: { ...phone, colorScheme: 'light' } },
    { name: 'phone-dark', use: { ...phone, colorScheme: 'dark' }, testMatch: /pages/ },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], locale: 'en-GB' }, testMatch: /pages/ },
  ],
  webServer: { command: 'npx vite preview --port 4174 --strictPort', url: 'http://localhost:4174/Finance-App/', reuseExistingServer: !process.env.CI },
});
