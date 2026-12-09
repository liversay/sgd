import { defineConfig, devices } from '@playwright/test';

// Las pruebas van contra el Compose ya levantado (docs/10-estrategia-de-pruebas.md §6).
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  // docs/10 §8.2: un reintento solo en CI; lo que pasa en el reintento se reporta como inestable.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${process.env.PORT || 3000}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
