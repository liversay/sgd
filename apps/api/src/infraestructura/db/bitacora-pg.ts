import { desc, sql } from 'drizzle-orm';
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
  normalizarIp,
  recortarUserAgent,
  type EventoSellable,
} from '../../dominio/bitacora/evento.js';
import { bitacora } from './esquema.js';
import { ejecutorDe } from './unidad-de-trabajo.js';

/** Clave del `pg_advisory_xact_lock` que serializa las escrituras en la bitácora. */
export const CANDADO_BITACORA = 7_200_700_071;

/** Lo que se sella es exactamente lo que se guarda y lo que la base devuelve al leerlo (BR-72). */
function sellable(ocurridoEn: Date, e: EventoNuevo, c: ContextoAuditoria): EventoSellable {
  return {
    // Milisegundos de la aplicación, nunca `DEFAULT now()`: `timestamptz` los conserva.
    ocurridoEn,
    // `uuid` se lee siempre en minúsculas.
    usuarioId: e.usuarioId?.toLowerCase() ?? null,
    accion: e.accion,
    entidad: e.entidad,
    entidadId: e.entidadId,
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

      // Hasta el COMMIT nadie más lee el último hash: la cadena no se bifurca.
      await db.execute(sql`SELECT pg_advisory_xact_lock(${CANDADO_BITACORA})`);
      const [ultimo] = await db
        .select({ hash: bitacora.hash })
        .from(bitacora)
        .orderBy(desc(bitacora.id))
        .limit(1);
      const hashAnterior = ultimo?.hash ?? HASH_INICIAL;

      await db.insert(bitacora).values({
        ...nuevo,
        hashAnterior,
        hash: calcularHash(hashAnterior, nuevo),
      });
    },
  };
}
