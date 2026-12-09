import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { crearPool } from './conexion.js';

// Misma profundidad desde `src/` y desde `dist/`.
const carpetaMigraciones = fileURLToPath(new URL('../../../drizzle', import.meta.url));

export async function aplicarMigraciones(url: string): Promise<void> {
  // Sin límite de consulta: una migración puede tardar mucho más que una petición.
  const pool = crearPool(url);
  try {
    await migrate(drizzle(pool), { migrationsFolder: carpetaMigraciones });
  } finally {
    await pool.end();
  }
}
