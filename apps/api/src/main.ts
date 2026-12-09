import { serve } from '@hono/node-server';
import { leerConfig } from './infraestructura/config.js';
import { crearConexion } from './infraestructura/db/conexion.js';
import { VerificadorBaseDatosPg } from './infraestructura/db/verificador-base-datos-pg.js';
import { crearApp } from './presentacion/app.js';

try {
  const { puerto, databaseUrl, dirEstaticos } = leerConfig(process.env);
  const conexion = crearConexion(databaseUrl);
  const verificadorBd = new VerificadorBaseDatosPg(conexion);
  const app = crearApp({ verificadorBd, dirEstaticos });
  // No se atienden peticiones si al arrancar no hay base de datos.
  await verificadorBd.verificar().catch(async (error: unknown) => {
    await conexion.$client.end();
    throw error;
  });
  const servidor = serve({ fetch: app.fetch, port: puerto }, ({ port }) =>
    console.log(`API escuchando en el puerto ${port}.`),
  );

  // En el contenedor, node es el PID 1: sin manejador ignora la señal y Docker lo mata a los 10 s.
  const detener = () => {
    servidor.close(() => {
      void conexion.$client.end().then(() => console.log('API detenida.'));
    });
    // `close` espera a las peticiones en curso; un cliente que no termina la suya no la retiene.
    setTimeout(() => {
      if ('closeAllConnections' in servidor) servidor.closeAllConnections();
    }, 5000).unref();
  };
  process.once('SIGTERM', detener);
  process.once('SIGINT', detener);
} catch (error) {
  console.error('No se pudo iniciar la API:', error);
  process.exitCode = 1;
}
