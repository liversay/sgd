import { defineConfig, devices } from '@playwright/test';

// Las pruebas van contra el Compose ya levantado (docs/10-estrategia-de-pruebas.md §6).
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${process.env.PORT || 3000}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
