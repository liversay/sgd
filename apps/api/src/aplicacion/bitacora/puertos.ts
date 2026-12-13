import type { ContextoAuditoria, EventoNuevo } from '../../dominio/bitacora/evento.js';

export type {
  ContextoAuditoria,
  EventoNuevo,
  Json,
  JsonEstructurado,
} from '../../dominio/bitacora/evento.js';

declare const marcaTransaccion: unique symbol;

/** Transacción abierta. Es opaca: solo la crea una `UnidadDeTrabajo`. */
export interface Transaccion {
  readonly [marcaTransaccion]: true;
}

/**
 * Puerto de salida: ejecuta `trabajo` en una transacción; si falla, no queda ningún cambio.
 * Las unidades de trabajo no se anidan: dentro de `trabajo` no se llama a otra `ejecutar` (sería
 * otra transacción, que se confirma aparte) y todo se hace con la `tx` recibida.
 */
export interface UnidadDeTrabajo {
  ejecutar<T>(trabajo: (tx: Transaccion) => Promise<T>): Promise<T>;
}

/** Puerto de salida: única forma de escribir en la bitácora, siempre con el cambio (BR-70). */
export interface Bitacora {
  /** Se llama al final de la transacción: serializa las escrituras auditadas hasta el `COMMIT`. */
  registrar(tx: Transaccion, evento: EventoNuevo, contexto: ContextoAuditoria): Promise<void>;
}
