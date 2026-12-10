// Hooks de Better Auth sobre `/sign-in/email` que aplican BR-61 y BR-64 (docs/06 §2.5 y §2.6).
// Traducen entre Better Auth y los casos de uso; la política vive en la capa de aplicación.
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api';
import {
  cuentaBloqueada,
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
  // Peticiones cuyo intento dejó la cuenta bloqueada: la clave es la misma en `before` y `after`.
  const bloquean = new WeakSet<Request>();
  return {
    /**
     * Normaliza el correo (Better Auth lo pasa a minúsculas, pero no quita espacios) y reserva el
     * intento antes de que se verifique la contraseña: lo cuenta como fallido de forma atómica, o
     * lo rechaza si no hay perfil, si el usuario está inactivo o si la cuenta ya está bloqueada.
     * Fija `rememberMe: true`: con `false`, Better Auth crearía una sesión de 24 horas, no de 8.
     */
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== RUTA) return;
      const cuerpo = ctx.body as Cuerpo;
      if (typeof cuerpo?.email !== 'string') return;
      const email = normalizarEmail(cuerpo.email);

      const permitido = await reservarIntento(deps, email, () => {
        if (ctx.request) bloquean.add(ctx.request);
      });
      if (!permitido) {
        // Mismo costo que una contraseña incorrecta (scrypt): el tiempo de respuesta no lo delata.
        const password = typeof cuerpo.password === 'string' ? cuerpo.password : '';
        await ctx.context.password.hash(password);
        throw new APIError('UNAUTHORIZED', { message: MENSAJE_FALLO_INICIO });
      }
      return { context: { body: { ...cuerpo, email, rememberMe: true } } };
    }),

    /**
     * Un acierto reinicia el contador. Un fallo ya se contó al reservar; si con él la cuenta quedó
     * bloqueada, se revocan sus sesiones abiertas (docs/06 §2.5). Solo lo hace el intento que
     * bloqueó: otro fallo que termine tarde vería el bloqueo provisional de un quinto intento
     * correcto y borraría su sesión.
     */
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== RUTA) return;
      const cuerpo = ctx.body as Cuerpo;
      if (typeof cuerpo?.email !== 'string') return;
      const email = normalizarEmail(cuerpo.email);

      if (!isAPIError(ctx.context.returned)) {
        await registrarInicioCorrecto(deps, email);
        return;
      }
      if (!ctx.request || !bloquean.has(ctx.request)) return;
      const bloqueada = await cuentaBloqueada(deps, email);
      if (bloqueada) await ctx.context.internalAdapter.deleteUserSessions(bloqueada);
    }),
  };
}
