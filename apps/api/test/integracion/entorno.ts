import { readFileSync } from 'node:fs';
import { createServer, type AddressInfo, type Socket } from 'node:net';
import { parseEnv } from 'node:util';
import pg from 'pg';

export const entornoPrueba = parseEnv(
  readFileSync(new URL('../../../../.env.test', import.meta.url), 'utf8'),
) as Record<string, string>;

/** URL del servidor de pruebas, con las credenciales de `base` o, sin ella, las de administrador. */
export function urlDe(baseDatos: string, base?: string): string {
  const url = new URL(process.env.TEST_ADMIN_DATABASE_URL!);
  url.pathname = `/${baseDatos}`;
  if (base) {
    const { username, password } = new URL(base);
    url.username = username;
    url.password = password;
  }
  return url.href;
}

export async function consultar(url: string, ...sentencias: string[]) {
  const cliente = new pg.Client({ connectionString: url });
  await cliente.connect();
  try {
    let filas: Record<string, unknown>[] = [];
    for (const sentencia of sentencias) filas = (await cliente.query(sentencia)).rows;
    return filas;
  } finally {
    await cliente.end();
  }
}

/** Crea `sgd_test_<worker>` a partir de la plantilla ya migrada (docs/10 §5.4). */
export async function crearBaseDeWorker() {
  const nombre = `sgd_test_${process.env.VITEST_POOL_ID}`;
  await consultar(
    urlDe('postgres'),
    `DROP DATABASE IF EXISTS ${nombre} WITH (FORCE)`,
    `CREATE DATABASE ${nombre} TEMPLATE sgd_plantilla OWNER sgd_owner`,
  );
  return {
    nombre,
    urlApp: urlDe(nombre, entornoPrueba.DATABASE_URL),
    urlOwner: urlDe(nombre, entornoPrueba.DATABASE_URL_MIGRACIONES),
  };
}

/** Un puerto local donde no escucha nadie. */
export async function urlPuertoCerrado(): Promise<string> {
  const { url, cerrar } = await servidorMudo();
  await cerrar();
  return url;
}

/** Acepta la conexión TCP y nunca contesta. */
export async function servidorMudo() {
  const sockets: Socket[] = [];
  const servidor = createServer((socket) => sockets.push(socket));
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo));
  const { port } = servidor.address() as AddressInfo;
  return {
    url: `postgres://sgd_app:clave-secreta@127.0.0.1:${port}/sgd`,
    cerrar: () => {
      for (const socket of sockets) socket.destroy();
      return new Promise<void>((listo) => servidor.close(() => listo()));
    },
  };
}
