import { respuestaErrorSchema, respuestaSesionSchema } from '@sgd/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CONTRASENA,
  ORIGEN,
  cookieDe,
  correoNuevo,
  crearCuenta,
  iniciarSesion,
  prepararApi,
} from './auth-prueba.js';
import { consultar, crearBaseDeWorker } from './entorno.js';
import { ifMatch } from './version.js';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
let admin: { id: string; cookie: string };

beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp });
  admin = await entrar('ADMIN');
});

afterAll(async () => {
  await api?.cerrar();
});

async function entrar(...roles: string[]) {
  const email = correoNuevo();
  const id = await crearCuenta(api.auth, base.urlApp, { email });
  for (const codigo of roles) await darRol(id, codigo);
  const cookie = cookieDe(await iniciarSesion(api.app, email, CONTRASENA));
  return { id, cookie };
}

const darRol = (usuarioId: string, codigo: string) =>
  consultar(
    base.urlApp,
    `INSERT INTO usuario_rol (usuario_id, rol_id) SELECT '${usuarioId}', id FROM rol WHERE codigo = '${codigo}'`,
  );

const rolId = async (codigo: string) =>
  (await consultar(base.urlApp, `SELECT id FROM rol WHERE codigo = '${codigo}'`))[0]!.id as string;

// El cuerpo se comprueba con `expect`; aquí se tipa suelto para no repetir casts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RespuestaSuelta = Omit<Response, 'json'> & { json(): Promise<any> };

