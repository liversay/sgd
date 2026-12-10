import { estaBloqueada, trasFalloDeInicio, trasInicioCorrecto } from './politica-bloqueo.js';
import type { EstadoCuenta, Parametros, Reloj, RepositorioUsuarios } from './puertos.js';

type Dependencias = { usuarios: RepositorioUsuarios; parametros: Parametros; reloj: Reloj };

// Con N intentos simultáneos sobre la misma cuenta, cada uno pierde la comparación como mucho N - 1
// veces. El límite solo evita repetir sin fin si algo anda mal.
const MAX_REINTENTOS = 100;

/** El mismo correo se escribe de muchas formas: se compara siempre sin espacios y en minúsculas. */
export function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * BR-61 y BR-64: decide si se puede verificar la contraseña y, si se puede, cuenta el intento como
 * fallido **antes** de verificarla, de forma atómica. Así, con intentos en paralelo, como mucho
 * `maxIntentos` contraseñas se verifican antes del bloqueo; si la contraseña resulta correcta,
 * `registrarInicioCorrecto` reinicia el contador (también en el último intento permitido).
 *
 * `alBloquear` se llama si este intento es el que deja la cuenta bloqueada.
 *
 * Rechaza sin contar: usuario sin perfil, inactivo o con el bloqueo vigente. Un correo inexistente
 * sigue adelante: la autenticación lo rechaza con el mismo error genérico.
 */
export async function reservarIntento(
  deps: Dependencias,
  email: string,
  alBloquear?: () => void,
): Promise<boolean> {
  const cuenta = await deps.usuarios.buscarPorEmail(email);
  if (!cuenta) return true;
  if (!cuenta.perfil?.activo) return false;

  const params = {
    maxIntentos: await deps.parametros.loginMaxIntentos(),
    bloqueoMinutos: await deps.parametros.loginBloqueoMinutos(),
  };
  let permitido = false;
  let bloquea = false;
  await actualizarEstado(deps, cuenta.usuarioId, (estado) => {
    const ahora = deps.reloj.ahora();
    permitido = !estaBloqueada(estado, ahora);
    if (!permitido) return estado;
    const fallo = trasFalloDeInicio(estado, ahora, params);
    bloquea = fallo.seBloqueo;
    return fallo.estado;
  });
  if (permitido && bloquea) alBloquear?.();
  return permitido;
}

/** BR-64: un inicio de sesión correcto reinicia el contador. */
export async function registrarInicioCorrecto(deps: Dependencias, email: string): Promise<void> {
  const cuenta = await deps.usuarios.buscarPorEmail(email);
  if (!cuenta?.perfil) return;
  await actualizarEstado(deps, cuenta.usuarioId, () => trasInicioCorrecto());
}

/** BR-64: el id del usuario si su cuenta está bloqueada ahora; si no, `null`. */
export async function cuentaBloqueada(
  { usuarios, reloj }: Pick<Dependencias, 'usuarios' | 'reloj'>,
  email: string,
): Promise<string | null> {
  const cuenta = await usuarios.buscarPorEmail(email);
  if (!cuenta?.perfil) return null;
  return estaBloqueada(cuenta.perfil.estado, reloj.ahora()) ? cuenta.usuarioId : null;
}

/** Lee, aplica la política y guarda solo si nadie cambió el estado entretanto; si no, repite. */
async function actualizarEstado(
  { usuarios }: Dependencias,
  usuarioId: string,
  aplicar: (estado: EstadoCuenta) => EstadoCuenta,
): Promise<void> {
  for (let intento = 0; intento < MAX_REINTENTOS; intento++) {
    const anterior = await usuarios.leerEstado(usuarioId);
    if (!anterior) return;
    const nuevo = aplicar(anterior);
    if (sonIguales(anterior, nuevo)) return;
    if (await usuarios.guardarEstado(usuarioId, anterior, nuevo)) return;
  }
  throw new Error('No se pudo actualizar el contador de intentos fallidos');
}

function sonIguales(a: EstadoCuenta, b: EstadoCuenta): boolean {
  return (
    a.intentosFallidos === b.intentosFallidos &&
    a.bloqueadoHasta?.getTime() === b.bloqueadoHasta?.getTime()
  );
}
