import type { MiddlewareHandler } from 'hono';
import { responderError } from '../errores.js';

const METODOS_SIN_CAMBIOS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF (docs/05 §1.3): todo método que cambia estado debe venir de un origen de confianza, según
 * `Origin` o, si no está, `Referer`, sin importar el tipo de contenido (el `csrf()` de Hono solo
 * revisa formularios). En `/api/auth/*` corta antes de Better Auth, que si no contaría el intento y
 * respondería distinto a una cuenta bloqueada.
 */
export function csrf(origenesConfiables: string[]): MiddlewareHandler {
  const confiables = new Set(origenesConfiables);
  return async (c, next) => {
    if (METODOS_SIN_CAMBIOS.has(c.req.method)) return next();
    const origen = c.req.header('Origin') ?? origenDe(c.req.header('Referer'));
    if (!origen || !confiables.has(origen)) {
      const mensaje = 'La solicitud no viene de un origen de confianza.';
      return responderError(c, 403, 'CSRF_INVALIDO', mensaje);
    }
    await next();
  };
}

function origenDe(url: string | undefined): string | undefined {
  return url && URL.canParse(url) ? new URL(url).origin : undefined;
}
