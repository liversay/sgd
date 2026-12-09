import { beforeAll, describe, expect, it } from 'vitest';
import { consultar, crearBaseDeWorker } from './entorno.js';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;

beforeAll(async () => {
  base = await crearBaseDeWorker();
});

const ANA = '0192f0a0-0000-7000-8000-000000000001';
const BETO = '0192f0a0-0000-7000-8000-000000000002';

const sinDelete = ['user', 'account', 'usuario'];
const conDelete = ['session', 'verification', 'rate_limit'];

async function tiene(tabla: string, privilegio: string) {
  const filas = await consultar(
    base.urlApp,
    `SELECT has_table_privilege('sgd_app', 'public."${tabla}"', '${privilegio}') AS ok`,
  );
  return filas[0]!.ok;
}

describe('esquema de autenticación (docs/06 §8.7)', () => {
  it.each(sinDelete)('CA-INF-01: sgd_app lee, inserta y actualiza %s sin borrar', async (t) => {
    expect(await tiene(t, 'SELECT')).toBe(true);
    expect(await tiene(t, 'INSERT')).toBe(true);
    expect(await tiene(t, 'UPDATE')).toBe(true);
    expect(await tiene(t, 'DELETE')).toBe(false);
    expect(await tiene(t, 'TRUNCATE')).toBe(false);
  });

  it.each(conDelete)(
    'CA-INF-01: sgd_app tiene SELECT, INSERT, UPDATE y DELETE en %s',
    async (t) => {
      for (const p of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
        expect(await tiene(t, p), `${t} ${p}`).toBe(true);
      }
      expect(await tiene(t, 'TRUNCATE')).toBe(false);
    },
  );

  it('CA-INF-01: sgd_app no puede borrar un usuario que existe', async () => {
    await consultar(
      base.urlApp,
      `INSERT INTO "user" (id, name, email) VALUES ('${ANA}', 'Ana', 'ana@example.test')`,
    );

    await expect(
      consultar(base.urlApp, `DELETE FROM "user" WHERE id = '${ANA}'`),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('TEC: los ids son uuid y las fechas timestamptz', async () => {
    const columnas = await consultar(
      base.urlApp,
      `SELECT table_name, column_name, data_type FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name IN ('user','account','session','verification','rate_limit','usuario')`,
    );

    // `account.account_id` es el id de la cuenta en el proveedor (texto), no una clave de esta base.
    const ids = columnas.filter((c) => c.column_name === 'id' || c.column_name === 'user_id');
    const fechas = columnas.filter((c) => String(c.data_type).startsWith('timestamp'));
    expect(ids.length).toBeGreaterThan(6);
    expect(fechas.length).toBeGreaterThan(8);
    for (const c of ids) {
      expect(c, `${c.table_name}.${c.column_name}`).toMatchObject({ data_type: 'uuid' });
    }
    for (const c of fechas) {
      expect(c, `${c.table_name}.${c.column_name}`).toMatchObject({
        data_type: 'timestamp with time zone',
      });
    }
  });

  it('TEC: usuario.area_id admite nulos y no tiene clave foránea', async () => {
    const [columna] = await consultar(
      base.urlApp,
      `SELECT is_nullable, data_type FROM information_schema.columns
       WHERE table_name = 'usuario' AND column_name = 'area_id'`,
    );
    const claves = await consultar(
      base.urlApp,
      `SELECT a.attname FROM pg_constraint c
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
       WHERE c.conrelid = 'public.usuario'::regclass AND c.contype = 'f'`,
    );

    expect(columna).toEqual({ is_nullable: 'YES', data_type: 'uuid' });
    // Solo `id` referencia a `user`: `area_id` no tiene clave foránea hasta que #17 cree `area`.
    expect(claves).toEqual([{ attname: 'id' }]);
  });

  it('TEC: el perfil nuevo queda activo, sin intentos fallidos ni bloqueo', async () => {
    await consultar(
      base.urlApp,
      `INSERT INTO "user" (id, name, email) VALUES ('${BETO}', 'Beto', 'beto@example.test')`,
      `INSERT INTO usuario (id, nombre_completo) VALUES ('${BETO}', 'Beto')`,
    );

    const [fila] = await consultar(
      base.urlApp,
      `SELECT activo, intentos_fallidos, bloqueado_hasta, area_id FROM usuario`,
    );

    expect(fila).toEqual({
      activo: true,
      intentos_fallidos: 0,
      bloqueado_hasta: null,
      area_id: null,
    });
  });
});
