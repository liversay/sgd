import { AsyncLocalStorage } from 'node:async_hooks';
import type { ContextoAuditoria } from '../../aplicacion/bitacora/puertos.js';

/** Lo que los hooks averiguan de un inicio de sesión y la presentación necesita para su log. */
export type IntentoDeInicio = { usuarioId: string | null };

// Better Auth solo recibe la petición (`auth.handler(request)`): no hay dónde pasarle datos propios.
// La presentación arma el contexto de auditoría y lo deja aquí mientras atiende la petición; los
// hooks lo leen. Así la IP y el `X-Request-Id` no viajan en cabeceras que el cliente podría escribir.
const almacen = new AsyncLocalStorage<{
  contexto: ContextoAuditoria;
  intento: IntentoDeInicio;
}>();

const SIN_CONTEXTO: ContextoAuditoria = { ip: null, userAgent: null, requestId: null };

/** Ejecuta `trabajo` con `contexto` como contexto de auditoría de todo lo que llame. */
export function conContextoAuditoria<T>(
  contexto: ContextoAuditoria,
  trabajo: () => T,
  intento: IntentoDeInicio = { usuarioId: null },
): T {
  return almacen.run({ contexto, intento }, trabajo);
}

/** Anota de qué cuenta es el inicio de sesión en curso; sin petición, no hace nada. */
export function anotarUsuarioDelIntento(usuarioId: string): void {
  const actual = almacen.getStore();
  if (actual) actual.intento.usuarioId = usuarioId;
}

/** Contexto de la petición en curso; sin petición (p. ej. `auth.api` directo), todo nulo. */
export function contextoAuditoriaActual(): ContextoAuditoria {
  return almacen.getStore()?.contexto ?? SIN_CONTEXTO;
}
