import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

export function crearPool(url: string, opciones: pg.PoolConfig = {}) {
  const pool = new pg.Pool({
    connectionString: url,
    // Sin límite, `pg` espera indefinidamente a un servidor que no contesta.
    connectionTimeoutMillis: 5000,
    keepAlive: true,
    ...opciones,
  });
  // Sin este manejador, perder una conexión en reposo tumba el proceso.
  pool.on('error', (error) =>
    console.error('Se perdió una conexión con PostgreSQL:', error.message),
  );
  return pool;
}

/**
 * Límites que aplica el propio servidor (no las migraciones): cancela la sentencia o la espera de
 * un candado antes de que el cliente se rinda por `query_timeout`, y cierra la conexión de una
 * transacción olvidada. Solo el servidor detiene el trabajo; el límite del cliente no lo cancela.
 */
export const LIMITES_SERVIDOR = {
  statement_timeout: 2000,
  lock_timeout: 2000,
  idle_in_transaction_session_timeout: 3000,
} satisfies pg.PoolConfig;

/** Conexión de la API en ejecución; el pool queda en `$client`. */
export function crearConexion(url: string) {
  // Si la base se cuelga, ninguna petición retiene una conexión del pool. La espera por conexión no
  // supera el límite de la verificación de salud (2 s) y la de consulta queda justo por encima.
  return drizzle(
    crearPool(url, { connectionTimeoutMillis: 2000, query_timeout: 2500, ...LIMITES_SERVIDOR }),
  );
}

export type Conexion = ReturnType<typeof crearConexion>;