async function llamar(
  cookie: string,
  metodo: string,
  ruta: string,
  cuerpo?: unknown,
): Promise<RespuestaSuelta> {
  return api.app.request(`/api/v1${ruta}`, {
    method: metodo,
    headers: {
      Cookie: cookie,
      Origin: ORIGEN,
      'Content-Type': 'application/json',
      ...(await ifMatch(base.urlApp, metodo, ruta)),
    },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
}

const eventos = (accion: string) =>
  consultar(
    base.urlApp,
    `SELECT usuario_id, entidad_id, antes, despues FROM bitacora WHERE accion = '${accion}' ORDER BY id`,
  );

const permisoVer = { modulo: 'EXPEDIENTES', accion: 'VER', alcanceOficina: 'TODAS' };

describe('GET /sesion con roles y permisos (BR-60, BR-61)', () => {
  it('CA-RBAC-05: un usuario sin roles entra pero no puede hacer nada', async () => {
    const { cookie } = await entrar();
    const sesion = respuestaSesionSchema.parse(
      await (await llamar(cookie, 'GET', '/sesion')).json(),
    );
    expect(sesion.datos.roles).toEqual([]);
    expect(sesion.datos.permisos).toEqual([]);
    for (const ruta of ['/roles', '/usuarios', '/permisos/catalogo']) {
      expect((await llamar(cookie, 'GET', ruta)).status).toBe(403);
    }
  });

  it('CA-RBAC-04: los permisos de varios roles se suman', async () => {
    const { cookie } = await entrar('REGISTRADOR', 'AUDITOR');
    const { datos } = respuestaSesionSchema.parse(
      await (await llamar(cookie, 'GET', '/sesion')).json(),
    );
    expect(datos.roles.map((r) => r.codigo).sort()).toEqual(['AUDITOR', 'REGISTRADOR']);
    const claves = datos.permisos.map((p) => `${p.modulo}·${p.accion}`);
    expect(claves).toContain('REGISTRO·CREAR');
    expect(claves).toContain('AUDITORIA·VERIFICAR');
    expect(new Set(claves).size).toBe(claves.length);
  });

  it('CA-RBAC-07: un rol personalizado con los mismos permisos se comporta igual', async () => {
    const nombre = `COPIA_${Date.now() % 100000}`;
    const creado = await (
      await llamar(admin.cookie, 'POST', '/roles', { codigo: nombre, nombre: 'Copia' })
    ).json();
    const permisos = (
      await (await llamar(admin.cookie, 'GET', `/roles/${await rolId('CONSULTA')}/permisos`)).json()
    ).datos;
    expect(
      (await llamar(admin.cookie, 'PUT', `/roles/${creado.datos.id}/permisos`, { permisos }))
        .status,
    ).toBe(200);
    const usuario = await entrar();
    await llamar(admin.cookie, 'PUT', `/usuarios/${usuario.id}/roles`, {
      rolIds: [creado.datos.id],
    });
    const { datos } = respuestaSesionSchema.parse(
      await (await llamar(usuario.cookie, 'GET', '/sesion')).json(),
    );
    expect(datos.permisos.length).toBe(permisos.length);
  });
});

describe('permisos de un rol (BR-60, BR-63, BR-70)', () => {
  it('CA-RBAC-01: otorgar un permiso lo guarda y queda en la bitácora', async () => {
    const id = await rolId('CONSULTA');
    const respuesta = await llamar(admin.cookie, 'PUT', `/roles/${id}/permisos`, {
      permisos: [
        ...(await (await llamar(admin.cookie, 'GET', `/roles/${id}/permisos`)).json()).datos,
        { modulo: 'REGISTRO', accion: 'VER', alcanceOficina: 'PROPIA' },
      ],
    });
    expect(respuesta.status).toBe(200);
    const filas = await consultar(
      base.urlApp,
      `SELECT alcance_oficina, activo FROM permiso WHERE rol_id = '${id}' AND modulo = 'REGISTRO' AND accion = 'VER'`,
    );
    expect(filas).toEqual([{ alcance_oficina: 'PROPIA', activo: true }]);
    const evento = (await eventos('permiso.otorgar')).at(-1)!;
    expect(evento.usuario_id).toBe(admin.id);
    expect(evento.despues).toMatchObject({
      modulo: 'REGISTRO',
      accion: 'VER',
      alcanceOficina: 'PROPIA',
      rolId: id,
    });
  });

  it('CA-RBAC-01: categoría y tipo a la vez, o un alcance no válido, responden 422 y no cambian nada', async () => {
    const id = await rolId('CONSULTA');
    const antes = await consultar(
      base.urlApp,
      `SELECT count(*)::int AS n FROM permiso WHERE rol_id = '${id}'`,
    );
    const ambos = await llamar(admin.cookie, 'PUT', `/roles/${id}/permisos`, {
      permisos: [
        {
          modulo: 'TRAMITACION',
          accion: 'APROBAR',
          categoria: 'VALOR',
          tipoDocumentoId: crypto.randomUUID(),
          alcanceOficina: 'TODAS',
        },
      ],
    });
    expect(ambos.status).toBe(422);
    const cuerpo = respuestaErrorSchema.parse(await ambos.json());
    expect(cuerpo.error).toMatchObject({
      codigo: 'REGLA_NEGOCIO',
      regla: 'BR-60',
      mensaje: 'El alcance es una categoría, un tipo o todos',
    });
    const propiaEnSeguridad = await llamar(admin.cookie, 'PUT', `/roles/${id}/permisos`, {
      permisos: [{ modulo: 'SEGURIDAD', accion: 'VER', alcanceOficina: 'PROPIA' }],
    });
    expect(propiaEnSeguridad.status).toBe(422);
    const porTipo = await llamar(admin.cookie, 'PUT', `/roles/${id}/permisos`, {
      permisos: [
        {
          modulo: 'TRAMITACION',
          accion: 'APROBAR',
          tipoDocumentoId: crypto.randomUUID(),
          alcanceOficina: 'TODAS',
        },
      ],
    });
    expect(porTipo.status).toBe(422);
    const despues = await consultar(
      base.urlApp,
      `SELECT count(*)::int AS n FROM permiso WHERE rol_id = '${id}'`,
    );
    expect(despues).toEqual(antes);
  });

  it('CA-RBAC-05: un rol nuevo no puede nada y una revocación surte efecto en la petición siguiente', async () => {
    const creado = await llamar(admin.cookie, 'POST', '/roles', {
      codigo: 'PASANTE',
      nombre: 'Pasante',
    });
    expect(creado.status).toBe(201);
    const { datos: rol } = await creado.json();
    const pasante = await entrar();
    expect(
      (await llamar(admin.cookie, 'PUT', `/usuarios/${pasante.id}/roles`, { rolIds: [rol.id] }))
        .status,
    ).toBe(200);
    expect((await llamar(pasante.cookie, 'GET', '/roles')).status).toBe(403);

    await llamar(admin.cookie, 'PUT', `/roles/${rol.id}/permisos`, {
      permisos: [{ modulo: 'SEGURIDAD', accion: 'VER', alcanceOficina: 'TODAS' }],
    });
    expect((await llamar(pasante.cookie, 'GET', '/roles')).status).toBe(200);
    await llamar(admin.cookie, 'PUT', `/roles/${rol.id}/permisos`, { permisos: [] });
    expect((await llamar(pasante.cookie, 'GET', '/roles')).status).toBe(403);

    const filas = await consultar(
      base.urlApp,
      `SELECT activo FROM permiso WHERE rol_id = '${rol.id}'`,
    );
    expect(filas).toEqual([{ activo: false }]);
    expect((await eventos('permiso.revocar')).length).toBeGreaterThan(0);
    // Reactivar no duplica la fila.
    await llamar(admin.cookie, 'PUT', `/roles/${rol.id}/permisos`, {
      permisos: [{ modulo: 'SEGURIDAD', accion: 'VER', alcanceOficina: 'TODAS' }],
    });
    expect(
      await consultar(base.urlApp, `SELECT activo FROM permiso WHERE rol_id = '${rol.id}'`),
    ).toEqual([{ activo: true }]);
  });

  it('BR-65: cambiar solo el alcance de oficina edita el permiso; la matriz idéntica no genera eventos', async () => {
    const creado = await (
      await llamar(admin.cookie, 'POST', '/roles', { codigo: 'JEFATURA', nombre: 'Jefatura' })
    ).json();
    const url = `/roles/${creado.datos.id}/permisos`;
    await llamar(admin.cookie, 'PUT', url, { permisos: [permisoVer] });
    const antes = (await consultar(base.urlApp, 'SELECT count(*)::int AS n FROM bitacora'))[0]!.n;
    expect((await llamar(admin.cookie, 'PUT', url, { permisos: [permisoVer] })).status).toBe(200);
    expect((await consultar(base.urlApp, 'SELECT count(*)::int AS n FROM bitacora'))[0]!.n).toBe(
      antes,
    );
    await llamar(admin.cookie, 'PUT', url, {
      permisos: [{ ...permisoVer, alcanceOficina: 'PROPIA' }],
    });
    const evento = (await eventos('permiso.editar')).at(-1)!;
    expect(evento.antes).toMatchObject({ alcanceOficina: 'TODAS' });
    expect(evento.despues).toMatchObject({ alcanceOficina: 'PROPIA' });
  });

  it('TEC: un rol inexistente responde 404 y un permiso repetido 422', async () => {
    expect(
      (
        await llamar(admin.cookie, 'PUT', `/roles/${crypto.randomUUID()}/permisos`, {
          permisos: [],
        })
      ).status,
    ).toBe(404);
    expect((await llamar(admin.cookie, 'GET', '/roles/no-es-uuid/permisos')).status).toBe(404);
    const id = await rolId('CONSULTA');
    const repetido = await llamar(admin.cookie, 'PUT', `/roles/${id}/permisos`, {
      permisos: [permisoVer, permisoVer],
    });
    expect(repetido.status).toBe(422);
  });

  it('BR-63: quien solo puede ver no puede configurar', async () => {
    const auditor = await entrar('AUDITOR');
    expect((await llamar(auditor.cookie, 'GET', '/roles')).status).toBe(200);
    expect(
      (
        await llamar(auditor.cookie, 'PUT', `/roles/${await rolId('CONSULTA')}/permisos`, {
          permisos: [],
        })
      ).status,
    ).toBe(403);
    expect(
      (await llamar(auditor.cookie, 'POST', '/roles', { codigo: 'X1', nombre: 'X' })).status,
    ).toBe(403);
  });
});

describe('roles y asignación (BR-50, BR-63, BR-70)', () => {
  it('CA-RBAC-06: asignar y quitar un rol queda auditado y la fila se conserva', async () => {
    const destino = await entrar();
    const aprobador = await rolId('APROBADOR');
    await llamar(admin.cookie, 'PUT', `/usuarios/${destino.id}/roles`, { rolIds: [aprobador] });
    const asignar = (await eventos('usuario_rol.asignar')).filter(
      (e) => e.entidad_id === destino.id,
    );
    expect(asignar).toHaveLength(1);
    expect(asignar[0]!.despues).toMatchObject({ codigo: 'APROBADOR', activo: true });

    await llamar(admin.cookie, 'PUT', `/usuarios/${destino.id}/roles`, { rolIds: [] });
    const quitar = (await eventos('usuario_rol.quitar')).filter((e) => e.entidad_id === destino.id);
    expect(quitar[0]).toMatchObject({ antes: { activo: true }, despues: { activo: false } });
    expect(
      await consultar(
        base.urlApp,
        `SELECT activo FROM usuario_rol WHERE usuario_id = '${destino.id}'`,
      ),
    ).toEqual([{ activo: false }]);

    // Reasignar reactiva la misma fila.
    await llamar(admin.cookie, 'PUT', `/usuarios/${destino.id}/roles`, { rolIds: [aprobador] });
    expect(
      await consultar(
        base.urlApp,
        `SELECT activo FROM usuario_rol WHERE usuario_id = '${destino.id}'`,
      ),
    ).toEqual([{ activo: true }]);
  });

  it('TEC: roles repetidos, inexistentes o inactivos responden 422; un usuario inexistente, 404', async () => {
    const destino = await entrar();
    const consulta = await rolId('CONSULTA');
    const ruta = `/usuarios/${destino.id}/roles`;
    expect((await llamar(admin.cookie, 'PUT', ruta, { rolIds: [consulta, consulta] })).status).toBe(
      422,
    );
    expect(
      (await llamar(admin.cookie, 'PUT', ruta, { rolIds: [crypto.randomUUID()] })).status,
    ).toBe(422);
    expect((await llamar(admin.cookie, 'PUT', ruta, { rolIds: 'x' })).status).toBe(422);
    expect(
      (await llamar(admin.cookie, 'PUT', `/usuarios/${crypto.randomUUID()}/roles`, { rolIds: [] }))
        .status,
    ).toBe(404);
    const creado = await (
      await llamar(admin.cookie, 'POST', '/roles', { codigo: 'INACTIVO1', nombre: 'Inactivo' })
    ).json();
    await llamar(admin.cookie, 'PATCH', `/roles/${creado.datos.id}`, { activo: false });
    expect((await llamar(admin.cookie, 'PUT', ruta, { rolIds: [creado.datos.id] })).status).toBe(
      422,
    );
    expect((await eventos('rol.desactivar')).length).toBeGreaterThan(0);
  });

  it('TEC: el código de un rol es único y debe tener formato válido', async () => {
    expect(
      (await llamar(admin.cookie, 'POST', '/roles', { codigo: 'ADMIN', nombre: 'Otro' })).status,
    ).toBe(409);
    expect(
      (await llamar(admin.cookie, 'POST', '/roles', { codigo: 'minuscula', nombre: 'x' })).status,
    ).toBe(422);
    expect(
      (
        await llamar(admin.cookie, 'PATCH', `/roles/${await rolId('CONSULTA')}`, {
          nombre: 'Solo consulta',
        })
      ).status,
    ).toBe(200);
    expect((await eventos('rol.editar')).length).toBeGreaterThan(0);
  });

  it('TEC: GET /usuarios lista los usuarios con sus roles activos', async () => {
    const respuesta = await (await llamar(admin.cookie, 'GET', '/usuarios')).json();
    const yo = respuesta.datos.find((u: { id: string }) => u.id === admin.id);
    expect(yo.rolIds).toEqual([await rolId('ADMIN')]);
  });
});

describe('salvaguarda del último administrador (docs/06 §8.8)', () => {
  it('BR-63: no se puede dejar al sistema sin quien configure la seguridad', async () => {
    // Un solo administrador activo: los demás pierden el rol de forma directa.
    await consultar(
      base.urlApp,
      `UPDATE usuario_rol SET activo = false WHERE usuario_id <> '${admin.id}'`,
    );
    const ruta = `/usuarios/${admin.id}/roles`;
    const quitarse = await llamar(admin.cookie, 'PUT', ruta, { rolIds: [] });
    expect(quitarse.status).toBe(422);
    expect(respuestaErrorSchema.parse(await quitarse.json()).error.regla).toBe('BR-63');
    const desactivar = await llamar(admin.cookie, 'PATCH', `/roles/${await rolId('ADMIN')}`, {
      activo: false,
    });
    expect(desactivar.status).toBe(422);
    const sinPermiso = await llamar(
      admin.cookie,
      'PUT',
      `/roles/${await rolId('ADMIN')}/permisos`,
      { permisos: [] },
    );
    expect(sinPermiso.status).toBe(422);
    // Nada cambió.
    expect(
      await consultar(
        base.urlApp,
        `SELECT activo FROM usuario_rol WHERE usuario_id = '${admin.id}'`,
      ),
    ).toEqual([{ activo: true }]);
    expect(
      (await consultar(base.urlApp, `SELECT activo FROM rol WHERE codigo = 'ADMIN'`))[0]!.activo,
    ).toBe(true);
  });

  it('BR-63: con otro administrador activo sí puede quitarse el rol', async () => {
    const segundo = await entrar('ADMIN');
    const respuesta = await llamar(admin.cookie, 'PUT', `/usuarios/${admin.id}/roles`, {
      rolIds: [],
    });
    expect(respuesta.status).toBe(200);
    expect((await llamar(segundo.cookie, 'GET', '/roles')).status).toBe(200);
  });

  it('BR-63: dos retiros simultáneos no dejan al sistema sin administrador', async () => {
    await consultar(
      base.urlApp,
      `UPDATE usuario_rol SET activo = false WHERE usuario_id <> '${(await entrar()).id}'`,
    );
    const a = await entrar('ADMIN');
    const b = await entrar('ADMIN');
    const [ra, rb] = await Promise.all([
      llamar(a.cookie, 'PUT', `/usuarios/${a.id}/roles`, { rolIds: [] }),
      llamar(b.cookie, 'PUT', `/usuarios/${b.id}/roles`, { rolIds: [] }),
    ]);
    expect([ra.status, rb.status].sort()).toEqual([200, 422]);
  });
});
