import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setTimeout as esperar } from 'node:timers/promises';
import pg from 'pg';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { aplicarMigraciones } from '../../src/infraestructura/db/migrar.js';
import { consultar, crearBaseDeWorker, stubEnvAuth, urlPuertoCerrado } from './entorno.js';

function migracionesDelDiario(): number {
  const ruta = fileURLToPath(new URL('../../drizzle/meta/_journal.json', import.meta.url));
  return (JSON.parse(readFileSync(ruta, 'utf8')) as { entries: unknown[] }).entries.length;
}

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;

beforeAll(async () => {
  base = await crearBaseDeWorker();
});

describe('aplicarMigraciones', () => {
  it('CA-INF-01: se puede ejecutar dos veces sin fallar ni repetir migraciones', async () => {
    await aplicarMigraciones(base.urlOwner);
    await aplicarMigraciones(base.urlOwner);

    const filas = await consultar(
      base.urlOwner,
      'SELECT count(*)::int AS total FROM drizzle.__drizzle_migrations',
    );
    expect(filas).toEqual([{ total: migracionesDelDiario() }]);
  });

  it('CA-INF-01: no corta una migración que tarda más que una consulta de la API', async () => {
    await aplicarMigraciones(base.urlOwner);
    const bloqueo = new pg.Client({ connectionString: base.urlOwner });
    await bloqueo.connect();
    await bloqueo.query('BEGIN; LOCK TABLE drizzle.__drizzle_migrations');

    const resultado = expect(aplicarMigraciones(base.urlOwner)).resolves.toBeUndefined();
    await esperar(4000);
    await bloqueo.query('COMMIT');
    await bloqueo.end();

    await resultado;
  });

  it('CA-INF-01: rechaza si la base de datos es inalcanzable', async () => {
    await expect(aplicarMigraciones(await urlPuertoCerrado())).rejects.toThrow();
  });
});

// Los puntos de entrada se ejecutan al importarlos.
describe.each([
  ['migrar', 'DATABASE_URL_MIGRACIONES', 'DATABASE_URL', () => import('../../src/migrar.js')],
  ['main', 'DATABASE_URL', 'DATABASE_URL_MIGRACIONES', () => import('../../src/main.js')],
])('punto de entrada %s', (_, propia, ajena, ejecutar) => {
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    stubEnvAuth(vi.stubEnv);
  });

  afterEach(() => {
    process.exitCode = undefined;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('CA-INF-01: termina con código 1 si la base de datos es inalcanzable', async () => {
    vi.stubEnv(propia, await urlPuertoCerrado());
    vi.stubEnv(ajena, '');

    await ejecutar();

    expect(process.exitCode).toBe(1);
    // Falló al conectar, no por pedir la variable del otro punto de entrada.
    expect(console.error).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ message: expect.stringContaining('Failed query') }),
    );
  });

  it('CA-INF-01: termina con código 1 si falta la configuración', async () => {
    vi.stubEnv(propia, '');

    await ejecutar();

    expect(process.exitCode).toBe(1);
  });
});
