import { Hono, type Context } from 'hono';
import { conContextoAuditoria } from '../../infraestructura/auth/contexto-auditoria.js';
import { CABECERA_IP_CLIENTE, type Auth } from '../../infraestructura/auth/crear-auth.js';
import { MENSAJE_FALLO_INICIO } from '../../infraestructura/auth/hooks-bloqueo.js';
import { describirSinDatos } from '../../infraestructura/auth/registro-sin-datos.js';
import { errorInterno, responderError } from '../errores.js';

/** Las únicas rutas de Better Auth que usa la SPA (docs/05 §1.2); el resto responde 404. */
const RUTAS_PERMITIDAS = new Set([
  'POST /api/auth/sign-in/email',
  'POST /api/auth/sign-out',
  'GET /api/auth/get-session',
]);

const ORIGEN_DEL_ERROR = 'Error de Better Auth';

/**
 * Rutas de Better Auth (`/api/auth/*`, docs/05 §1.2). Sobre su respuesta:
 * - solo se atienden las rutas permitidas; cualquier otra es el `404` de la API;
 * - un inicio de sesión rechazado (400 o 401, sea cual sea la causa) se responde siempre igual,
 *   `401` con el mensaje genérico, para no revelar si el correo existe ni por qué falló (§2.6);
 * - un error interno de Better Auth (5xx) es el `500 ERROR_INTERNO` de docs/05 §2;
 * - el token de sesión no viaja en el cuerpo: solo en la cookie `HttpOnly` (docs/06 §2.5);
 * - los hooks reciben el contexto de auditoría (IP, `User-Agent`, `X-Request-Id`) de la petición.
 */
export function crearRutasAuth(auth: Auth): Hono {
  const rutas = new Hono();

  rutas.on(['GET', 'POST'], '/*', async (c) => {
    if (!RUTAS_PERMITIDAS.has(`${c.req.method} ${c.req.path}`)) return c.notFound();
    let respuesta: Response;
    try {
      respuesta = await conContextoAuditoria(contextoDe(c), () => auth.handler(c.req.raw));
    } catch (error) {
      return errorInterno(c, ORIGEN_DEL_ERROR, describirSinDatos(error));
    }

    if (respuesta.status === 404) return c.notFound();
    if (respuesta.status >= 500) {
      return errorInterno(c, ORIGEN_DEL_ERROR, `respuesta ${respuesta.status}`);
    }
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

/** La IP es la que fijó el middleware `ipCliente`; se normaliza al registrar. */
function contextoDe(c: Context) {
  return {
    ip: c.req.header(CABECERA_IP_CLIENTE) ?? null,
    userAgent: c.req.header('User-Agent') ?? null,
    requestId: c.get('requestId'),
  };
}

function falloDeInicio(c: Context) {
  return responderError(c, 401, 'NO_AUTENTICADO', MENSAJE_FALLO_INICIO);
}

async function sinToken(respuesta: Response): Promise<Response> {
  const cuerpo = quitarTokens(await respuesta.json());
  const headers = new Headers(respuesta.headers);
  headers.delete('Content-Length');
  return new Response(JSON.stringify(cuerpo), { status: respuesta.status, headers });
}
