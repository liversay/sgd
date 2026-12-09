import { defineConfig } from 'drizzle-kit';

// Solo para generar migraciones (`pnpm --filter @sgd/api exec drizzle-kit generate`).
// Las migraciones las aplica `dist/migrar.js`, no drizzle-kit.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/infraestructura/db/esquema.ts',
  out: './drizzle',
});
