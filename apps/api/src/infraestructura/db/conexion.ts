import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

export function crearConexion(url: string) {
  // Sin límite, `pg` espera indefinidamente a un servidor que no contesta.
  const pool = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 5000 });
  // Sin este manejador, perder una conexión en reposo tumba el proceso.
  pool.on('error', (error) =>
    console.error('Se perdió una conexión con PostgreSQL:', error.message),
  );
  return drizzle(pool);
}

export type Conexion = ReturnType<typeof crearConexion>;
