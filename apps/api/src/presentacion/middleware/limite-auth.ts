import type { RespuestaError } from '@sgd/shared';
import type { MiddlewareHandler } from 'hono';

/**
 * El `429` de Better Auth trae `{ message }` y `X-Retry-After`; docs/05 §2 y docs/06 §8.4 piden
 * `DEMASIADAS_SOLICITUDES` con el formato de error y la cabecera estándar `Retry-After`.
 */
export function limiteAuth(): MiddlewareHandler {
  return async (c, next) => {
    await next();
    if (c.res.status !== 429) return;
    const segundos = c.res.headers.get('X-Retry-After') ?? '60';
    const cuerpo: RespuestaError = {
      error: {
        codigo: 'DEMASIADAS_SOLICITUDES',
        mensaje: 'Demasiados intentos. Espere un momento y vuelva a intentarlo.',
        traceId: c.get('requestId'),
      },
    };
    c.res = undefined;
    c.res = c.json(cuerpo, 429, { 'Retry-After': segundos });
  };
}
