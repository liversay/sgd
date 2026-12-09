import type { RespuestaError } from '@sgd/shared';
import { Hono, type Context } from 'hono';
import type { Auth } from '../../infraestructura/auth/crear-auth.js';
import { MENSAJE_FALLO_INICIO } from '../../infraestructura/auth/hooks-bloqueo.js';

/**
 * Rutas de Better Auth (`/api/auth/*`, docs/05 §1.2). Sobre su respuesta:
 * - un inicio de sesión rechazado (400 o 401, sea cual sea la causa) se responde siempre igual,
 *   `401` con el mensaje genérico, para no revelar si el correo existe ni por qué falló (§2.6);
 * - el token de sesión no viaja en el cuerpo: solo en la cookie `HttpOnly` (docs/06 §2.5);
 * - una ruta que Better Auth no tiene (o que está desactivada) es el `404` de la API.
 */
export function crearRutasAuth(auth: Auth): Hono {
  const rutas = new Hono();

  rutas.on(['GET', 'POST'], '/*', async (c) => {
    const respuesta = await auth.handler(c.req.raw);

    if (respuesta.status === 404) return c.notFound();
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

function falloDeInicio(c: Context) {
  const cuerpo: RespuestaError = {
    error: { codigo: 'NO_AUTENTICADO', mensaje: MENSAJE_FALLO_INICIO, traceId: c.get('requestId') },
  };
  return c.json(cuerpo, 401);
}

/** Quita `token` del cuerpo (`sign-in` lo trae arriba; `get-session`, dentro de `session`). */
async function sinToken(respuesta: Response): Promise<Response> {
  const cuerpo: unknown = await respuesta.json();
  if (cuerpo && typeof cuerpo === 'object') {
    delete (cuerpo as { token?: unknown }).token;
    const sesion = (cuerpo as { session?: unknown }).session;
    if (sesion && typeof sesion === 'object') delete (sesion as { token?: unknown }).token;
  }
  const headers = new Headers(respuesta.headers);
  headers.delete('Content-Length');
  return new Response(JSON.stringify(cuerpo), { status: respuesta.status, headers });
}
