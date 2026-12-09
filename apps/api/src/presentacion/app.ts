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
}: {
  verificadorBd: VerificadorBaseDatos;
  tiempoMaximoSaludMs?: number;
}): Hono {
  const app = new Hono();

  app.use(requestId());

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

  return app;
}
