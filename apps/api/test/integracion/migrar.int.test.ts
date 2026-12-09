import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { aplicarMigraciones } from '../../src/infraestructura/db/migrar.js';
import { consultar, crearBaseDeWorker, urlPuertoCerrado } from './entorno.js';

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
    expect(filas).toEqual([{ total: 1 }]);
  });

  it('CA-INF-01: rechaza si la base de datos es inalcanzable', async () => {
    await expect(aplicarMigraciones(await urlPuertoCerrado())).rejects.toThrow();
  });
});

// Los puntos de entrada se ejecutan al importarlos.
describe.each([
  ['migrar', () => import('../../src/migrar.js')],
  ['main', () => import('../../src/main.js')],
])('punto de entrada %s', (_, ejecutar) => {
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    process.exitCode = undefined;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('CA-INF-01: termina con código 1 si la base de datos es inalcanzable', async () => {
    const url = await urlPuertoCerrado();
    vi.stubEnv('DATABASE_URL', url);
    vi.stubEnv('DATABASE_MIGRATION_URL', url);

    await ejecutar();

    expect(process.exitCode).toBe(1);
    expect(console.error).toHaveBeenCalled();
  });

  it('CA-INF-01: termina con código 1 si falta la configuración', async () => {
    vi.stubEnv('DATABASE_URL', '');

    await ejecutar();

    expect(process.exitCode).toBe(1);
  });
});
