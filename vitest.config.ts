import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// `COBERTURA=unit` (pnpm test:cov:unit) mide unit y web con umbrales por capa;
// `COBERTURA=total` (pnpm test:cov:total) mide todos los proyectos con un umbral global.
const modoCobertura = process.env.COBERTURA;

const umbrales =
  modoCobertura === 'unit'
    ? {
        'apps/api/src/dominio/**': { lines: 90, functions: 90, branches: 90, statements: 90 },
        'apps/api/src/aplicacion/**': { lines: 80, functions: 80, branches: 80, statements: 80 },
      }
    : { lines: 70, functions: 70, branches: 70, statements: 70 };

export default defineConfig({
  resolve: {
    // Las pruebas usan el código fuente de shared: no hace falta compilarlo antes.
    alias: {
      '@sgd/shared': fileURLToPath(new URL('./packages/shared/src/index.ts', import.meta.url)),
    },
  },
  test: {
    coverage: {
      provider: 'v8',
      include: ['apps/*/src/**', 'packages/*/src/**', 'scripts/**'],
      exclude: [
        '**/*.test.{ts,tsx}',
        '**/*.d.ts',
        '**/drizzle/**',
        '**/*.config.ts',
        'apps/api/src/main.ts',
        'apps/api/src/migrar.ts',
        'apps/web/src/main.tsx',
        'apps/web/src/components/ui/**',
        'scripts/*-cli.ts',
      ],
      thresholds: umbrales,
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: [
            'apps/api/src/**/*.test.ts',
            'packages/*/src/**/*.test.ts',
            'scripts/**/*.test.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['apps/api/test/integracion/**/*.int.test.ts'],
          globalSetup: ['apps/api/test/integracion/global-setup.ts'],
          testTimeout: 15_000,
          hookTimeout: 60_000,
        },
      },
      {
        extends: true,
        plugins: [react()],
        resolve: { alias: { '@': fileURLToPath(new URL('./apps/web/src', import.meta.url)) } },
        test: {
          name: 'web',
          include: ['apps/web/src/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          setupFiles: ['apps/web/test/setup.ts'],
        },
      },
    ],
  },
});
