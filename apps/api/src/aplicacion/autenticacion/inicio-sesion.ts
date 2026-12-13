import type {
  Bitacora,
  ContextoAuditoria,
  EventoNuevo,
  Transaccion,
  UnidadDeTrabajo,
} from '../bitacora/puertos.js';
import { estaBloqueada, trasFalloDeInicio, trasInicioCorrecto } from './politica-bloqueo.js';
import type { EstadoCuenta, Parametros, Reloj, RepositorioUsuarios } from './puertos.js';

export type Dependencias = {
  usuarios: RepositorioUsuarios;
  parametros: Parametros;
  reloj: Reloj;
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
};

type Cambio = { anterior: EstadoCuenta; nuevo: EstadoCuenta };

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
 * BR-63 y BR-70: si el intento bloquea la cuenta, o es el primero tras vencer un bloqueo, el evento
 * (`usuario.bloquear` o `usuario.desbloquear`, del sistema) se registra en la misma transacción que
 * el contador: si no se puede registrar, el contador no cambia y el error se propaga.
 *
 * `alBloquear` se llama (y se espera) con el id del usuario si este intento es el que deja la cuenta
 * bloqueada, después de confirmar la transacción y antes de que se verifique la contraseña.
 *
 * `alIdentificar` recibe el id de la cuenta del correo, si existe, aunque el intento se rechace:
 * es para el log de intentos fallidos.
 *
 * Rechaza sin contar: usuario sin perfil, inactivo o con el bloqueo vigente. Un correo inexistente
 * sigue adelante: la autenticación lo rechaza con el mismo error genérico.
 */
export async function reservarIntento(
  deps: Dependencias,
  email: string,
  contexto: ContextoAuditoria,
  alBloquear?: (usuarioId: string) => Promise<void> | void,
  alIdentificar?: (usuarioId: string) => void,
): Promise<boolean> {
  const cuenta = await deps.usuarios.buscarPorEmail(email);
  if (!cuenta) return true;
  alIdentificar?.(cuenta.usuarioId);
  if (!cuenta.perfil?.activo) return false;
  const { usuarioId } = cuenta;

  const params = {
    maxIntentos: await deps.parametros.loginMaxIntentos(),
    bloqueoMinutos: await deps.parametros.loginBloqueoMinutos(),
  };
  const { permitido, bloquea } = await deps.unidadDeTrabajo.ejecutar(async (tx) => {
    let permitido = false;
    let bloquea = false;
    const cambio = await actualizarEstado(deps, tx, usuarioId, (estado) => {
      const ahora = deps.reloj.ahora();
      permitido = !estaBloqueada(estado, ahora);
      if (!permitido) return estado;
      const fallo = trasFalloDeInicio(estado, ahora, params);
      bloquea = fallo.seBloqueo;
      return fallo.estado;
    });
    if (cambio) await registrarEventos(deps, tx, contexto, eventosDeBloqueo(usuarioId, cambio));
    return { permitido, bloquea };
  });
  // Fuera de la transacción: revocar sesiones usa otra conexión del pool.
  if (permitido && bloquea) await alBloquear?.(usuarioId);
  return permitido;
}

/**
 * BR-64 y BR-70: tras un inicio de sesión correcto, en **una sola transacción**: reinicia el
 * contador, registra `usuario.desbloquear` si la cuenta tenía un bloqueo (aunque lo haya fijado
 * otro intento en paralelo) y registra `sesion.iniciar` con el usuario como actor. Si algo falla,
 * no queda nada y el error se propaga: quien llama debe anular la sesión.
 */
