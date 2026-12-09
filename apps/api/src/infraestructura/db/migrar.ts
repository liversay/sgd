import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { crearConexion } from './conexion.js';

// Misma profundidad desde `src/` y desde `dist/`.
const carpetaMigraciones = fileURLToPath(new URL('../../../drizzle', import.meta.url));

export async function aplicarMigraciones(url: string): Promise<void> {
  const conexion = crearConexion(url);
  try {
    await migrate(conexion, { migrationsFolder: carpetaMigraciones });
  } finally {
    await conexion.$client.end();
  }
}
