import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { GenericContainer, Wait } from 'testcontainers';
import { aplicarMigraciones } from '../../src/infraestructura/db/migrar.js';
import { consultar, entornoPrueba, urlDe } from './entorno.js';

const scriptRoles = fileURLToPath(
  new URL('../../../../docker/db/init/01-roles.sh', import.meta.url),
);

/**
 * Usa el PostgreSQL de TEST_ADMIN_DATABASE_URL (CI) o levanta uno con Testcontainers, en el que los
 * roles los crea el mismo script que usa Compose. Deja `sgd_plantilla` migrada.
 */
export default async function prepararBaseDeDatos() {
  const externa = process.env.TEST_ADMIN_DATABASE_URL;
  const contenedor = externa ? undefined : await levantarPostgres();

  try {
    if (externa) await crearRoles();
    await consultar(
      urlDe('postgres'),
      'DROP DATABASE IF EXISTS sgd_plantilla WITH (FORCE)',
      'CREATE DATABASE sgd_plantilla OWNER sgd_owner',
    );
    await aplicarMigraciones(urlDe('sgd_plantilla', entornoPrueba.DATABASE_URL_MIGRACIONES));
  } catch (error) {
    await contenedor?.stop();
    throw error;
  }

  return async () => {
    await contenedor?.stop();
  };
}

async function levantarPostgres() {
  const { POSTGRES_PASSWORD, SGD_OWNER_PASSWORD, SGD_APP_PASSWORD } = entornoPrueba;
  const contenedor = await new GenericContainer('postgres:16')
    .withEnvironment({
      POSTGRES_PASSWORD: POSTGRES_PASSWORD!,
      SGD_OWNER_PASSWORD: SGD_OWNER_PASSWORD!,
      SGD_APP_PASSWORD: SGD_APP_PASSWORD!,
    })
    .withCopyFilesToContainer([
      { source: scriptRoles, target: '/docker-entrypoint-initdb.d/01-roles.sh', mode: 0o755 },
    ])
    .withExposedPorts(5432)
    // El primer aviso es del servidor temporal de inicialización.
    .withWaitStrategy(Wait.forLogMessage(/database system is ready to accept connections/, 2))
    .start();

  process.env.TEST_ADMIN_DATABASE_URL = `postgres://postgres:${POSTGRES_PASSWORD}@${contenedor.getHost()}:${contenedor.getMappedPort(5432)}/postgres`;
  return contenedor;
}

/** El PostgreSQL de CI no ejecuta el script de inicialización: se hace lo equivalente. */
async function crearRoles() {
  const url = urlDe('postgres');
  const roles = [
    ['sgd_owner', entornoPrueba.SGD_OWNER_PASSWORD!],
    ['sgd_app', entornoPrueba.SGD_APP_PASSWORD!],
  ];
  for (const [rol, clave] of roles) {
    const existe = await consultar(url, `SELECT 1 FROM pg_roles WHERE rolname = '${rol}'`);
    const verbo = existe.length ? 'ALTER' : 'CREATE';
    await consultar(url, `${verbo} ROLE ${rol} LOGIN PASSWORD ${pg.escapeLiteral(clave!)}`);
  }
  const baseSgd = await consultar(url, "SELECT 1 FROM pg_database WHERE datname = 'sgd'");
  if (!baseSgd.length) await consultar(url, 'CREATE DATABASE sgd');
  await consultar(url, 'ALTER DATABASE sgd OWNER TO sgd_owner');
}