export async function registrarInicioCorrecto(
  deps: Dependencias,
  contexto: ContextoAuditoria,
  sesion: { id: string; usuarioId: string },
): Promise<void> {
  await deps.unidadDeTrabajo.ejecutar(async (tx) => {
    const cambio = await actualizarEstado(deps, tx, sesion.usuarioId, () => trasInicioCorrecto());
    const eventos = cambio ? eventosDeBloqueo(sesion.usuarioId, cambio) : [];
    eventos.push({
      usuarioId: sesion.usuarioId,
      accion: 'sesion.iniciar',
      entidad: 'session',
      entidadId: sesion.id,
    });
    await registrarEventos(deps, tx, contexto, eventos);
  });
}

/**
 * BR-64: reinicia el contador dentro de `tx` (p. ej. al cambiar la contraseña con la actual
 * correcta) y registra el desbloqueo si había un bloqueo. Los eventos propios van después.
 */
export async function reiniciarIntentos(
  deps: Dependencias,
  tx: Transaccion,
  usuarioId: string,
  contexto: ContextoAuditoria,
): Promise<void> {
  const cambio = await actualizarEstado(deps, tx, usuarioId, () => trasInicioCorrecto());
  if (cambio) await registrarEventos(deps, tx, contexto, eventosDeBloqueo(usuarioId, cambio));
}

/**
 * Lee, aplica la política y guarda solo si nadie cambió el estado entretanto; si no, repite dentro
 * de la misma transacción (READ COMMITTED: la nueva lectura ve el cambio ajeno ya confirmado).
 * Devuelve el cambio guardado, o `null` si no hubo cambio o el usuario no tiene perfil.
 */
async function actualizarEstado(
  { usuarios }: Dependencias,
  tx: Transaccion,
  usuarioId: string,
  aplicar: (estado: EstadoCuenta) => EstadoCuenta,
): Promise<Cambio | null> {
  for (let intento = 0; intento < MAX_REINTENTOS; intento++) {
    const anterior = await usuarios.leerEstado(tx, usuarioId);
    if (!anterior) return null;
    const nuevo = aplicar(anterior);
    if (sonIguales(anterior, nuevo)) return null;
    if (await usuarios.guardarEstado(tx, usuarioId, anterior, nuevo)) return { anterior, nuevo };
  }
  throw new Error('No se pudo actualizar el contador de intentos fallidos');
}

/**
 * BR-63: un bloqueo que deja de valer (vencido, levantado por un acierto o reemplazado) es un
 * `usuario.desbloquear`; uno nuevo, un `usuario.bloquear`. Ambos del sistema (`usuario_id` nulo).
 */
function eventosDeBloqueo(usuarioId: string, { anterior, nuevo }: Cambio): EventoNuevo[] {
  const evento = (accion: string): EventoNuevo => ({
    usuarioId: null,
    accion,
    entidad: 'usuario',
    entidadId: usuarioId,
    antes: comoJson(anterior),
    despues: comoJson(nuevo),
  });
  const eventos: EventoNuevo[] = [];
  if (anterior.bloqueadoHasta?.getTime() === nuevo.bloqueadoHasta?.getTime()) return eventos;
  if (anterior.bloqueadoHasta !== null) eventos.push(evento('usuario.desbloquear'));
  if (nuevo.bloqueadoHasta !== null) eventos.push(evento('usuario.bloquear'));
  return eventos;
}

/** Los eventos van al final de la transacción: el candado de la bitácora dura hasta el COMMIT. */
async function registrarEventos(
  { bitacora }: Dependencias,
  tx: Transaccion,
  contexto: ContextoAuditoria,
  eventos: EventoNuevo[],
): Promise<void> {
  for (const evento of eventos) await bitacora.registrar(tx, evento, contexto);
}

function comoJson(estado: EstadoCuenta) {
  return {
    intentos_fallidos: estado.intentosFallidos,
    bloqueado_hasta: estado.bloqueadoHasta?.toISOString() ?? null,
  };
}

function sonIguales(a: EstadoCuenta, b: EstadoCuenta): boolean {
  return (
    a.intentosFallidos === b.intentosFallidos &&
    a.bloqueadoHasta?.getTime() === b.bloqueadoHasta?.getTime()
  );
}
