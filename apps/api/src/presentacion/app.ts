import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import type { RespuestaError } from '@sgd/shared';
import { Hono } from 'hono';
import { requestId, type RequestIdVariables } from 'hono/request-id';
import { secureHeaders } from 'hono/secure-headers';
import type { VerificadorBaseDatos } from '../aplicacion/salud/verificador-base-datos.js';
import { crearRutasSalud } from './rutas/salud.js';

declare module 'hono' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface ContextVariableMap extends RequestIdVariables {}
}

export function crearApp({
  verificadorBd,
  tiempoMaximoSaludMs = 2000,
  dirEstaticos,
}: {
  verificadorBd: VerificadorBaseDatos;
  tiempoMaximoSaludMs?: number;
  dirEstaticos?: string;
}): Hono {
  const app = new Hono();

  // El identificador lo genera siempre el servidor (irá a la auditoría): con longitud máxima 0,
  // el middleware descarta cualquier X-Request-Id que envíe el cliente.
  app.use(requestId({ limitLength: 0 }));

  // Cabeceras de docs/06-seguridad-rbac.md §8.5.
  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
      xFrameOptions: 'DENY',
      referrerPolicy: 'strict-origin-when-cross-origin',
      permissionsPolicy: { camera: [], microphone: [], geolocation: [] },
      // Solo con HTTPS: lo agrega el middleware siguiente.
      strictTransportSecurity: false,
    }),
  );

  // En producción, el proxy inverso termina el TLS (docs/02-arquitectura.md).
  app.use(async (c, next) => {
    await next();
    const conHttps =
      new URL(c.req.url).protocol === 'https:' || c.req.header('X-Forwarded-Proto') === 'https';
    if (conHttps) c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  });

  app.use('/api/*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });

  app.route('/api/v1/salud', crearRutasSalud(verificadorBd, tiempoMaximoSaludMs));

  if (dirEstaticos) {
    // Leído al crear la app: si la carpeta está mal, la API no arranca.
    const indice = readFileSync(join(dirEstaticos, 'index.html'), 'utf8');
    app.all('/api/*', (c) => c.notFound());
    app.get('*', serveStatic({ root: dirEstaticos }));
    // Un asset que falta es un 404, no la página (el navegador la cargaría como script o estilo).
    app.get('/assets/*', (c) => c.notFound());
    // Cualquier otra ruta la resuelve la SPA en el navegador.
    app.get('*', (c) => c.html(indice));
  }

  app.notFound((c) => {
    const cuerpo: RespuestaError = {
      error: {
        codigo: 'NO_ENCONTRADO',
        mensaje: 'El recurso solicitado no existe.',
        traceId: c.get('requestId'),
      },
    };
    return c.json(cuerpo, 404);
  });

  app.onError((error, c) => {
    const traceId = c.get('requestId');
    console.error(`[${traceId}] Error no controlado`, error);
    const cuerpo: RespuestaError = {
      error: { codigo: 'ERROR_INTERNO', mensaje: 'Ocurrió un error inesperado.', traceId },
    };
    return c.json(cuerpo, 500);
  });

  return app;
}
