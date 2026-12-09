import { serve } from '@hono/node-server';
import { leerConfig } from './infraestructura/config.js';
import { crearConexion } from './infraestructura/db/conexion.js';
import { VerificadorBaseDatosPg } from './infraestructura/db/verificador-base-datos-pg.js';
import { crearApp } from './presentacion/app.js';

try {
  const { puerto, databaseUrl } = leerConfig(process.env);
  const conexion = crearConexion(databaseUrl);
  const verificadorBd = new VerificadorBaseDatosPg(conexion);
  // No se atienden peticiones si al arrancar no hay base de datos.
  await verificadorBd.verificar().catch(async (error: unknown) => {
    await conexion.$client.end();
    throw error;
  });
  serve({ fetch: crearApp({ verificadorBd }).fetch, port: puerto }, ({ port }) =>
    console.log(`API escuchando en el puerto ${port}.`),
  );
} catch (error) {
  console.error('No se pudo iniciar la API:', error);
  process.exitCode = 1;
}
