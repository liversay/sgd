import type { RespuestaError } from '@sgd/shared';
import { Hono, type Context } from 'hono';
import type { Auth } from '../../infraestructura/auth/crear-auth.js';
import { MENSAJE_FALLO_INICIO } from '../../infraestructura/auth/hooks-bloqueo.js';
import { describirSinDatos } from '../../infraestructura/auth/registro-sin-datos.js';

/** Las únicas rutas de Better Auth que usa la SPA (docs/05 §1.2); el resto responde 404. */
const RUTAS_PERMITIDAS = new Set([
  'POST /api/auth/sign-in/email',
  'POST /api/auth/sign-out',
  'GET /api/auth/get-session',
]);

/**
 * Rutas de Better Auth (`/api/auth/*`, docs/05 §1.2). Sobre su respuesta:
 * - solo se atienden las rutas permitidas; cualquier otra es el `404` de la API;
 * - un inicio de sesión rechazado (400 o 401, sea cual sea la causa) se responde siempre igual,
 *   `401` con el mensaje genérico, para no revelar si el correo existe ni por qué falló (§2.6);
 * - un error interno de Better Auth (5xx) es el `500 ERROR_INTERNO` de docs/05 §2;
 * - el token de sesión no viaja en el cuerpo: solo en la cookie `HttpOnly` (docs/06 §2.5).
 */
export function crearRutasAuth(auth: Auth): Hono {
  const rutas = new Hono();

  rutas.on(['GET', 'POST'], '/*', async (c) => {
    if (!RUTAS_PERMITIDAS.has(`${c.req.method} ${c.req.path}`)) return c.notFound();
    let respuesta: Response;
    try {
      respuesta = await auth.handler(c.req.raw);
    } catch (error) {
      return errorInterno(c, describirSinDatos(error));
    }

    if (respuesta.status === 404) return c.notFound();
    if (respuesta.status >= 500) return errorInterno(c, `respuesta ${respuesta.status}`);
    if (c.req.path === '/api/auth/sign-in/email' && [400, 401].includes(respuesta.status)) {
      return falloDeInicio(c);
    }
    if (respuesta.ok && respuesta.headers.get('Content-Type')?.includes('application/json')) {
      return sinToken(respuesta);
    }
    return respuesta;
  });

  return rutas;
}

/** Copia de `valor` sin ninguna propiedad `token`, en cualquier nivel (también en arreglos). */
export function quitarTokens(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(quitarTokens);
  if (valor === null || typeof valor !== 'object') return valor;
  return Object.fromEntries(
    Object.entries(valor)
      .filter(([clave]) => clave !== 'token')
      .map(([clave, interno]) => [clave, quitarTokens(interno)]),
  );
}

function falloDeInicio(c: Context) {
  const cuerpo: RespuestaError = {
    error: { codigo: 'NO_AUTENTICADO', mensaje: MENSAJE_FALLO_INICIO, traceId: c.get('requestId') },
  };
  return c.json(cuerpo, 401);
}

/** El detalle va al log sin datos (correo, token); la respuesta, sin detalles. */
function errorInterno(c: Context, detalle: string) {
  const traceId = c.get('requestId');
  console.error(`[${traceId}] Error de Better Auth en ${c.req.method} ${c.req.path}: ${detalle}`);
  const cuerpo: RespuestaError = {
    error: { codigo: 'ERROR_INTERNO', mensaje: 'Ocurrió un error inesperado.', traceId },
  };
  return c.json(cuerpo, 500);
}

async function sinToken(respuesta: Response): Promise<Response> {
  const cuerpo = quitarTokens(await respuesta.json());
  const headers = new Headers(respuesta.headers);
  headers.delete('Content-Length');
  return new Response(JSON.stringify(cuerpo), { status: respuesta.status, headers });
}
