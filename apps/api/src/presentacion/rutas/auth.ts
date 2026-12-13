import { Hono, type Context } from 'hono';
import {
  registrarCierreSesion,
  type DependenciasCierre,
} from '../../aplicacion/autenticacion/cierre-sesion.js';
import { normalizarIp, type ContextoAuditoria } from '../../dominio/bitacora/evento.js';
import {
  conContextoAuditoria,
  type IntentoDeInicio,
} from '../../infraestructura/auth/contexto-auditoria.js';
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
 * - los hooks reciben el contexto de auditoría (IP, `User-Agent`, `X-Request-Id`) de la petición;
 * - el cierre de sesión que borra la sesión queda en la bitácora (BR-70);
 * - cada inicio de sesión rechazado deja una línea en el log, sin correo ni contraseña (§2.6).
 *   Se escribe aquí porque los hooks `after` no corren si rechaza el `before`.
 */
export function crearRutasAuth(auth: Auth, auditoria: DependenciasCierre): Hono {
  const rutas = new Hono();

  rutas.on(['GET', 'POST'], '/*', async (c) => {
    if (!RUTAS_PERMITIDAS.has(`${c.req.method} ${c.req.path}`)) return c.notFound();
    const contexto = contextoDe(c);
    const intento: IntentoDeInicio = { usuarioId: null };
    // Antes de cerrar: después ya no se sabe de quién era la sesión.
    const sesion = c.req.path === '/api/auth/sign-out' ? await leerSesion(auth, c, contexto) : null;
    let respuesta: Response;
    try {
      respuesta = await conContextoAuditoria(contexto, () => auth.handler(c.req.raw), intento);
      if (sesion) await anotarCierre(auth, auditoria, contexto, sesion);
    } catch (error) {
      return errorInterno(c, ORIGEN_DEL_ERROR, describirSinDatos(error));
    }

    if (respuesta.status === 404) return c.notFound();
    if (respuesta.status >= 500) {
      return errorInterno(c, ORIGEN_DEL_ERROR, `respuesta ${respuesta.status}`);
    }
    if (c.req.path === '/api/auth/sign-in/email' && [400, 401].includes(respuesta.status)) {
      return falloDeInicio(c, contexto, intento);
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

/**
 * La sesión que se va a cerrar, o `null` si no hay. Si no se puede leer, el cierre sigue adelante
 * sin evento: nadie debe quedarse sin poder salir.
 */
async function leerSesion(auth: Auth, c: Context, contexto: ContextoAuditoria) {
  try {
    return await auth.api.getSession({
      headers: c.req.raw.headers,
      query: { disableRefresh: true },
    });
  } catch (error) {
    registrarFalloDeCierre(contexto, error);
    return null;
  }
}

/** Registra el cierre si la sesión desapareció; un fallo no cambia la respuesta (la deja cerrada). */
async function anotarCierre(
  auth: Auth,
  auditoria: DependenciasCierre,
  contexto: ContextoAuditoria,
  { session }: { session: { id: string; userId: string; token: string } },
) {
  try {
    const { internalAdapter } = await auth.$context;
    await registrarCierreSesion(
      auditoria,
      contexto,
      { id: session.id, usuarioId: session.userId },
      async () => (await internalAdapter.findSession(session.token)) !== null,
    );
  } catch (error) {
    registrarFalloDeCierre(contexto, error);
  }
}

function registrarFalloDeCierre({ requestId }: ContextoAuditoria, error: unknown) {
  console.error(
    `[${requestId}] No se pudo registrar el cierre de sesión: ${describirSinDatos(error)}`,
  );
}

/** La IP es la que fijó el middleware `ipCliente`; se normaliza al registrar. */
function contextoDe(c: Context): ContextoAuditoria {
  return {
    ip: c.req.header(CABECERA_IP_CLIENTE) ?? null,
    userAgent: c.req.header('User-Agent') ?? null,
    requestId: c.get('requestId'),
  };
}

/** El `429` del límite y el `403` de origen no llegan aquí: no cuentan como intentos. */
function falloDeInicio(c: Context, { ip }: ContextoAuditoria, { usuarioId }: IntentoDeInicio) {
  // La IP se normaliza: con un proxy, el texto de X-Forwarded-For podría falsear la línea.
  console.warn(
    `[${c.get('requestId')}] Inicio de sesión rechazado: ip=${normalizarIp(ip) ?? 'desconocida'} usuario=${usuarioId ?? 'desconocido'}`,
  );
  return responderError(c, 401, 'NO_AUTENTICADO', MENSAJE_FALLO_INICIO);
}

async function sinToken(respuesta: Response): Promise<Response> {
  const cuerpo = quitarTokens(await respuesta.json());
  const headers = new Headers(respuesta.headers);
  headers.delete('Content-Length');
  return new Response(JSON.stringify(cuerpo), { status: respuesta.status, headers });
}
