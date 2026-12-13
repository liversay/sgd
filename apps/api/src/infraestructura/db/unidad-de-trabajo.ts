import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import type { Transaccion, UnidadDeTrabajo } from '../../aplicacion/bitacora/puertos.js';

/**
 * Cliente Drizzle de una transacción abierta: lo usan los repositorios. Sin `transaction`: sobre
 * una conexión ya en transacción, Drizzle haría `COMMIT` de la exterior.
 */
export type Ejecutor = Omit<NodePgDatabase, 'transaction'>;

type Estado = { ejecutor: Ejecutor; abierta: boolean };

const transacciones = new WeakMap<Transaccion, Estado>();

const NO_ABIERTA = 'La transacción no está abierta';

/** Cliente Drizzle de `tx`. Falla si `tx` ya terminó o no la creó una unidad de trabajo. */
export function ejecutorDe(tx: Transaccion): Ejecutor {
  const estado = transacciones.get(tx);
  if (!estado?.abierta) throw new Error(NO_ABIERTA);
  return estado.ejecutor;
}

/** El cliente agotó `query_timeout`: la consulta sigue en el servidor y la conexión no sirve. */
function esperaAgotada(error: unknown): boolean {
  return error instanceof Error && error.message === 'Query read timeout';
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
      // Una conexión que emitió un error o agotó la espera ya no sirve: se descarta al final.
      let rota: Error | undefined;
      // Mientras la conexión está prestada, el pool no escucha sus errores: sin esto, perderla
      // tumbaría el proceso.
      const alFallar = (error: Error) => {
        rota ??= error;
      };
      cliente.on('error', alFallar);

      const consultar = async (...argumentos: unknown[]): Promise<unknown> => {
        try {
          const query = cliente.query as (...a: unknown[]) => Promise<unknown>;
          return await query.apply(cliente, argumentos);
        } catch (error) {
          if (esperaAgotada(error)) rota ??= error as Error;
          throw error;
        }
      };

      const estado: Estado = { ejecutor: undefined as never, abierta: true };
      // Lo que llegue al cliente después de cerrar la transacción (una consulta que seguía en
      // curso, un ejecutor guardado) se rechaza: si no, correría fuera de ella, sin candado, o en
      // la transacción de otra petición que reciba esta conexión del pool.
      const protegido = new Proxy(cliente, {
        get(objetivo, propiedad, receptor) {
          if (propiedad !== 'query') return Reflect.get(objetivo, propiedad, receptor) as unknown;
          return (...argumentos: unknown[]) =>
            estado.abierta ? consultar(...argumentos) : Promise.reject(new Error(NO_ABIERTA));
        },
      });
      const ejecutor = drizzle(protegido);
      Object.defineProperty(ejecutor, 'transaction', {
        value: () =>
          Promise.reject(new Error('No se anidan transacciones en una unidad de trabajo')),
      });
      estado.ejecutor = ejecutor;

      const tx = {} as Transaccion;
      transacciones.set(tx, estado);
      try {
        await consultar('BEGIN ISOLATION LEVEL READ COMMITTED');
        const resultado = await trabajo(tx);
        estado.abierta = false;
        await consultar('COMMIT');
        return resultado;
      } catch (error) {
        estado.abierta = false;
        if (!rota) {
          // Si el ROLLBACK falla, la conexión se descarta; el error que se propaga es el original.
          await consultar('ROLLBACK').catch((errorRollback: unknown) => {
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
