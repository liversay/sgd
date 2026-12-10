// Hooks de Better Auth sobre `/sign-in/email` que aplican BR-61 y BR-64 (docs/06 §2.5 y §2.6).
// Traducen entre Better Auth y los casos de uso; la política vive en la capa de aplicación.
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api';
import {
  normalizarEmail,
  registrarInicioCorrecto,
  reservarIntento,
} from '../../aplicacion/autenticacion/inicio-sesion.js';
import type {
  Parametros,
  Reloj,
  RepositorioUsuarios,
} from '../../aplicacion/autenticacion/puertos.js';

export const MENSAJE_FALLO_INICIO = 'Credenciales inválidas o cuenta bloqueada';

const RUTA = '/sign-in/email';

type Cuerpo = { email?: unknown; password?: unknown } | undefined;

export function crearHooksBloqueo(deps: {
  usuarios: RepositorioUsuarios;
  parametros: Parametros;
  reloj: Reloj;
}) {
  return {
    /**
     * Normaliza el correo (Better Auth lo pasa a minúsculas, pero no quita espacios) y reserva el
     * intento antes de que se verifique la contraseña: lo cuenta como fallido de forma atómica, o
     * lo rechaza si no hay perfil, si el usuario está inactivo o si la cuenta ya está bloqueada.
     * Si este intento es el que bloquea, revoca ya las sesiones abiertas (docs/06 §2.5): Better Auth
     * no ejecuta `after` si luego falla algo que no es un `APIError`, y la sesión de esta petición
     * todavía no existe, así que la de un quinto intento correcto se conserva.
     * Fija `rememberMe: true`: con `false`, Better Auth crearía una sesión de 24 horas, no de 8.
     */
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== RUTA) return;
      const cuerpo = ctx.body as Cuerpo;
      if (typeof cuerpo?.email !== 'string') return;
      const email = normalizarEmail(cuerpo.email);

      const permitido = await reservarIntento(deps, email, (usuarioId) =>
        ctx.context.internalAdapter.deleteUserSessions(usuarioId),
      );
      if (!permitido) {
        // Mismo costo que una contraseña incorrecta (scrypt): el tiempo de respuesta no lo delata.
        const password = typeof cuerpo.password === 'string' ? cuerpo.password : '';
        await ctx.context.password.hash(password);
        throw new APIError('UNAUTHORIZED', { message: MENSAJE_FALLO_INICIO });
      }
      return { context: { body: { ...cuerpo, email, rememberMe: true } } };
    }),

    /** Un acierto reinicia el contador; un fallo ya se contó al reservar. */
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== RUTA || isAPIError(ctx.context.returned)) return;
      const cuerpo = ctx.body as Cuerpo;
      if (typeof cuerpo?.email !== 'string') return;
      await registrarInicioCorrecto(deps, normalizarEmail(cuerpo.email));
    }),
  };
}
