import type { MiddlewareHandler } from 'hono';
import { obtenerPerfilActivo } from '../../aplicacion/autenticacion/perfil.js';
import type { RepositorioPerfiles } from '../../aplicacion/autenticacion/puertos.js';
import type { Auth } from '../../infraestructura/auth/crear-auth.js';
import { describirSinDatos } from '../../infraestructura/auth/registro-sin-datos.js';
import '../contexto-usuario.js';
import { errorInterno, responderError } from '../errores.js';

/**
 * Exige sesión (docs/05 §1.2). Se consulta en la base en cada petición, sin caché de cookie, y el
 * usuario debe tener perfil activo (BR-61): si no, `401 NO_AUTENTICADO`.
 */
export function sesion({
  auth,
  perfiles,
}: {
  auth: Auth;
  perfiles: RepositorioPerfiles;
}): MiddlewareHandler {
  return async (c, next) => {
    let perfil;
    let cookies;
    try {
      const { headers, response } = await auth.api.getSession({
        headers: c.req.raw.headers,
        returnHeaders: true,
      });
      cookies = headers.getSetCookie();
      perfil = response && (await obtenerPerfilActivo(perfiles, response.user.id));
    } catch (error) {
      // `app.onError` escribiría el error completo, con la consulta y el token.
      return errorInterno(c, 'Error al consultar la sesión', describirSinDatos(error));
    }
    if (!perfil) {
      return responderError(c, 401, 'NO_AUTENTICADO', 'Debe iniciar sesión para continuar.');
    }

    c.set('usuario', { usuarioId: perfil.id });
    c.set('perfil', perfil);
    await next();
    // Al renovar la sesión, Better Auth renueva la cookie: sin reenviarla vencería a las 8 horas.
    for (const cookie of cookies) c.header('Set-Cookie', cookie, { append: true });
  };
}
