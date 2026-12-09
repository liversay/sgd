import { beforeAll, describe, expect, it } from 'vitest';
import { consultar, crearBaseDeWorker, urlDe } from './entorno.js';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;

beforeAll(async () => {
  base = await crearBaseDeWorker();
});

describe('menor privilegio en la base de datos (docs/06-seguridad-rbac.md §8.7)', () => {
  it('CA-INF-01: sgd_app no puede crear tablas', async () => {
    await expect(consultar(base.urlApp, 'CREATE TABLE intrusa (id int)')).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('CA-INF-01: la migración otorga a sgd_app el uso del esquema public', async () => {
    const filas = await consultar(
      base.urlApp,
      `SELECT a.privilege_type FROM pg_namespace n
       CROSS JOIN LATERAL aclexplode(n.nspacl) a
       JOIN pg_roles r ON r.oid = a.grantee
       WHERE n.nspname = 'public' AND r.rolname = 'sgd_app'`,
    );

    expect(filas).toEqual([{ privilege_type: 'USAGE' }]);
  });

  it('CA-INF-01: sgd_app no recibe permisos sobre las tablas nuevas por defecto', async () => {
    await consultar(base.urlOwner, 'CREATE TABLE ajena (id int)');

    await expect(consultar(base.urlApp, 'SELECT * FROM ajena')).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('CA-INF-01: los roles inician sesión sin poder crear bases ni roles', async () => {
    const filas = await consultar(
      urlDe('postgres'),
      `SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole FROM pg_roles
       WHERE rolname IN ('sgd_app', 'sgd_owner') ORDER BY rolname`,
    );

    const sinPrivilegios = {
      rolcanlogin: true,
      rolsuper: false,
      rolcreatedb: false,
      rolcreaterole: false,
    };
    expect(filas).toEqual([
      { rolname: 'sgd_app', ...sinPrivilegios },
      { rolname: 'sgd_owner', ...sinPrivilegios },
    ]);
  });

  it('CA-INF-01: sgd_owner es el dueño de la base sgd', async () => {
    const filas = await consultar(
      urlDe('postgres'),
      "SELECT pg_get_userbyid(datdba) AS dueno FROM pg_database WHERE datname = 'sgd'",
    );

    expect(filas).toEqual([{ dueno: 'sgd_owner' }]);
  });
});
