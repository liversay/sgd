import { leerUrlMigraciones } from './infraestructura/config.js';
import { aplicarMigraciones } from './infraestructura/db/migrar.js';

try {
  await aplicarMigraciones(leerUrlMigraciones(process.env));
  console.log('Migraciones aplicadas.');
} catch (error) {
  console.error('No se pudieron aplicar las migraciones:', error);
  process.exitCode = 1;
}
