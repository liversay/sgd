import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import type { Transaccion, UnidadDeTrabajo } from '../../aplicacion/bitacora/puertos.js';

/** Cliente Drizzle de una transacción abierta: lo usan los repositorios. */
export type Ejecutor = NodePgDatabase;

type Estado = { ejecutor: Ejecutor; abierta: boolean };

const transacciones = new WeakMap<Transaccion, Estado>();

/** Cliente Drizzle de `tx`. Falla si `tx` ya terminó o no la creó una unidad de trabajo. */
export function ejecutorDe(tx: Transaccion): Ejecutor {
  const estado = transacciones.get(tx);
  if (!estado?.abierta) throw new Error('La transacción no está abierta');
  return estado.ejecutor;
}

/** El cliente agotó `query_timeout`: la consulta sigue en el servidor y la conexión no sirve. */
function esperaAgotada(error: unknown): boolean {
  for (let actual = error; actual instanceof Error; actual = actual.cause) {
    if (actual.message === 'Query read timeout') return true;
  }
  return false;
}

/**
 * Transacción sobre una conexión propia del pool, manejada a mano: `db.transaction` de Drizzle
 * devuelve al pool también las conexiones rotas. Aislamiento READ COMMITTED: con uno mayor, la
 * bitácora leería un último hash viejo y repetiría `hash_anterior`.
 */
export function crearUnidadDeTrabajo(pool: pg.Pool): UnidadDeTrabajo {
  return {
    async ejecutar<T>(trabajo: (tx: Transaccion) => Promise<T>): Promise<T> {
      const cliente = await pool.connect();
      // Mientras la conexión está prestada, el pool no escucha sus errores: sin esto, perderla
      // tumbaría el proceso. Una conexión que emitió un error ya no sirve.
      let rota: Error | undefined;
      const alFallar = (error: Error) => {
        rota ??= error;
      };
      cliente.on('error', alFallar);

      const tx = {} as Transaccion;
      const estado: Estado = { ejecutor: drizzle(cliente), abierta: true };
      transacciones.set(tx, estado);
      try {
        await cliente.query('BEGIN ISOLATION LEVEL READ COMMITTED');
        const resultado = await trabajo(tx);
        estado.abierta = false;
        await cliente.query('COMMIT');
        return resultado;
      } catch (error) {
        estado.abierta = false;
        if (esperaAgotada(error)) {
          rota ??= error as Error;
        } else if (!rota) {
          // Si el ROLLBACK falla, la conexión se descarta; el error que se propaga es el original.
          await cliente.query('ROLLBACK').catch((errorRollback: unknown) => {
            rota ??= errorRollback as Error;
          });
        }
        throw error;
      } finally {
        transacciones.delete(tx);
        cliente.off('error', alFallar);
        // Con un error, el pool destruye la conexión en lugar de reutilizarla.
        cliente.release(rota);
      }
    },
  };
}
