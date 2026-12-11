import { desc, sql } from 'drizzle-orm';
import { pgTable } from 'drizzle-orm/pg-core';
import type { Reloj } from '../../aplicacion/autenticacion/puertos.js';
import type {
  Bitacora,
  ContextoAuditoria,
  EventoNuevo,
  Transaccion,
} from '../../aplicacion/bitacora/puertos.js';
import { calcularHash, HASH_INICIAL } from '../../dominio/bitacora/cadena.js';
import {
  limpiarJson,
  limpiarTexto,
  normalizarIp,
  recortarUserAgent,
  type EventoSellable,
} from '../../dominio/bitacora/evento.js';
import { bitacora, columnasDeEvento } from './esquema.js';
import { ejecutorDe } from './unidad-de-trabajo.js';

/** Clave del `pg_advisory_xact_lock` que serializa las escrituras en la bitácora. */
export const CANDADO_BITACORA = 7_200_700_071;

/** La misma tabla sin `id`, para que lo asigne la secuencia sin que la consulta lo mencione. */
const eventoNuevo = pgTable('bitacora', columnasDeEvento());

/**
 * La inserción del evento falló. Solo lleva el SQLSTATE: el error de Drizzle incluye la consulta
 * y sus parámetros (`antes`, `despues`, IP), y no deben llegar al log.
 */
export class ErrorAlRegistrar extends Error {
  readonly codigo: string | undefined;

  constructor(codigo: string | undefined) {
    super(`No se pudo registrar el evento en la bitácora (SQLSTATE ${codigo ?? 'desconocido'})`);
    this.name = 'ErrorAlRegistrar';
    this.codigo = codigo;
  }
}

/** SQLSTATE del error de PostgreSQL que haya debajo, si lo hay. */
function sqlstate(error: unknown): string | undefined {
  for (let actual = error; actual instanceof Error; actual = actual.cause) {
    const codigo = (actual as { code?: unknown }).code;
    if (typeof codigo === 'string' && /^[0-9A-Z]{5}$/.test(codigo)) return codigo;
  }
  return undefined;
}

/** Lo que se sella es exactamente lo que se guarda y lo que la base devuelve al leerlo (BR-72). */
function sellable(ocurridoEn: Date, e: EventoNuevo, c: ContextoAuditoria): EventoSellable {
  return {
    // Milisegundos de la aplicación, nunca `DEFAULT now()`: `timestamptz` los conserva.
    ocurridoEn,
    // `uuid` se lee siempre en minúsculas.
    usuarioId: e.usuarioId?.toLowerCase() ?? null,
    accion: limpiarTexto(e.accion),
    entidad: limpiarTexto(e.entidad),
    entidadId: limpiarTexto(e.entidadId),
    documentoId: e.documentoId?.toLowerCase() ?? null,
    antes: limpiarJson(e.antes),
    despues: limpiarJson(e.despues),
    ip: normalizarIp(c.ip ?? null),
    userAgent: recortarUserAgent(c.userAgent ?? null),
  };
}

export function crearBitacoraPg(reloj: Reloj): Bitacora {
  return {
    async registrar(tx: Transaccion, evento: EventoNuevo, contexto: ContextoAuditoria) {
      const db = ejecutorDe(tx);
      const nuevo = sellable(reloj.ahora(), evento, contexto);

      try {
        // Hasta el COMMIT nadie más lee el último hash: la cadena no se bifurca.
        await db.execute(sql`SELECT pg_advisory_xact_lock(${CANDADO_BITACORA})`);
        const [ultimo] = await db
          .select({ hash: bitacora.hash })
          .from(bitacora)
          .orderBy(desc(bitacora.id))
          .limit(1);
        const hashAnterior = ultimo?.hash ?? HASH_INICIAL;

        await db.insert(eventoNuevo).values({
          ...nuevo,
          hashAnterior,
          hash: calcularHash(hashAnterior, nuevo),
        });
      } catch (error) {
        throw new ErrorAlRegistrar(sqlstate(error));
      }
    },
  };
}
