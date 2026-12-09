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

/** Conexión de la API en ejecución. */
export function crearConexion(url: string) {
  // Si la base se cuelga, ninguna petición retiene una conexión del pool. La espera por conexión no
  // supera el límite de la verificación de salud (2 s) y la de consulta queda justo por encima.
  return drizzle(crearPool(url, { connectionTimeoutMillis: 2000, query_timeout: 2500 }));
}

export type Conexion = ReturnType<typeof crearConexion>;
