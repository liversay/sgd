import { estaBloqueada, trasFalloDeInicio, trasInicioCorrecto } from './politica-bloqueo.js';
import type { EstadoCuenta, Parametros, Reloj, RepositorioUsuarios } from './puertos.js';

type Dependencias = { usuarios: RepositorioUsuarios; parametros: Parametros; reloj: Reloj };

// Con N fallos simultáneos sobre la misma cuenta, cada uno pierde la comparación como mucho N - 1
// veces. El límite solo evita repetir sin fin si algo anda mal.
const MAX_REINTENTOS = 100;

/** El mismo correo se escribe de muchas formas: se compara siempre sin espacios y en minúsculas. */
export function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * BR-61 y BR-64: un usuario sin perfil, inactivo o con el bloqueo vigente no puede intentar
 * iniciar sesión. Un correo inexistente sí: la autenticación lo rechaza con el mismo error.
 */
export async function puedeIntentarInicio(
  { usuarios, reloj }: Pick<Dependencias, 'usuarios' | 'reloj'>,
  email: string,
): Promise<boolean> {
  const cuenta = await usuarios.buscarPorEmail(email);
  if (!cuenta) return true;
  const { perfil } = cuenta;
  return perfil !== null && perfil.activo && !estaBloqueada(perfil.estado, reloj.ahora());
}

/** BR-64: cuenta un fallo y bloquea al llegar al máximo de intentos (BR-90). */
export async function registrarFalloDeInicio(
  deps: Dependencias,
  email: string,
): Promise<{ seBloqueo: boolean }> {
  const params = {
    maxIntentos: await deps.parametros.loginMaxIntentos(),
    bloqueoMinutos: await deps.parametros.loginBloqueoMinutos(),
  };
  let seBloqueo = false;
  await actualizarEstado(deps, email, (estado) => {
    const resultado = trasFalloDeInicio(estado, deps.reloj.ahora(), params);
    seBloqueo = resultado.seBloqueo;
    return resultado.estado;
  });
  return { seBloqueo };
}

/** BR-64: un inicio de sesión correcto reinicia el contador. */
export async function registrarInicioCorrecto(deps: Dependencias, email: string): Promise<void> {
  await actualizarEstado(deps, email, () => trasInicioCorrecto());
}

/** Lee, aplica la política y guarda solo si nadie cambió el estado entretanto; si no, repite. */
async function actualizarEstado(
  { usuarios }: Dependencias,
  email: string,
  aplicar: (estado: EstadoCuenta) => EstadoCuenta,
): Promise<void> {
  const cuenta = await usuarios.buscarPorEmail(email);
  if (!cuenta?.perfil) return;

  for (let intento = 0; intento < MAX_REINTENTOS; intento++) {
    const anterior = await usuarios.leerEstado(cuenta.usuarioId);
    if (!anterior) return;
    const nuevo = aplicar(anterior);
    if (sonIguales(anterior, nuevo)) return;
    if (await usuarios.guardarEstado(cuenta.usuarioId, anterior, nuevo)) return;
  }
  throw new Error('No se pudo actualizar el contador de intentos fallidos');
}

function sonIguales(a: EstadoCuenta, b: EstadoCuenta): boolean {
  return (
    a.intentosFallidos === b.intentosFallidos &&
    a.bloqueadoHasta?.getTime() === b.bloqueadoHasta?.getTime()
  );
}
