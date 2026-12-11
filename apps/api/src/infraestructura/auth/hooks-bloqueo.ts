// Hooks de Better Auth sobre `/sign-in/email` que aplican BR-61, BR-63 y BR-64 (docs/06 §2.5 y
// §2.6) y registran el inicio de sesión en la bitácora (BR-70).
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
import type { Bitacora, UnidadDeTrabajo } from '../../aplicacion/bitacora/puertos.js';
import { anotarUsuarioDelIntento, contextoAuditoriaActual } from './contexto-auditoria.js';
import { describirSinDatos } from './registro-sin-datos.js';

export const MENSAJE_FALLO_INICIO = 'Credenciales inválidas o cuenta bloqueada';

const RUTA = '/sign-in/email';

type Cuerpo = { email?: unknown; password?: unknown } | undefined;

export function crearHooksBloqueo(deps: {
  usuarios: RepositorioUsuarios;
  parametros: Parametros;
  reloj: Reloj;
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
}) {
  return {
    /**
     * Normaliza el correo (Better Auth lo pasa a minúsculas, pero no quita espacios) y reserva el
     * intento antes de que se verifique la contraseña: lo cuenta como fallido de forma atómica, o
     * lo rechaza si no hay perfil, si el usuario está inactivo o si la cuenta ya está bloqueada.
     * El bloqueo o el desbloqueo quedan en la bitácora con el contador; si el evento no se puede
     * registrar, el error sale (500) y el contador no cambia.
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

      const permitido = await reservarIntento(
        deps,
        email,
        contextoAuditoriaActual(),
        (usuarioId) => ctx.context.internalAdapter.deleteUserSessions(usuarioId),
        anotarUsuarioDelIntento,
      );
      if (!permitido) {
        // Mismo costo que una contraseña incorrecta (scrypt): el tiempo de respuesta no lo delata.
        const password = typeof cuerpo.password === 'string' ? cuerpo.password : '';
        await ctx.context.password.hash(password);
        throw new APIError('UNAUTHORIZED', { message: MENSAJE_FALLO_INICIO });
      }
      return { context: { body: { ...cuerpo, email, rememberMe: true } } };
    }),

    /**
     * Un acierto reinicia el contador y registra `sesion.iniciar` (y `usuario.desbloquear` si
     * levanta un bloqueo) en una transacción; un fallo ya se contó al reservar. Si la transacción
     * falla, se borra la sesión recién creada y el error sale: la respuesta es un 500 sin cookie.
     */
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== RUTA || isAPIError(ctx.context.returned)) return;
      const nueva = ctx.context.newSession;
      if (!nueva) throw new Error('Inicio de sesión correcto sin sesión nueva');
      const { id, userId, token } = nueva.session;
      const contexto = contextoAuditoriaActual();
      try {
        await registrarInicioCorrecto(deps, contexto, { id, usuarioId: userId });
      } catch (error) {
        await ctx.context.internalAdapter.deleteSession(token).catch((errorAlBorrar: unknown) => {
          // La cookie no llega al cliente: nadie tiene el token de esa sesión.
          console.error(
            `[${contexto.requestId}] No se pudo borrar la sesión sin registrar: ${describirSinDatos(errorAlBorrar)}`,
          );
        });
        throw error;
      }
    }),
  };
}
