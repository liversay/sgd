import { AsyncLocalStorage } from 'node:async_hooks';
import type { ContextoAuditoria } from '../../aplicacion/bitacora/puertos.js';

// Better Auth solo recibe la petición (`auth.handler(request)`): no hay dónde pasarle datos propios.
// La presentación arma el contexto de auditoría y lo deja aquí mientras atiende la petición; los
// hooks lo leen. Así la IP y el `X-Request-Id` no viajan en cabeceras que el cliente podría escribir.
const almacen = new AsyncLocalStorage<ContextoAuditoria>();

const SIN_CONTEXTO: ContextoAuditoria = { ip: null, userAgent: null, requestId: null };

/** Ejecuta `trabajo` con `contexto` como contexto de auditoría de todo lo que llame. */
export function conContextoAuditoria<T>(contexto: ContextoAuditoria, trabajo: () => T): T {
  return almacen.run(contexto, trabajo);
}

/** Contexto de la petición en curso; sin petición (p. ej. `auth.api` directo), todo nulo. */
export function contextoAuditoriaActual(): ContextoAuditoria {
  return almacen.getStore() ?? SIN_CONTEXTO;
}
