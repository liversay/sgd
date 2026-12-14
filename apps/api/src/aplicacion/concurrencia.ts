import type { Transaccion } from './bitacora/puertos.js';
import { ErrorEdicionConcurrente } from './errores.js';

/** Recursos editables con control de concurrencia (docs/05 §1). */
export type RecursoVersionado =
  | 'documento'
  | 'area'
  | 'tercero'
  | 'usuario'
  | 'rol'
  | 'feriado'
  | 'motivo'
  | 'parametro'
  | 'tipo_documento'
  | 'subtipo_documento'
  | 'campo_definicion'
  | 'regla_extraccion'
  | 'expediente';

/**
 * Puerto de salida: la versión de un recurso es su `actualizadoEn` al milisegundo. `bloquear`
 * toma la fila hasta el `COMMIT` (`FOR UPDATE`), así que la comprobación y la escritura son
 * atómicas; `tocar` sube la versión cuando cambia una colección que cuelga del recurso (roles de
 * un usuario, permisos de un rol, orden de los campos de un tipo).
 */
export interface Versiones {
  bloquear(tx: Transaccion, recurso: RecursoVersionado, id: string): Promise<Date | null>;
  tocar(tx: Transaccion, recurso: RecursoVersionado, id: string, actorId: string): Promise<void>;
}

/** Fila leída fuera de una transacción, con su versión para el `ETag` o `If-Match` del cliente. */
export type ConVersion<T> = T & { actualizadoEn?: Date };

/** Dependencia opcional de los servicios que editan recursos versionados. */
export type ConVersiones = { versiones?: Versiones };

/**
 * Exige que el recurso siga en la versión que el cliente leyó (`If-Match`); si cambió →
 * `ErrorEdicionConcurrente` (412). Sin `esperada` no comprueba nada: la presentación es la que
 * exige la cabecera. Si el recurso no existe no falla aquí: el servicio responde `404` después.
 */
export async function exigirVersion(
  versiones: Versiones | undefined,
  tx: Transaccion,
  recurso: RecursoVersionado,
  id: string,
  esperada: Date | undefined,
): Promise<void> {
  if (esperada === undefined) return;
  if (!versiones) throw new Error('Falta el puerto de versiones para comprobar If-Match.');
  const actual = await versiones.bloquear(tx, recurso, id);
  if (actual && actual.getTime() !== esperada.getTime()) throw new ErrorEdicionConcurrente();
}
