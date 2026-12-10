import { respuestaErrorSchema, respuestaSesionSchema, type RespuestaSesion } from '@sgd/shared';

export type Perfil = RespuestaSesion['datos'];

const TIEMPO_MAXIMO_MS = 10_000;

// Mismo origen: el navegador envía la cookie de sesión y la cabecera `Origin` que exige el CSRF.
function pedir(ruta: string, cuerpo?: unknown): Promise<Response> {
  const signal = AbortSignal.timeout(TIEMPO_MAXIMO_MS);
  if (cuerpo === undefined) return fetch(ruta, { signal });
  return fetch(ruta, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
    signal,
  });
}

/** `null` si no hay sesión; lanza si no se pudo saber. */
export async function consultarSesion(): Promise<Perfil | null> {
  const respuesta = await pedir('/api/v1/sesion');
  if (respuesta.status === 401) return null;
  if (!respuesta.ok) throw new Error(`La consulta de la sesión respondió ${respuesta.status}`);
  return respuestaSesionSchema.parse(await respuesta.json()).datos;
}

const FALLO_AL_INICIAR = 'No se pudo iniciar sesión. Revise la conexión e inténtelo de nuevo.';
/** Rechazos cuyo mensaje es para la persona; cualquier otro fallo no es culpa de sus datos. */
const CODIGOS_CON_MENSAJE = new Set(['NO_AUTENTICADO', 'DEMASIADAS_SOLICITUDES']);

/** Lanza un `Error` con el mensaje que se le muestra a la persona. */
export async function iniciarSesion(credenciales: { email: string; password: string }) {
  let respuesta: Response;
  try {
    respuesta = await pedir('/api/auth/sign-in/email', credenciales);
  } catch (causa) {
    throw new Error(FALLO_AL_INICIAR, { cause: causa });
  }
  if (respuesta.ok) return;

  const cuerpo = respuestaErrorSchema.safeParse(await respuesta.json().catch(() => null));
  const error = cuerpo.data?.error;
  throw new Error(
    error && CODIGOS_CON_MENSAJE.has(error.codigo) ? error.mensaje : FALLO_AL_INICIAR,
  );
}

export async function cerrarSesion() {
  const respuesta = await pedir('/api/auth/sign-out', {});
  if (!respuesta.ok) throw new Error(`El cierre de sesión respondió ${respuesta.status}`);
}
