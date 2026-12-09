// Hooks de Better Auth sobre `/sign-in/email` que aplican BR-61 y BR-64 (docs/06 §2.6). Traducen
// entre Better Auth y los casos de uso; la política vive en la capa de aplicación.
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api';
import {
  normalizarEmail,
  puedeIntentarInicio,
  registrarFalloDeInicio,
  registrarInicioCorrecto,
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
     * Normaliza el correo para todo lo que sigue (Better Auth lo pasa a minúsculas, pero no quita
     * espacios) y rechaza, sin comprobar la contraseña, a quien no puede entrar: sin perfil,
     * inactivo o bloqueado. Así no se crea sesión en esos casos.
     */
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== RUTA) return;
      const cuerpo = ctx.body as Cuerpo;
      if (typeof cuerpo?.email !== 'string') return;
      const email = normalizarEmail(cuerpo.email);

      if (!(await puedeIntentarInicio(deps, email))) {
        // Mismo costo que una contraseña incorrecta (scrypt): el tiempo de respuesta no lo delata.
        const password = typeof cuerpo.password === 'string' ? cuerpo.password : '';
        await ctx.context.password.hash(password);
        throw new APIError('UNAUTHORIZED', { message: MENSAJE_FALLO_INICIO });
      }
      return { context: { body: { ...cuerpo, email } } };
    }),

    /** Cuenta el fallo o reinicia el contador. También corre cuando el inicio de sesión falla. */
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== RUTA) return;
      const cuerpo = ctx.body as Cuerpo;
      if (typeof cuerpo?.email !== 'string') return;
      const email = normalizarEmail(cuerpo.email);

      if (isAPIError(ctx.context.returned)) await registrarFalloDeInicio(deps, email);
      else await registrarInicioCorrecto(deps, email);
    }),
  };
}
